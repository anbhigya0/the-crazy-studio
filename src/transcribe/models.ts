import type { Capabilities } from '../capabilities/tier'

export type ModelId = 'large-turbo' | 'small' | 'base'
export type Device = 'webgpu' | 'wasm'

export interface ModelPreset {
  id: ModelId
  label: string
  /** Hugging Face repo. The `_timestamped` variants carry alignment data for word timestamps. */
  repo: string
  /** Approximate one-time download, in MB, for each device. */
  downloadMb: Record<Device, number>
  dtype: Record<Device, Record<'encoder_model' | 'decoder_model_merged', string>>
  quality: string
}

export const MODELS: Record<ModelId, ModelPreset> = {
  'large-turbo': {
    id: 'large-turbo',
    label: 'Best accuracy (Whisper large-v3-turbo)',
    repo: 'onnx-community/whisper-large-v3-turbo_timestamped',
    downloadMb: { webgpu: 540, wasm: 1040 },
    dtype: {
      webgpu: { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' },
      wasm: { encoder_model: 'q8', decoder_model_merged: 'q8' }
    },
    quality: 'Best for Hindi and Hinglish. Needs a graphics chip (WebGPU) to be practical.'
  },
  small: {
    id: 'small',
    label: 'Balanced (Whisper small)',
    repo: 'onnx-community/whisper-small_timestamped',
    downloadMb: { webgpu: 310, wasm: 240 },
    dtype: {
      webgpu: { encoder_model: 'fp16', decoder_model_merged: 'q4f16' },
      wasm: { encoder_model: 'q8', decoder_model_merged: 'q8' }
    },
    quality: 'Good English, fair Hindi. Works on most computers and newer phones.'
  },
  base: {
    id: 'base',
    label: 'Lightest (Whisper base)',
    repo: 'onnx-community/whisper-base_timestamped',
    downloadMb: { webgpu: 105, wasm: 75 },
    dtype: {
      webgpu: { encoder_model: 'fp16', decoder_model_merged: 'q4f16' },
      wasm: { encoder_model: 'q8', decoder_model_merged: 'q8' }
    },
    quality: 'Fast and small, but makes more mistakes in Hindi. For low-memory phones.'
  }
}

/** fp16 weights need the `shader-f16` GPU feature; fall back to full-precision encoders without it. */
export function dtypeFor(model: ModelPreset, device: Device, shaderF16: boolean): Record<string, string> {
  const d = { ...model.dtype[device] }
  if (device === 'webgpu' && !shaderF16) {
    for (const k of Object.keys(d) as (keyof typeof d)[]) {
      if (d[k] === 'fp16') d[k] = 'fp32'
      if (d[k] === 'q4f16') d[k] = 'q4'
    }
  }
  return d
}

export interface ModelChoice {
  model: ModelId
  device: Device
  reason: string
}

/** Pick a model for this device. The user can override it. */
export function chooseModel(c: Pick<Capabilities, 'mobile' | 'webgpu' | 'deviceMemoryGb'>): ModelChoice {
  const memory = c.deviceMemoryGb ?? (c.mobile ? 4 : 8)
  if (c.webgpu.available && !c.mobile && memory >= 8) {
    return { model: 'large-turbo', device: 'webgpu', reason: 'Graphics chip available: using the most accurate model.' }
  }
  if (c.webgpu.available) {
    return { model: 'small', device: 'webgpu', reason: c.mobile ? 'Phone with WebGPU: balanced model.' : 'Limited memory: balanced model.' }
  }
  if (!c.mobile && memory >= 8) {
    return { model: 'small', device: 'wasm', reason: 'No WebGPU: balanced model on the CPU (slower).' }
  }
  return { model: 'base', device: 'wasm', reason: 'No WebGPU and limited memory: lightest model on the CPU.' }
}

export type Language = 'auto' | 'hindi' | 'english'

export const LANGUAGES: { id: Language; label: string }[] = [
  { id: 'hindi', label: 'Hindi / Hinglish' },
  { id: 'english', label: 'English' },
  { id: 'auto', label: 'Detect automatically' }
]
