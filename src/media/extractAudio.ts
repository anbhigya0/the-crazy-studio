import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, ConversionCanceledError, Input, Output, WavOutputFormat } from 'mediabunny'
import { parseWavF32 } from './wav'

export const SPEECH_SAMPLE_RATE = 16_000

/**
 * Decode the video's audio track to 16 kHz mono float samples, the format Whisper expects.
 * Video is skipped entirely. Works in a Web Worker. 15 minutes ≈ 58 MB of samples.
 */
export async function extractSpeechAudio(
  file: Blob,
  opts: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {}
): Promise<Float32Array> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) })
  const target = new BufferTarget()
  const output = new Output({ format: new WavOutputFormat({ large: true }), target })
  try {
    const conversion = await Conversion.init({
      input,
      output,
      tracks: 'primary',
      video: { discard: true },
      audio: { numberOfChannels: 1, sampleRate: SPEECH_SAMPLE_RATE, codec: 'pcm-f32' }
    })
    if (!conversion.isValid) {
      const reasons = conversion.discardedTracks.map((d) => d.reason).join(', ')
      throw new Error(`This browser cannot decode the video’s audio (${reasons || 'unknown reason'}).`)
    }
    const onAbort = () => void conversion.cancel()
    opts.signal?.addEventListener('abort', onAbort, { once: true })
    conversion.onProgress = (p) => opts.onProgress?.(p)
    try {
      await conversion.execute()
    } finally {
      opts.signal?.removeEventListener('abort', onAbort)
    }
    if (!target.buffer) throw new Error('Audio extraction produced no data.')
    const pcm = parseWavF32(target.buffer)
    if (pcm.channels !== 1 || pcm.sampleRate !== SPEECH_SAMPLE_RATE) {
      throw new Error(`Unexpected audio format ${pcm.channels} ch / ${pcm.sampleRate} Hz`)
    }
    return pcm.samples
  } catch (err) {
    if (err instanceof ConversionCanceledError || opts.signal?.aborted) {
      const e = new Error('Cancelled')
      e.name = 'AbortError'
      throw e
    }
    throw err
  } finally {
    input.dispose()
  }
}
