import type { Device, Language, ModelId } from './models'
import type { FromWorker, Stage, ToWorker } from './protocol'
import type { Transcript } from './transcript'

export interface TranscribeProgress {
  stage: Stage
  fraction: number | null
  message: string
}

export interface TranscribeRequest {
  file: Blob
  durationSec: number
  model: ModelId
  device: Device
  language: Language
  shaderF16: boolean
  onProgress(p: TranscribeProgress): void
  onNote?(message: string): void
}

/**
 * Runs speech recognition in a Web Worker so the page stays responsive.
 * One worker is kept alive between runs so a loaded model is reused.
 */
export class Transcriber {
  private worker: Worker | null = null
  private busy = false

  private getWorker(): Worker {
    this.worker ??= new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' })
    return this.worker
  }

  run(req: TranscribeRequest): Promise<Transcript> {
    if (this.busy) return Promise.reject(new Error('A transcription is already running.'))
    this.busy = true
    const worker = this.getWorker()
    return new Promise<Transcript>((resolve, reject) => {
      const onMessage = (e: MessageEvent<FromWorker>) => {
        const m = e.data
        if (m.type === 'progress') req.onProgress({ stage: m.stage, fraction: m.fraction, message: m.message })
        else if (m.type === 'note') req.onNote?.(m.message)
        else if (m.type === 'done') finish(() => resolve(m.transcript))
        else if (m.type === 'error') {
          const err = new Error(m.message)
          if (m.cancelled) err.name = 'AbortError'
          finish(() => reject(err))
        }
      }
      const onError = (e: ErrorEvent) => {
        // A crash inside the worker (often out of memory): start a fresh worker next time.
        this.worker?.terminate()
        this.worker = null
        finish(() => reject(new Error(e.message || 'The speech worker stopped unexpectedly (possibly out of memory).')))
      }
      const finish = (fn: () => void) => {
        worker.removeEventListener('message', onMessage)
        worker.removeEventListener('error', onError)
        this.busy = false
        fn()
      }
      worker.addEventListener('message', onMessage)
      worker.addEventListener('error', onError)
      const msg: ToWorker = {
        type: 'run',
        file: req.file,
        durationSec: req.durationSec,
        model: req.model,
        device: req.device,
        language: req.language,
        shaderF16: req.shaderF16
      }
      worker.postMessage(msg)
    })
  }

  cancel(): void {
    this.worker?.postMessage({ type: 'cancel' } satisfies ToWorker)
  }

  dispose(): void {
    this.worker?.terminate()
    this.worker = null
  }
}

export const transcriber = new Transcriber()
