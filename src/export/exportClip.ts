import {
  ALL_FORMATS,
  AudioSample,
  BlobSource,
  BufferTarget,
  canEncodeAudio,
  Conversion,
  ConversionCanceledError,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  QUALITY_LOW,
  QUALITY_MEDIUM,
  VideoSample
} from 'mediabunny'
import type { Range } from '../analysis/types'
import type { ClipSettings } from '../settings/clipSettings'
import { framePlan, outputSize, type FrameMode } from './layout'
import { makeTimeMap, totalLength } from './timeMap'

export const EXPORT_FPS = 30

export interface ClipExportRequest {
  source: Blob
  ranges: Range[]
  settings: ClipSettings
  /** Try the hardware encoder first; on failure the caller retries with 'prefer-software'. */
  hardware: 'prefer-hardware' | 'prefer-software'
  signal?: AbortSignal
  onProgress?: (fraction: number) => void
}

export interface ClipExportResult {
  data: ArrayBuffer
  durationSec: number
  width: number
  height: number
  audioCodec: string
  hardware: 'prefer-hardware' | 'prefer-software'
}

let aacRegistered: Promise<void> | null = null
/** Browsers without a built-in AAC encoder (Firefox) get a WebAssembly one, loaded only when needed. */
async function ensureAac(): Promise<void> {
  if (await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000 })) return
  aacRegistered ??= import('@mediabunny/aac-encoder').then((m) => m.registerAacEncoder())
  await aacRegistered
}

/**
 * Render one clip: trim to its ranges (dropping removed pauses), place each frame in the output frame
 * (blurred fill or crop), encode H.264 + AAC into an MP4 in memory. Runs in a Web Worker.
 */
export async function exportClip(req: ClipExportRequest): Promise<ClipExportResult> {
  const { settings: s } = req
  const ranges = [...req.ranges].sort((a, b) => a.start - b.start)
  if (!ranges.length) throw new Error('Clip has no time range.')
  const trimStart = ranges[0].start
  const trimEnd = ranges[ranges.length - 1].end
  const map = makeTimeMap(ranges)
  const out = outputSize(s.aspectRatio)
  const mode: FrameMode = s.keepTeacherVisible ? 'blur-fill' : 'crop'
  await ensureAac()

  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(req.source) })
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })

  // Timestamps handed to `process` may be source times or already trimmed; detect once from the first sample.
  let videoBase: number | null = null
  let audioBase: number | null = null
  const toSource = (t: number, base: number | null) => (base === null ? t : t + base)
  const baseFor = (t: number) => (t >= trimStart - 1 ? 0 : trimStart) // 0 → timestamps are source times

  const canvas = new OffscreenCanvas(out.width, out.height)
  const ctx = canvas.getContext('2d', { alpha: false })!
  const small = new OffscreenCanvas(Math.max(8, Math.round(out.width / 24)), Math.max(8, Math.round(out.height / 24)))
  const sctx = small.getContext('2d', { alpha: false })!
  let plan: ReturnType<typeof framePlan> | null = null

  let audioCodec = 'aac'
  const conversion = await Conversion.init({
    input,
    output,
    tracks: 'primary',
    trim: { start: trimStart, end: trimEnd },
    video: {
      codec: 'avc',
      quality: s.quality === 'high' ? QUALITY_HIGH : s.quality === 'draft' ? QUALITY_LOW : QUALITY_MEDIUM,
      frameRate: EXPORT_FPS,
      hardwareAcceleration: req.hardware,
      keyFrameInterval: 2,
      allowTransformationMetadata: false,
      forceTranscode: true,
      processedWidth: out.width,
      processedHeight: out.height,
      process: (sample: VideoSample) => {
        videoBase ??= baseFor(sample.timestamp)
        const src = toSource(sample.timestamp, videoBase)
        const t = map(src)
        if (t === null) return null // inside a removed pause
        plan ??= framePlan({ width: sample.displayWidth, height: sample.displayHeight }, out, mode)
        if (plan.background) {
          // Cheap, portable blur: draw tiny, then scale up with smoothing; darken so the sharp copy stands out.
          sctx.imageSmoothingEnabled = true
          sample.draw(sctx, 0, 0, small.width, small.height)
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'low'
          ctx.drawImage(small, plan.background.x, plan.background.y, plan.background.w, plan.background.h)
          ctx.fillStyle = 'rgba(0,0,0,0.45)'
          ctx.fillRect(0, 0, out.width, out.height)
        } else {
          ctx.fillStyle = '#000'
          ctx.fillRect(0, 0, out.width, out.height)
        }
        ctx.imageSmoothingQuality = 'high'
        sample.draw(ctx, plan.foreground.x, plan.foreground.y, plan.foreground.w, plan.foreground.h)
        return new VideoSample(canvas, { timestamp: t, duration: sample.duration })
      }
    },
    audio: (track) => {
      audioCodec = 'aac'
      void track
      return {
        codec: 'aac',
        numberOfChannels: 2,
        sampleRate: 48000,
        forceTranscode: true,
        process: (sample: AudioSample) => {
          audioBase ??= baseFor(sample.timestamp)
          const t = map(toSource(sample.timestamp, audioBase))
          if (t === null) return null
          sample.setTimestamp(t)
          return sample
        }
      }
    }
  })

  if (!conversion.isValid) {
    const reasons = conversion.discardedTracks.map((d) => `${d.track.type}: ${d.reason}`).join(', ')
    throw new Error(`This browser cannot export this video (${reasons || 'unknown reason'}).`)
  }

  const onAbort = () => void conversion.cancel()
  req.signal?.addEventListener('abort', onAbort, { once: true })
  conversion.onProgress = (p) => req.onProgress?.(p)
  try {
    await conversion.execute()
  } catch (err) {
    if (err instanceof ConversionCanceledError || req.signal?.aborted) {
      const e = new Error('Cancelled')
      e.name = 'AbortError'
      throw e
    }
    throw err
  } finally {
    req.signal?.removeEventListener('abort', onAbort)
    input.dispose()
  }
  if (!target.buffer) throw new Error('The export produced no data.')
  return { data: target.buffer, durationSec: totalLength(ranges), width: out.width, height: out.height, audioCodec, hardware: req.hardware }
}
