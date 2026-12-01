/** Types shared by the main process, preload bridge and renderer. */

/** Video encoders the render pipeline can use, best first. */
export type VideoEncoderId = 'h264_nvenc' | 'h264_amf' | 'h264_qsv' | 'libx264'

export interface EncoderProbe {
  id: VideoEncoderId
  label: string
  /** Listed by this FFmpeg build. */
  compiled: boolean
  /** A real test encode succeeded on this PC. */
  working: boolean
  error?: string
}

export interface HardwareReport {
  cpuModel: string
  cpuThreads: number
  totalRamGb: number
  gpus: string[]
  ffmpegPath: string
  ffmpegVersion: string
  encoders: EncoderProbe[]
  /** Encoder the app will use by default on this PC. */
  selectedEncoder: VideoEncoderId
}

export interface AppInfo {
  name: string
  version: string
  platform: string
}

/** Optional AI settings. The app must work fully with `provider: 'none'`. */
export interface AiSettings {
  provider: 'none' | 'anthropic'
  model?: string
}

/** API exposed to the renderer by the preload script as `window.studio`. */
export interface StudioApi {
  getAppInfo(): Promise<AppInfo>
  detectHardware(): Promise<HardwareReport>
}
