import { describe, expect, it } from 'vitest'
import { decideTier, formatReport, type Capabilities } from './tier'

function caps(over: Partial<Capabilities> = {}): Capabilities {
  return {
    browser: 'Chrome 150',
    os: 'Windows',
    mobile: false,
    cpuThreads: 16,
    deviceMemoryGb: 8,
    storageQuotaGb: 100,
    webCodecs: {
      videoDecoder: true,
      videoEncoder: true,
      audioDecoder: true,
      audioEncoder: true,
      h264Decode: true,
      h264EncodeHardware: true,
      h264Encode: true,
      aacEncode: true,
      opusEncode: true
    },
    webgpu: { available: true, adapter: 'nvidia ampere', shaderF16: true },
    wasm: { simd: true, threads: false },
    crossOriginIsolated: false,
    mediaRecorder: { available: true, mimeTypes: ['audio/webm;codecs=opus'] },
    microphoneApi: true,
    directoryPicker: true,
    wakeLock: true,
    ...over
  }
}

describe('decideTier', () => {
  it('desktop Chrome with GPU → fast, save to folder', () => {
    const t = decideTier(caps())
    expect(t).toMatchObject({ tier: 'fast', transcription: 'whisper-webgpu', videoExport: 'webcodecs-hardware', audioExport: 'webcodecs-aac', saveTo: 'folder' })
  })

  it('desktop Firefox: no AAC encoder, no folder picker → normal-speed parts plus wasm AAC and ZIP', () => {
    const c = caps({ browser: 'Firefox 150', directoryPicker: false })
    c.webCodecs.aacEncode = false
    const t = decideTier(c)
    expect(t.tier).toBe('fast')
    expect(t.audioExport).toBe('wasm-aac')
    expect(t.saveTo).toBe('zip')
  })

  it('no WebGPU → CPU Whisper → normal', () => {
    const t = decideTier(caps({ webgpu: { available: false, adapter: null, shaderF16: false } }))
    expect(t.tier).toBe('normal')
    expect(t.transcription).toBe('whisper-wasm')
  })

  it('software-only encoder → normal', () => {
    const c = caps()
    c.webCodecs.h264EncodeHardware = false
    expect(decideTier(c)).toMatchObject({ tier: 'normal', videoExport: 'webcodecs-software' })
  })

  it('Firefox Android: no WebCodecs, no WebGPU → fallback with ffmpeg.wasm', () => {
    const t = decideTier(
      caps({
        browser: 'Firefox 150',
        os: 'Android 15',
        mobile: true,
        directoryPicker: false,
        webgpu: { available: false, adapter: null, shaderF16: false },
        webCodecs: {
          videoDecoder: false,
          videoEncoder: false,
          audioDecoder: false,
          audioEncoder: false,
          h264Decode: false,
          h264EncodeHardware: false,
          h264Encode: false,
          aacEncode: false,
          opusEncode: false
        }
      })
    )
    expect(t).toMatchObject({ tier: 'fallback', videoExport: 'ffmpeg-wasm', transcription: 'whisper-wasm', saveTo: 'zip' })
    expect(t.notes.some((n) => n.includes('keep the screen on'))).toBe(true)
  })

  it('tells Windows laptop users how to switch WebGPU to the dedicated GPU', () => {
    const intel = decideTier(caps({ webgpu: { available: true, adapter: 'intel gen-12lp', shaderF16: true } }))
    expect(intel.notes.some((n) => n.includes('High performance'))).toBe(true)
    expect(decideTier(caps()).notes.some((n) => n.includes('High performance'))).toBe(false)
  })

  it('mobile Chrome always saves as ZIP even if a folder picker exists', () => {
    expect(decideTier(caps({ mobile: true })).saveTo).toBe('zip')
  })

  it('warns when recording is not possible', () => {
    const t = decideTier(caps({ microphoneApi: false }))
    expect(t.notes.some((n) => n.includes('upload an audio file'))).toBe(true)
  })
})

describe('formatReport', () => {
  it('includes tier, engines and notes', () => {
    const c = caps({ webgpu: { available: false, adapter: null, shaderF16: false } })
    const text = formatReport(c, decideTier(c), new Date('2026-12-01T00:00:00Z'))
    expect(text).toContain('Tier: NORMAL')
    expect(text).toContain('Speech: whisper-wasm')
    expect(text).toContain('- Speech recognition will run on the CPU')
  })
})
