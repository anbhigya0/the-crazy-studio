/// <reference lib="webworker" />
import type { Range } from '../analysis/types'
import type { ClipSettings } from '../settings/clipSettings'
import { exportClip } from './exportClip'

export type ExportToWorker =
  | { type: 'clip'; id: string; source: Blob; ranges: Range[]; settings: ClipSettings }
  | { type: 'cancel' }

export type ExportFromWorker =
  | { type: 'progress'; id: string; fraction: number }
  | { type: 'note'; id: string; message: string }
  | { type: 'done'; id: string; data: ArrayBuffer; durationSec: number; width: number; height: number; hardware: string; seconds: number }
  | { type: 'error'; id: string; message: string; cancelled: boolean }

const post = (m: ExportFromWorker, transfer: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, transfer)
let abort: AbortController | null = null

self.onmessage = async (e: MessageEvent<ExportToWorker>) => {
  const msg = e.data
  if (msg.type === 'cancel') {
    abort?.abort()
    return
  }
  abort = new AbortController()
  const t0 = performance.now()
  const run = (hardware: 'prefer-hardware' | 'prefer-software') =>
    exportClip({
      source: msg.source,
      ranges: msg.ranges,
      settings: msg.settings,
      hardware,
      signal: abort!.signal,
      onProgress: (fraction) => post({ type: 'progress', id: msg.id, fraction })
    })
  try {
    let result
    try {
      result = await run('prefer-hardware')
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err
      // Some GPUs/drivers fail mid-encode: retry the same clip on the CPU encoder.
      post({ type: 'note', id: msg.id, message: `Hardware encoder failed (${(err as Error).message}); retrying with the software encoder.` })
      result = await run('prefer-software')
    }
    post(
      {
        type: 'done',
        id: msg.id,
        data: result.data,
        durationSec: result.durationSec,
        width: result.width,
        height: result.height,
        hardware: result.hardware,
        seconds: Math.round((performance.now() - t0) / 100) / 10
      },
      [result.data]
    )
  } catch (err) {
    const cancelled = (err as Error)?.name === 'AbortError'
    post({ type: 'error', id: msg.id, message: cancelled ? 'Cancelled' : ((err as Error)?.message ?? String(err)), cancelled })
  } finally {
    abort = null
  }
}
