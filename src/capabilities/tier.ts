/** What this browser/device can do. Filled by `detectCapabilities()`; pure data so it can be tested and copied. */
export interface Capabilities {
  browser: string
  os: string
  mobile: boolean
  cpuThreads: number | null
  /** Approximate RAM in GB (Chromium only; capped at 8 by the browser). */
  deviceMemoryGb: number | null
  storageQuotaGb: number | null

  webCodecs: {
    videoDecoder: boolean
    videoEncoder: boolean
    audioDecoder: boolean
    audioEncoder: boolean
    /** H.264 1080×1920 decode supported. */
    h264Decode: boolean
    /** H.264 1080×1920 encode supported with a hardware preference. */
    h264EncodeHardware: boolean
    /** H.264 1080×1920 encode supported at all (any implementation). */
    h264Encode: boolean
    aacEncode: boolean
    opusEncode: boolean
  }

  webgpu: {
    available: boolean
    adapter: string | null
    /** 16-bit floats in shaders; lets Whisper run in fp16 (faster, less memory). */
    shaderF16: boolean
  }

  wasm: { simd: boolean; threads: boolean }
  crossOriginIsolated: boolean

  mediaRecorder: { available: boolean; mimeTypes: string[] }
  microphoneApi: boolean
  directoryPicker: boolean
  wakeLock: boolean
}

export type Tier = 'fast' | 'normal' | 'fallback' | 'unsupported'

export interface TierResult {
  tier: Tier
  /** Which engines each stage will use on this device. */
  transcription: 'whisper-webgpu' | 'whisper-wasm' | 'none'
  videoExport: 'webcodecs-hardware' | 'webcodecs-software' | 'ffmpeg-wasm'
  audioExport: 'webcodecs-aac' | 'wasm-aac'
  saveTo: 'folder' | 'zip'
  /** Plain-language notes shown to the user. */
  notes: string[]
}

/**
 * Decide how the app will run on this device.
 *   fast     — WebGPU Whisper + hardware video encoder
 *   normal   — works fully but slower (CPU Whisper and/or software encoder)
 *   fallback — no WebCodecs: everything through WebAssembly (much slower)
 *   unsupported — not even WebAssembly
 */
export function decideTier(c: Capabilities): TierResult {
  const notes: string[] = []
  const hasWasm = c.wasm.simd || c.wasm.threads || typeof WebAssembly !== 'undefined'

  const transcription: TierResult['transcription'] = c.webgpu.available ? 'whisper-webgpu' : hasWasm ? 'whisper-wasm' : 'none'

  const canWebCodecsVideo = c.webCodecs.videoDecoder && c.webCodecs.videoEncoder && c.webCodecs.h264Decode && c.webCodecs.h264Encode
  const videoExport: TierResult['videoExport'] = !canWebCodecsVideo
    ? 'ffmpeg-wasm'
    : c.webCodecs.h264EncodeHardware
      ? 'webcodecs-hardware'
      : 'webcodecs-software'

  const audioExport: TierResult['audioExport'] = c.webCodecs.aacEncode ? 'webcodecs-aac' : 'wasm-aac'
  const saveTo: TierResult['saveTo'] = c.directoryPicker && !c.mobile ? 'folder' : 'zip'

  let tier: Tier
  if (transcription === 'none') tier = 'unsupported'
  else if (videoExport === 'ffmpeg-wasm') tier = 'fallback'
  else if (transcription === 'whisper-webgpu' && videoExport === 'webcodecs-hardware') tier = 'fast'
  else tier = 'normal'

  if (tier === 'unsupported') notes.push('This browser cannot run the app. Use a recent Chrome, Edge, Firefox or Safari.')
  if (transcription === 'whisper-wasm') notes.push('Speech recognition will run on the CPU (no WebGPU), so it will be slower and use a smaller model.')
  if (videoExport === 'webcodecs-software') notes.push('No hardware video encoder was offered; exports use the software encoder and take longer.')
  if (videoExport === 'ffmpeg-wasm') notes.push('This browser has no WebCodecs; video is processed with WebAssembly, which is much slower.')
  if (audioExport === 'wasm-aac') notes.push('This browser cannot encode AAC audio itself; a WebAssembly AAC encoder will be used.')
  if (saveTo === 'zip') notes.push('Exports will be downloaded as one ZIP file.')
  if (c.webgpu.available && !c.mobile && c.os === 'Windows' && /intel/i.test(c.webgpu.adapter ?? '')) {
    notes.push(
      'Speech recognition will use the Intel graphics. If this computer also has an NVIDIA or AMD graphics card, set this browser to “High performance” in Windows Settings → System → Display → Graphics, then restart the browser.'
    )
  }
  if (c.mobile) notes.push('On phones, keep the screen on while processing; the browser pauses work in the background.')
  if (c.mobile && (c.deviceMemoryGb ?? 8) < 4) notes.push('This device reports little memory; long videos may fail. Shorter videos are safer.')
  if (!c.mediaRecorder.available || !c.microphoneApi) notes.push('Recording a voice note is not available here; upload an audio file instead.')
  if (c.storageQuotaGb !== null && c.storageQuotaGb < 2) notes.push('Little browser storage is available; the speech model may not stay cached.')

  return { tier, transcription, videoExport, audioExport, saveTo, notes }
}

/** Human-readable multi-line report for the "Copy report" button. */
export function formatReport(c: Capabilities, t: TierResult, when = new Date()): string {
  const yn = (b: boolean) => (b ? 'yes' : 'no')
  return [
    `THE CRAZY STUDIO — device check (${when.toISOString()})`,
    `Browser: ${c.browser} | OS: ${c.os} | Mobile: ${yn(c.mobile)}`,
    `CPU threads: ${c.cpuThreads ?? '?'} | Memory: ${c.deviceMemoryGb ?? '?'} GB | Storage quota: ${c.storageQuotaGb ?? '?'} GB`,
    `Tier: ${t.tier.toUpperCase()}`,
    `Speech: ${t.transcription} | Video export: ${t.videoExport} | Audio export: ${t.audioExport} | Save: ${t.saveTo}`,
    `WebCodecs: videoDecoder=${yn(c.webCodecs.videoDecoder)} videoEncoder=${yn(c.webCodecs.videoEncoder)} audioDecoder=${yn(c.webCodecs.audioDecoder)} audioEncoder=${yn(c.webCodecs.audioEncoder)}`,
    `H.264: decode=${yn(c.webCodecs.h264Decode)} encode=${yn(c.webCodecs.h264Encode)} hardwareEncode=${yn(c.webCodecs.h264EncodeHardware)} | AAC encode=${yn(c.webCodecs.aacEncode)} | Opus encode=${yn(c.webCodecs.opusEncode)}`,
    `WebGPU: ${yn(c.webgpu.available)}${c.webgpu.adapter ? ` (${c.webgpu.adapter})` : ''} | shader-f16=${yn(c.webgpu.shaderF16)}`,
    `WASM: simd=${yn(c.wasm.simd)} threads=${yn(c.wasm.threads)} | crossOriginIsolated=${yn(c.crossOriginIsolated)}`,
    `Recorder: ${yn(c.mediaRecorder.available)} [${c.mediaRecorder.mimeTypes.join(', ') || 'none'}] | Microphone API: ${yn(c.microphoneApi)}`,
    `Folder picker: ${yn(c.directoryPicker)} | Wake lock: ${yn(c.wakeLock)}`,
    ...t.notes.map((n) => `- ${n}`)
  ].join('\n')
}
