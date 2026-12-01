import { describe, expect, it } from 'vitest'
import { parseWavF32 } from '../media/wav'
import { chooseModel, dtypeFor, MODELS } from './models'
import { buildSegments, dropRepeats, type WindowResult } from './transcript'
import { frameRms, planWindows } from './windows'

function wavF32(samples: Float32Array, sampleRate = 16000, extraChunk = false): ArrayBuffer {
  const extra = extraChunk ? 8 + 4 : 0
  const buf = new ArrayBuffer(44 + extra + samples.length * 4)
  const v = new DataView(buf)
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF')
  v.setUint32(4, buf.byteLength - 8, true)
  str(8, 'WAVE')
  str(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 3, true) // IEEE float
  v.setUint16(22, 1, true)
  v.setUint32(24, sampleRate, true)
  v.setUint32(28, sampleRate * 4, true)
  v.setUint16(32, 4, true)
  v.setUint16(34, 32, true)
  let o = 36
  if (extraChunk) {
    str(o, 'LIST')
    v.setUint32(o + 4, 4, true)
    o += 12
  }
  str(o, 'data')
  v.setUint32(o + 4, samples.length * 4, true)
  new Float32Array(buf, o + 8, samples.length).set(samples)
  return buf
}

describe('parseWavF32', () => {
  it('reads float samples and skips unknown chunks', () => {
    const s = new Float32Array([0, 0.5, -0.5, 1])
    for (const extra of [false, true]) {
      const pcm = parseWavF32(wavF32(s, 16000, extra))
      expect(pcm.sampleRate).toBe(16000)
      expect(pcm.channels).toBe(1)
      expect([...pcm.samples]).toEqual([0, 0.5, -0.5, 1])
    }
  })
  it('rejects non-WAV data', () => {
    expect(() => parseWavF32(new ArrayBuffer(20))).toThrow(/Not a WAV/)
  })
})

/** 16 kHz test signal: loud tone everywhere except the given quiet spans (seconds). */
function signal(totalSec: number, quiet: [number, number][]): Float32Array {
  const sr = 16000
  const s = new Float32Array(totalSec * sr)
  for (let i = 0; i < s.length; i++) {
    const t = i / sr
    const isQuiet = quiet.some(([a, b]) => t >= a && t < b)
    s[i] = isQuiet ? 0 : 0.3 * Math.sin(2 * Math.PI * 220 * t)
  }
  return s
}

describe('planWindows', () => {
  it('covers the whole audio with windows of at most 30 s', () => {
    const s = signal(125, [])
    const w = planWindows(s, { sampleRate: 16000 })
    expect(w[0].start).toBe(0)
    expect(w[w.length - 1].end).toBe(s.length)
    for (let i = 1; i < w.length; i++) expect(w[i].start).toBe(w[i - 1].end)
    for (const x of w) expect((x.end - x.start) / 16000).toBeLessThanOrEqual(29.5)
  })

  it('cuts inside a pause instead of mid-speech', () => {
    const s = signal(60, [[24, 24.6]])
    const w = planWindows(s, { sampleRate: 16000 })
    const cut = w[0].end / 16000
    expect(cut).toBeGreaterThanOrEqual(24)
    expect(cut).toBeLessThanOrEqual(24.7)
  })

  it('marks silent windows so they can be skipped', () => {
    const s = signal(70, [[0, 40]])
    const w = planWindows(s, { sampleRate: 16000 })
    expect(w[0].silent).toBe(true)
    expect(w[w.length - 1].silent).toBe(false)
  })

  it('frameRms of a full-scale square wave is 1', () => {
    expect(frameRms(new Float32Array([1, -1, 1, -1]), 2)[0]).toBeCloseTo(1)
  })
})

describe('buildSegments', () => {
  const win = (offsetSec: number, windowEndSec: number, chunks: [string, number, number | null][]): WindowResult => ({
    offsetSec,
    windowEndSec,
    chunks: chunks.map(([text, a, b]) => ({ text, timestamp: [a, b] }))
  })

  it('offsets times, splits on sentence ends and pauses', () => {
    const segs = buildSegments([
      win(0, 30, [
        [' Question', 1, 1.4],
        [' number', 1.4, 1.8],
        [' one.', 1.8, 2.2],
        [' Speed', 2.3, 2.6],
        [' is', 2.6, 2.8],
        [' distance', 4.5, 5]
      ]),
      win(30, 60, [
        [' प्रश्न', 0.5, 1.0],
        [' दो।', 1.0, 1.5]
      ])
    ])
    expect(segs.map((s) => s.text)).toEqual(['Question number one.', 'Speed is', 'distance', 'प्रश्न दो।'])
    expect(segs[3].start).toBe(30.5)
    expect(segs[3].end).toBe(31.5)
  })

  it('handles missing end times and keeps time moving forward', () => {
    const segs = buildSegments([win(0, 10, [[' a', 1, null], [' b', 0.5, 2]])])
    const words = segs.flatMap((s) => s.words)
    expect(words[0]).toEqual({ text: 'a', start: 1, end: 1 })
    expect(words[1].start).toBeGreaterThanOrEqual(words[0].end)
  })

  it('never puts a word past its window end', () => {
    const segs = buildSegments([win(0, 29.5, [[' end', 29, 30.2]])])
    expect(segs[0].end).toBe(29.5)
  })
})

describe('dropRepeats', () => {
  it('collapses hallucination loops', () => {
    const seg = (text: string, start: number) => ({ text, start, end: start + 1, words: [] })
    const out = dropRepeats([seg('Thank you.', 0), seg('Thank you.', 1), seg('thank you', 2), seg('Next', 3)])
    expect(out.map((s) => s.text)).toEqual(['Thank you.', 'Thank you.', 'Next'])
  })
})

describe('chooseModel / dtypeFor', () => {
  const gpu = { available: true, adapter: 'x', shaderF16: true }
  const noGpu = { available: false, adapter: null, shaderF16: false }
  it('desktop with GPU → large turbo on WebGPU', () => {
    expect(chooseModel({ mobile: false, webgpu: gpu, deviceMemoryGb: 16 })).toMatchObject({ model: 'large-turbo', device: 'webgpu' })
  })
  it('phone with GPU → small on WebGPU', () => {
    expect(chooseModel({ mobile: true, webgpu: gpu, deviceMemoryGb: 6 })).toMatchObject({ model: 'small', device: 'webgpu' })
  })
  it('no GPU → CPU, smaller model on low memory', () => {
    expect(chooseModel({ mobile: false, webgpu: noGpu, deviceMemoryGb: 8 })).toMatchObject({ model: 'small', device: 'wasm' })
    expect(chooseModel({ mobile: true, webgpu: noGpu, deviceMemoryGb: null })).toMatchObject({ model: 'base', device: 'wasm' })
  })
  it('drops fp16 weights when the GPU lacks shader-f16', () => {
    expect(dtypeFor(MODELS.small, 'webgpu', false)).toEqual({ encoder_model: 'fp32', decoder_model_merged: 'q4' })
    expect(dtypeFor(MODELS.small, 'webgpu', true)).toEqual({ encoder_model: 'fp16', decoder_model_merged: 'q4f16' })
  })
})
