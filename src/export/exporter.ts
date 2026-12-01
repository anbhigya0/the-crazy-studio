import type { ClipCandidate } from '../analysis/types'
import type { ClipSettings } from '../settings/clipSettings'
import { clipFileName, uniqueNames } from './fileNames'
import { outputSize } from './layout'
import { EXPORT_FPS } from './exportClip'
import { timelineForClips, timelineToXmeml } from './premiereXml'
import type { ExportSink } from './save'
import type { ExportFromWorker, ExportToWorker } from './export.worker'

export interface ClipProgress {
  id: string
  fileName: string
  state: 'waiting' | 'working' | 'done' | 'failed' | 'cancelled'
  fraction: number
  message?: string
  seconds?: number
  sizeBytes?: number
  hardware?: string
}

export interface ExportSummary {
  files: string[]
  failed: string[]
  cancelled: boolean
  seconds: number
}

/**
 * Export All: render every approved clip one after another in a Web Worker, write each file as soon as it
 * is ready, then write the Premiere XML and a JSON list of the clips. One clip at a time keeps memory low on phones.
 */
export async function exportAll(opts: {
  source: Blob
  projectName: string
  clips: ClipCandidate[]
  settings: ClipSettings
  sink: ExportSink
  onUpdate(progress: ClipProgress[]): void
  signal: AbortSignal
}): Promise<ExportSummary> {
  const { clips, settings, sink } = opts
  const names = uniqueNames(clips.map((c) => clipFileName(c.question_number, c.question_title)))
  const progress: ClipProgress[] = clips.map((c, i) => ({ id: c.id, fileName: names[i], state: 'waiting', fraction: 0 }))
  const emit = () => opts.onUpdate(progress.map((p) => ({ ...p })))
  emit()

  const worker = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' })
  const onAbort = () => worker.postMessage({ type: 'cancel' } satisfies ExportToWorker)
  opts.signal.addEventListener('abort', onAbort)
  const t0 = performance.now()
  const done: { id: string; fileName: string; title: string; durationSec: number; clip: ClipCandidate }[] = []
  const failed: string[] = []

  try {
    for (let i = 0; i < clips.length; i++) {
      if (opts.signal.aborted) break
      const clip = clips[i]
      const p = progress[i]
      p.state = 'working'
      emit()
      const result = await new Promise<Extract<ExportFromWorker, { type: 'done' }> | Extract<ExportFromWorker, { type: 'error' }>>((resolve) => {
        const onMsg = (e: MessageEvent<ExportFromWorker>) => {
          const m = e.data
          if (m.id !== clip.id) return
          if (m.type === 'progress') {
            p.fraction = m.fraction
            emit()
          } else if (m.type === 'note') {
            p.message = m.message
            emit()
          } else {
            worker.removeEventListener('message', onMsg)
            worker.removeEventListener('error', onErr)
            resolve(m)
          }
        }
        const onErr = (e: ErrorEvent) => {
          worker.removeEventListener('message', onMsg)
          worker.removeEventListener('error', onErr)
          resolve({ type: 'error', id: clip.id, message: e.message || 'The export worker stopped (possibly out of memory).', cancelled: false })
        }
        worker.addEventListener('message', onMsg)
        worker.addEventListener('error', onErr)
        worker.postMessage({ type: 'clip', id: clip.id, source: opts.source, ranges: clip.ranges, settings } satisfies ExportToWorker)
      })

      if (result.type === 'error') {
        p.state = result.cancelled ? 'cancelled' : 'failed'
        if (!result.cancelled) p.message = result.message
        if (!result.cancelled) failed.push(p.fileName)
        emit()
        if (result.cancelled) break
        continue
      }
      await sink.write(p.fileName, result.data)
      p.state = 'done'
      p.fraction = 1
      p.seconds = result.seconds
      p.sizeBytes = result.data.byteLength
      p.hardware = result.hardware
      emit()
      done.push({ id: clip.id, fileName: p.fileName, title: `Q${clip.question_number} – ${clip.question_title}`, durationSec: result.durationSec, clip })
    }

    if (done.length) {
      const size = outputSize(settings.aspectRatio)
      await sink.write('Premiere timeline.xml', timelineToXmeml(timelineForClips(opts.projectName, size, EXPORT_FPS, done)))
      await sink.write(
        'clips.json',
        JSON.stringify(
          done.map(({ fileName, clip }) => ({
            file: fileName,
            question_number: clip.question_number,
            question_title: clip.question_title,
            start_time: clip.start_time,
            end_time: clip.end_time,
            duration: clip.duration,
            ranges: clip.ranges,
            transcript: clip.transcript,
            confidence: clip.confidence,
            detection_reason: clip.detection_reason,
            edited: !!clip.edited
          })),
          null,
          2
        )
      )
      await sink.finish()
    } else {
      sink.abort()
    }
  } finally {
    opts.signal.removeEventListener('abort', onAbort)
    worker.terminate()
  }

  for (const p of progress) if (p.state === 'waiting' && opts.signal.aborted) p.state = 'cancelled'
  emit()
  return { files: done.map((d) => d.fileName), failed, cancelled: opts.signal.aborted, seconds: Math.round((performance.now() - t0) / 100) / 10 }
}
