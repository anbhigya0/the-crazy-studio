import type { Device, Language, ModelId } from './models'
import type { Transcript } from './transcript'

export type Stage = 'model' | 'audio' | 'transcribe'

export type ToWorker =
  | { type: 'run'; file: Blob; durationSec: number; model: ModelId; device: Device; language: Language; shaderF16: boolean }
  | { type: 'cancel' }

export type FromWorker =
  | { type: 'progress'; stage: Stage; fraction: number | null; message: string }
  | { type: 'note'; message: string }
  | { type: 'done'; transcript: Transcript }
  | { type: 'error'; message: string; cancelled: boolean }
