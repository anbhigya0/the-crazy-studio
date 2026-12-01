export interface PcmAudio {
  sampleRate: number
  channels: number
  /** Interleaved samples. */
  samples: Float32Array
}

/**
 * Read a 32-bit float WAV (format 3, as written by Mediabunny with codec `pcm-f32`).
 * Returns a view on the same memory where alignment allows, so a 15-minute file is not copied twice.
 */
export function parseWavF32(buffer: ArrayBuffer): PcmAudio {
  const view = new DataView(buffer)
  const tag = (o: number) => String.fromCharCode(view.getUint8(o), view.getUint8(o + 1), view.getUint8(o + 2), view.getUint8(o + 3))
  if (buffer.byteLength < 12 || (tag(0) !== 'RIFF' && tag(0) !== 'RF64') || tag(8) !== 'WAVE') throw new Error('Not a WAV file')

  let offset = 12
  let sampleRate = 0
  let channels = 0
  let format = 0
  let bits = 0
  while (offset + 8 <= buffer.byteLength) {
    const id = tag(offset)
    let size = view.getUint32(offset + 4, true)
    const body = offset + 8
    if (id === 'fmt ') {
      format = view.getUint16(body, true)
      channels = view.getUint16(body + 2, true)
      sampleRate = view.getUint32(body + 4, true)
      bits = view.getUint16(body + 14, true)
      if (format === 0xfffe && size >= 26) format = view.getUint16(body + 24, true) // WAVE_FORMAT_EXTENSIBLE sub-format
    } else if (id === 'data') {
      if (format !== 3 || bits !== 32) throw new Error(`Expected 32-bit float WAV, got format ${format} / ${bits}-bit`)
      // Streamed/RF64 files may report 0 or 0xFFFFFFFF: use the rest of the buffer.
      if (size === 0 || size === 0xffffffff || body + size > buffer.byteLength) size = buffer.byteLength - body
      const count = Math.floor(size / 4)
      const samples = body % 4 === 0 ? new Float32Array(buffer, body, count) : new Float32Array(buffer.slice(body, body + count * 4))
      return { sampleRate, channels, samples }
    }
    offset = body + size + (size % 2)
  }
  throw new Error('WAV file has no data')
}
