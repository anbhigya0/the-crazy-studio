import type { Capabilities } from './tier'

/** H.264 High profile, level 4.0 — enough for 1080×1920 at 30 fps. */
const H264 = 'avc1.640028'
const REEL = { width: 1080, height: 1920, bitrate: 8_000_000, framerate: 30 }

async function safe<T>(fn: () => Promise<T> | T, fallback: T): Promise<T> {
  try {
    return await fn()
  } catch {
    return fallback
  }
}

function describeBrowser(ua: string): { browser: string; os: string; mobile: boolean } {
  const pick = (re: RegExp) => re.exec(ua)?.[1]
  let browser = 'Unknown browser'
  const edge = pick(/Edg(?:A|iOS)?\/([\d.]+)/)
  const firefox = pick(/(?:Firefox|FxiOS)\/([\d.]+)/)
  const samsung = pick(/SamsungBrowser\/([\d.]+)/)
  const chrome = pick(/(?:Chrome|CriOS)\/([\d.]+)/)
  const safari = /Safari\//.test(ua) ? pick(/Version\/([\d.]+)/) : undefined
  if (edge) browser = `Edge ${edge}`
  else if (firefox) browser = `Firefox ${firefox}`
  else if (samsung) browser = `Samsung Internet ${samsung}`
  else if (chrome) browser = `Chrome ${chrome}`
  else if (safari) browser = `Safari ${safari}`

  let os = 'Unknown OS'
  if (/Windows NT/.test(ua)) os = 'Windows'
  else if (/Android ([\d.]+)/.test(ua)) os = `Android ${pick(/Android ([\d.]+)/)}`
  else if (/iPhone|iPad|iPod/.test(ua)) os = `iOS ${(pick(/OS ([\d_]+) like Mac/) ?? '').replace(/_/g, '.')}`
  else if (/Mac OS X/.test(ua)) os = 'macOS'
  else if (/Linux/.test(ua)) os = 'Linux'

  // iPadOS reports itself as macOS; touch points give it away.
  const iPadAsMac = os === 'macOS' && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1
  const mobile = /Mobi|Android|iPhone|iPad|iPod/.test(ua) || iPadAsMac
  if (iPadAsMac) os = 'iPadOS'
  return { browser, os, mobile }
}

// Tiny modules that only validate when the engine supports SIMD / threads (from wasm-feature-detect).
const SIMD_MODULE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])
const THREADS_MODULE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 5, 4, 1, 3, 1, 1, 10, 11, 1, 9, 0, 65, 0, 254, 16, 2, 0, 26, 11])

export async function detectCapabilities(): Promise<Capabilities> {
  const nav = navigator as Navigator & {
    deviceMemory?: number
    gpu?: { requestAdapter(o?: { powerPreference?: 'high-performance' | 'low-power' }): Promise<unknown> }
  }
  const { browser, os, mobile } = describeBrowser(nav.userAgent)

  const hasVE = typeof VideoEncoder !== 'undefined'
  const hasVD = typeof VideoDecoder !== 'undefined'
  const hasAE = typeof AudioEncoder !== 'undefined'
  const hasAD = typeof AudioDecoder !== 'undefined'

  const h264Decode = hasVD
    ? await safe(async () => !!(await VideoDecoder.isConfigSupported({ codec: H264, codedWidth: 1920, codedHeight: 1080 })).supported, false)
    : false
  const h264EncodeHardware = hasVE
    ? await safe(async () => !!(await VideoEncoder.isConfigSupported({ codec: H264, ...REEL, hardwareAcceleration: 'prefer-hardware' })).supported, false)
    : false
  const h264Encode = hasVE
    ? h264EncodeHardware || (await safe(async () => !!(await VideoEncoder.isConfigSupported({ codec: H264, ...REEL })).supported, false))
    : false
  const audioCfg = { sampleRate: 48000, numberOfChannels: 2, bitrate: 128_000 }
  const aacEncode = hasAE ? await safe(async () => !!(await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', ...audioCfg })).supported, false) : false
  const opusEncode = hasAE ? await safe(async () => !!(await AudioEncoder.isConfigSupported({ codec: 'opus', ...audioCfg })).supported, false) : false

  let webgpu: Capabilities['webgpu'] = { available: false, adapter: null, shaderF16: false }
  if (nav.gpu) {
    webgpu = await safe(async () => {
      // Laptops with two GPUs hand out the low-power one by default; Whisper needs the fast one (ERROR_LOG W-002).
      const adapter = (await nav.gpu!.requestAdapter({ powerPreference: 'high-performance' })) as
        | { features: Set<string>; info?: { vendor?: string; architecture?: string; description?: string } }
        | null
      if (!adapter) return { available: false, adapter: null, shaderF16: false }
      const info = adapter.info
      const name = [info?.vendor, info?.architecture, info?.description].filter(Boolean).join(' ') || 'unknown GPU'
      return { available: true, adapter: name, shaderF16: adapter.features.has('shader-f16') }
    }, webgpu)
  }

  const wasm = {
    simd: typeof WebAssembly !== 'undefined' && (await safe(() => WebAssembly.validate(SIMD_MODULE), false)),
    threads:
      typeof WebAssembly !== 'undefined' &&
      typeof SharedArrayBuffer !== 'undefined' &&
      (await safe(() => WebAssembly.validate(THREADS_MODULE), false))
  }

  const recorderTypes = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']
  const hasRecorder = typeof MediaRecorder !== 'undefined'
  const mimeTypes = hasRecorder ? recorderTypes.filter((t) => safeSync(() => MediaRecorder.isTypeSupported(t), false)) : []

  const quota = await safe(async () => (await navigator.storage?.estimate())?.quota ?? null, null)

  return {
    browser,
    os,
    mobile,
    cpuThreads: nav.hardwareConcurrency || null,
    deviceMemoryGb: nav.deviceMemory ?? null,
    storageQuotaGb: quota === null ? null : Math.round((quota / 1024 ** 3) * 10) / 10,
    webCodecs: {
      videoDecoder: hasVD,
      videoEncoder: hasVE,
      audioDecoder: hasAD,
      audioEncoder: hasAE,
      h264Decode,
      h264EncodeHardware,
      h264Encode,
      aacEncode,
      opusEncode
    },
    webgpu,
    wasm,
    crossOriginIsolated: !!globalThis.crossOriginIsolated,
    mediaRecorder: { available: hasRecorder, mimeTypes },
    microphoneApi: !!navigator.mediaDevices?.getUserMedia,
    directoryPicker: 'showDirectoryPicker' in window,
    wakeLock: 'wakeLock' in navigator
  }
}

function safeSync<T>(fn: () => T, fallback: T): T {
  try {
    return fn()
  } catch {
    return fallback
  }
}

export { describeBrowser }
