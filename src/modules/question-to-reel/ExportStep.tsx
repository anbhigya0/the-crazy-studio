import { useEffect, useRef, useState } from 'react'
import type { Project } from '../../project/project'
import { DEFAULT_SETTINGS } from '../../settings/clipSettings'
import { exportAll, type ClipProgress, type ExportSummary } from '../../export/exporter'
import { exportFolderName } from '../../export/fileNames'
import { canPickFolder, folderSink, zipSink, type ExportSink } from '../../export/save'
import { formatBytes } from '../../lib/format'

interface Props {
  project: Project
  file: File
}

/** W5: one MP4 per approved question plus a Premiere XML, rendered in the browser. */
export default function ExportStep({ project, file }: Props) {
  const clips = (project.analysis?.clips ?? []).filter((c) => c.status === 'approved').sort((a, b) => a.start_time - b.start_time)
  const notReviewed = (project.analysis?.clips ?? []).filter((c) => c.status === 'pending').length
  const settings = project.analysis?.settings ?? project.settings?.settings ?? DEFAULT_SETTINGS
  const folderPossible = canPickFolder()
  const [asZip, setAsZip] = useState(!folderPossible)
  const [progress, setProgress] = useState<ClipProgress[] | null>(null)
  const [summary, setSummary] = useState<(ExportSummary & { where: string; kind: ExportSink['kind'] }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const abort = useRef<AbortController | null>(null)

  // Keep the screen on while exporting (phones pause background work).
  useEffect(() => {
    if (!running) return
    let lock: { release(): Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }
    nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {})
    return () => void lock?.release().catch(() => {})
  }, [running])

  const start = async () => {
    setError(null)
    setSummary(null)
    const folder = exportFolderName(project.name)
    let sink: ExportSink | null
    try {
      sink = asZip ? zipSink(`${folder}.zip`) : await folderSink(folder)
    } catch (e) {
      setError(`Could not open the folder: ${(e as Error).message}`)
      return
    }
    if (!sink) return // folder picker cancelled
    abort.current = new AbortController()
    setRunning(true)
    try {
      const result = await exportAll({ source: file, projectName: project.name, clips, settings, sink, onUpdate: setProgress, signal: abort.current.signal })
      setSummary({ ...result, where: sink.label, kind: sink.kind })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setRunning(false)
      abort.current = null
    }
  }

  const total = progress?.length ?? 0
  const finished = progress?.filter((p) => p.state === 'done').length ?? 0
  const overall = progress ? progress.reduce((n, p) => n + (p.state === 'done' ? 1 : p.state === 'working' ? p.fraction : 0), 0) / Math.max(1, total) : 0

  return (
    <section className="step-panel">
      <h2>Export all</h2>
      {!project.analysis ? (
        <p className="muted">Find the questions first.</p>
      ) : clips.length === 0 ? (
        <p className="muted">Approve at least one clip above. Only approved clips are exported.</p>
      ) : (
        <>
          <p className="muted small">
            {clips.length} approved {clips.length === 1 ? 'clip' : 'clips'} → one MP4 each ({settings.aspectRatio === '9:16' ? '1080×1920 vertical' : settings.aspectRatio === '1:1' ? '1080×1080 square' : '1920×1080'},
            original audio{settings.keepTeacherVisible && settings.aspectRatio !== '16:9' ? ', whole frame on a blurred background' : ''}) plus a Premiere Pro XML timeline and a clips.json list.
            {notReviewed > 0 && ` ${notReviewed} clip${notReviewed > 1 ? 's' : ''} not reviewed will be skipped.`}
          </p>
          {!running && (
            <>
              {folderPossible && (
                <label className="check">
                  <input type="checkbox" checked={asZip} onChange={(e) => setAsZip(e.target.checked)} /> Download as one ZIP instead of saving into a folder
                </label>
              )}
              <div className="actions left">
                <button className="primary" onClick={start}>
                  {asZip ? `Export all ${clips.length} as ZIP` : `Export all ${clips.length} into a folder…`}
                </button>
              </div>
            </>
          )}
        </>
      )}

      {running && (
        <div className="progress-box" aria-live="polite">
          <div className="progress-head">
            <strong>
              Exporting {Math.min(finished + 1, total)} of {total}
            </strong>
            <span className="muted small">Keep this tab open and in front.</span>
          </div>
          <progress value={overall} max={1} />
          <button className="secondary" onClick={() => abort.current?.abort()}>
            Cancel
          </button>
        </div>
      )}

      {progress && (
        <ul className="export-list">
          {progress.map((p) => (
            <li key={p.id} className={`exp-${p.state}`}>
              <span className="exp-name">{p.fileName}</span>
              <span className="exp-state">
                {p.state === 'working' && `${Math.round(p.fraction * 100)}%`}
                {p.state === 'waiting' && 'waiting'}
                {p.state === 'done' && `✓ ${p.sizeBytes ? formatBytes(p.sizeBytes) : ''} · ${p.seconds}s${p.hardware === 'prefer-software' ? ' · CPU' : ''}`}
                {p.state === 'failed' && '✕ failed'}
                {p.state === 'cancelled' && 'cancelled'}
              </span>
              {p.state === 'working' && <progress value={p.fraction} max={1} />}
              {p.message && <span className="exp-msg">{p.message}</span>}
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {summary && !running && (
        <div className={`export-done${summary.failed.length ? ' partial' : ''}`}>
          {summary.files.length > 0 ? (
            <p>
              <strong>
                {summary.files.length} {summary.files.length === 1 ? 'clip' : 'clips'} exported in {Math.round(summary.seconds)} s
              </strong>{' '}
              {summary.kind === 'folder' ? `into “${summary.where}”` : `as “${summary.where}” (check your downloads)`}, with “Premiere timeline.xml” and “clips.json”.
            </p>
          ) : (
            <p>Nothing was exported.</p>
          )}
          {summary.failed.length > 0 && <p className="error">Failed: {summary.failed.join(', ')}</p>}
          {summary.cancelled && <p className="muted">Export was cancelled{summary.kind === 'folder' && summary.files.length ? '; finished clips were kept' : ''}.</p>}
          {summary.files.length > 0 && (
            <p className="muted small">
              Premiere: File → Import → “Premiere timeline.xml”. Keep the XML next to the MP4s; if Premiere asks for a file, point it to this folder once.
            </p>
          )}
        </div>
      )}
    </section>
  )
}
