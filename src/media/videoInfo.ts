import { ALL_FORMATS, BlobSource, Input, UnsupportedInputFormatError } from 'mediabunny'

/** What we know about a source video, read in the browser without uploading it anywhere. */
export interface VideoInfo {
  container: string
  durationSec: number
  hasVideo: boolean
  hasAudio: boolean
  /** Display size (rotation already applied). */
  width: number | null
  height: number | null
  rotation: number
  fps: number | null
  videoCodec: string | null
  audioCodec: string | null
  audioSampleRate: number | null
  audioChannels: number | null
  /** Whether this browser's WebCodecs can decode the tracks (false where WebCodecs is missing). */
  canDecodeVideo: boolean
  canDecodeAudio: boolean
}

export interface VideoCheck {
  errors: string[]
  warnings: string[]
}

/** Read container, duration and track info from a local file. Only the parts of the file that are needed are read. */
export async function readVideoInfo(file: Blob): Promise<VideoInfo> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) })
  try {
    const format = await input.getFormat()
    const durationSec = await input.computeDuration()
    const video = await input.getPrimaryVideoTrack()
    const audio = await input.getPrimaryAudioTrack()

    let fps: number | null = null
    if (video) {
      try {
        const m = await video.computeFrameRateMetrics()
        fps = m.underlyingFrameRate ?? m.bestGuessFrameRate
      } catch {
        const s = await video.computePacketStats(200)
        fps = Number.isFinite(s.averagePacketRate) ? s.averagePacketRate : null
      }
      if (fps !== null) fps = Math.round(fps * 100) / 100
    }

    return {
      container: format.name,
      durationSec,
      hasVideo: !!video,
      hasAudio: !!audio,
      width: video ? await video.getDisplayWidth() : null,
      height: video ? await video.getDisplayHeight() : null,
      rotation: video ? await video.getRotation() : 0,
      fps,
      videoCodec: video ? await video.getCodec() : null,
      audioCodec: audio ? await audio.getCodec() : null,
      audioSampleRate: audio ? await audio.getSampleRate() : null,
      audioChannels: audio ? await audio.getNumberOfChannels() : null,
      canDecodeVideo: video ? await video.canDecode().catch(() => false) : false,
      canDecodeAudio: audio ? await audio.canDecode().catch(() => false) : false
    }
  } catch (err) {
    if (err instanceof UnsupportedInputFormatError) {
      throw new Error('This file is not a video format the app can read. Use MP4, MOV, MKV or WebM.')
    }
    throw err
  } finally {
    input.dispose()
  }
}

/** Decide whether the video can be used, and what the user should know. */
export function checkVideo(info: VideoInfo, sizeBytes: number, mobile: boolean): VideoCheck {
  const errors: string[] = []
  const warnings: string[] = []
  if (!info.hasVideo) errors.push('This file has no video track.')
  if (!info.hasAudio) errors.push('This video has no audio track. The app needs the teacher’s speech to find questions.')
  if (!(info.durationSec >= 1)) errors.push('Could not read the video’s length.')

  if (info.durationSec > 30 * 60) warnings.push('This video is longer than 30 minutes. It will work, but processing takes a long time.')
  else if (info.durationSec > 0 && info.durationSec < 60) warnings.push('This video is shorter than a minute; it may contain only one question.')
  if (info.hasVideo && !info.canDecodeVideo) warnings.push(`This browser cannot decode “${info.videoCodec ?? 'unknown'}” video itself; the slower WebAssembly decoder will be used.`)
  if (info.hasAudio && !info.canDecodeAudio) warnings.push(`This browser cannot decode “${info.audioCodec ?? 'unknown'}” audio itself; the slower WebAssembly decoder will be used.`)
  if (mobile && sizeBytes > 1.5 * 1024 ** 3) warnings.push('This file is larger than 1.5 GB. Phones may run out of memory; a computer is safer.')
  return { errors, warnings }
}
