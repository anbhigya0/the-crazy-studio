import { useEffect, useMemo, useRef, useState } from 'react'
import { useCapabilities } from '../../capabilities/useCapabilities'
import { chooseModel, LANGUAGES, MODELS, type Device, type Language, type ModelId } from '../../transcribe/models'
import { transcriber, type TranscribeProgress } from '../../transcribe/transcriber'
import type { Transcript } from '../../transcribe/transcript'
import type { Project } from '../../project/project'
import type { ProjectDb } from '../../project/projectDb'
import { formatDuration } from '../../lib/format'

interface Props {
  project: Project
  file: File
  db: ProjectDb
  onProjectChange(p: Project): void
  onSeek(seconds: number): void
  currentTime: number
}

const STAGE_LABEL = { model: 'Speech model', audio: 'Audio', transcribe: 'Speech to text' } as const

/** W1: turn the teacher's speech into timestamped text, entirely in the browser. */
export default function TranscribeStep({ project, file, db, onProjectChange, onSeek, currentTime }: Props) {
  const caps = useCapabilities()
  const auto = useMemo(() => (caps ? chooseModel(caps) : null), [caps])
  const [model, setModel] = useState<ModelId | null>(null)
  const [language, setLanguage] = useState<Language>('hindi')
  const [progress, setProgress] = useState<TranscribeProgress | null>(null)
  const [notes, setNotes] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const running = progress !== null
  const transcript = project.transcript ?? null

  const chosenModel = model ?? auto?.model ?? 'small'
  const device: Device = auto?.device === 'webgpu' ? 'webgpu' : 'wasm'

  // Keep the screen awake while working (phones pause background work).
  const wakeLock = useRef<{ release(): Promise<void> } | null>(null)
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }
    if (running && nav.wakeLock && !wakeLock.current) {
      nav.wakeLock.request('screen').then((l) => (wakeLock.current = l)).catch(() => {})
    }
    if (!running && wakeLock.current) {
      wakeLock.current.release().catch(() => {})
      wakeLock.current = null
    }
  }, [running])

  const start = async () => {
    if (!caps) return
    setError(null)
    setNotes([])
    setProgress({ stage: 'model', fraction: 0, message: 'Starting…' })
    try {
      const t = await transcriber.run({
        file,
        durationSec: project.source.info.durationSec,
        model: chosenModel,
        device,
        language,
        shaderF16: caps.webgpu.shaderF16,
        onProgress: setProgress,
        onNote: (n) => setNotes((prev) => [...prev, n])
      })
      const updated = { ...project, transcript: t }
      await db.put(updated)
      onProjectChange(updated)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message)
    } finally {
      setProgress(null)
    }
  }

  const activeSegment = transcript?.segments.findIndex((s) => currentTime >= s.start && currentTime < s.end) ?? -1
  const listRef = useRef<HTMLOListElement>(null)
  useEffect(() => {
    if (activeSegment < 0) return
    const el = listRef.current?.children[activeSegment] as HTMLElement | undefined
    el?.scrollIntoView({ block: 'nearest' })
  }, [activeSegment])

  return (
    <section className="step-panel">
      <h2>Speech to text</h2>
      {!caps && <p className="muted">Checking this device…</p>}

      {caps && !running && (
        <>
          <div className="form-row">
            <label>
              <span>Language spoken</span>
              <select value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
                {LANGUAGES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Speech model</span>
              <select value={chosenModel} onChange={(e) => setModel(e.target.value as ModelId)}>
                {Object.values(MODELS).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} · ~{m.downloadMb[device]} MB{m.id === auto?.model ? ' (recommended)' : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="muted small">
            {MODELS[chosenModel].quality} Runs on the {device === 'webgpu' ? 'graphics chip' : 'CPU'}. The model downloads once and is then
            kept by the browser.
          </p>
          <div className="actions left">
            <button className="primary" onClick={start}>
              {transcript ? 'Transcribe again' : 'Start speech to text'}
            </button>
          </div>
        </>
      )}

      {running && progress && (
        <div className="progress-box" aria-live="polite">
          <div className="progress-head">
            <strong>{STAGE_LABEL[progress.stage]}</strong>
            <span className="muted small">{progress.message}</span>
          </div>
          <progress value={progress.fraction ?? undefined} max={1} />
          <p className="muted small">Keep this tab open and in front; browsers slow down background tabs.</p>
          <button className="secondary" onClick={() => transcriber.cancel()}>
            Cancel
          </button>
        </div>
      )}

      {notes.map((n) => (
        <p key={n} className="note">
          {n}
        </p>
      ))}
      {error && (
        <p className="error" role="alert">
          Speech to text failed: {error}
        </p>
      )}

      {transcript && !running && <TranscriptView transcript={transcript} activeIndex={activeSegment} onSeek={onSeek} listRef={listRef} />}
    </section>
  )
}

function TranscriptView({
  transcript,
  activeIndex,
  onSeek,
  listRef
}: {
  transcript: Transcript
  activeIndex: number
  onSeek(t: number): void
  listRef: React.RefObject<HTMLOListElement | null>
}) {
  const words = transcript.segments.reduce((n, s) => n + s.words.length, 0)
  const speed = transcript.processingSec > 0 ? transcript.durationSec / transcript.processingSec : 0
  return (
    <div className="transcript">
      <p className="muted small">
        {transcript.segments.length} lines · {words} words · took {formatDuration(transcript.processingSec)} ({speed.toFixed(1)}× real time) ·{' '}
        {transcript.model.replace('onnx-community/', '')} on {transcript.device === 'webgpu' ? 'GPU' : 'CPU'}
      </p>
      {transcript.segments.length === 0 ? (
        <p className="muted">No speech was found.</p>
      ) : (
        <ol className="segments" ref={listRef}>
          {transcript.segments.map((s, i) => (
            <li key={`${s.start}-${i}`} className={i === activeIndex ? 'active' : ''}>
              <button onClick={() => onSeek(s.start)} title="Play from here">
                <span className="time">{formatClock(s.start)}</span>
                <span className="text">{s.text}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}
