import { useState } from 'react'
import { detectWithRules } from '../../analysis/detectRules'
import type { Analysis, ClipCandidate, Range } from '../../analysis/types'
import type { Project } from '../../project/project'
import type { ProjectDb } from '../../project/projectDb'
import { DEFAULT_SETTINGS } from '../../settings/clipSettings'
import { loadApiKey } from '../../settings/claudeKey'

interface Props {
  project: Project
  db: ProjectDb
  onProjectChange(p: Project): void
  onPlayClip(ranges: Range[], id: string): void
  playingId: string | null
}

/** W3: find every question in the transcript and compute its clip boundaries automatically. */
export default function AnalyseStep({ project, db, onProjectChange, onPlayClip, playingId }: Props) {
  const [busy, setBusy] = useState<'rules' | 'claude' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const transcript = project.transcript
  const settings = project.settings?.settings ?? DEFAULT_SETTINGS
  const analysis = project.analysis
  const hasKey = !!loadApiKey()

  const save = async (a: Analysis) => {
    const next = { ...project, analysis: a }
    await db.put(next)
    onProjectChange(next)
  }

  const run = async (engine: 'rules' | 'claude') => {
    if (!transcript) return
    setError(null)
    setBusy(engine)
    try {
      if (engine === 'rules') {
        await save(detectWithRules(transcript, settings))
      } else {
        const key = loadApiKey()?.key
        if (!key) throw new Error('Add your Anthropic API key in the voice-note step first.')
        const { detectWithClaude } = await import('../../analysis/detectClaude')
        await save(await detectWithClaude(transcript, settings, key))
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="step-panel">
      <h2>Find the questions</h2>
      {!transcript ? (
        <p className="muted">Run “Speech to text” above first. The questions are found from what the teacher says.</p>
      ) : (
        <>
          <p className="muted small">
            The app looks for spoken cues like “question 3”, “agla sawal”, “प्रश्न 2” and “the answer is”, then sets each clip’s start and end automatically.
            {!project.settings && ' No voice note yet, so default settings are used.'}
          </p>
          <div className="actions left wrap">
            <button className="primary" onClick={() => run('rules')} disabled={!!busy}>
              {busy === 'rules' ? 'Finding…' : analysis ? 'Find again' : 'Find questions'}
            </button>
            {hasKey && (
              <button className="secondary" onClick={() => run('claude')} disabled={!!busy}>
                {busy === 'claude' ? 'Claude is reading the transcript…' : 'Find with Claude (more accurate)'}
              </button>
            )}
          </div>
        </>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {analysis && !busy && <Results analysis={analysis} onPlayClip={onPlayClip} playingId={playingId} />}
    </section>
  )
}

function Results({ analysis, onPlayClip, playingId }: { analysis: Analysis; onPlayClip(r: Range[], id: string): void; playingId: string | null }) {
  const { clips, intro, outro, notes } = analysis
  return (
    <div className="results">
      <p className="summary">
        <strong>
          {clips.length} {clips.length === 1 ? 'clip' : 'clips'} found
        </strong>
        <span className="badge">{analysis.engine === 'claude' ? 'by Claude' : 'offline'}</span>
        {intro && (
          <span className="muted small">
            Intro {clock(intro.start)}–{clock(intro.end)} {analysis.settings.removeIntro ? 'removed' : 'kept'}
          </span>
        )}
        {outro && (
          <span className="muted small">
            · Ending {clock(outro.start)}–{clock(outro.end)} {analysis.settings.removeOutro ? 'removed' : 'kept'}
          </span>
        )}
      </p>
      {notes.length > 0 && (
        <ul className="notes">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <p className="muted small">Automatic detection can be wrong. Play each clip; review and adjust come in the next step.</p>
      <ol className="clips">
        {clips.map((c) => (
          <ClipRow key={c.id} clip={c} playing={playingId === c.id} onPlay={() => onPlayClip(c.ranges, c.id)} />
        ))}
      </ol>
    </div>
  )
}

function ClipRow({ clip, playing, onPlay }: { clip: ClipCandidate; playing: boolean; onPlay(): void }) {
  const level = clip.confidence >= 0.8 ? 'high' : clip.confidence >= 0.6 ? 'medium' : 'low'
  return (
    <li className={`clip${playing ? ' playing' : ''}`}>
      <div className="clip-head">
        <span className="qnum">Q{clip.question_number}</span>
        <span className="clip-title">{clip.question_title}</span>
        <button className="secondary small-btn" onClick={onPlay}>
          ▶ Play
        </button>
      </div>
      <div className="clip-meta">
        <span>
          {clock(clip.start_time)} – {clock(clip.end_time)}
        </span>
        <span>{Math.round(clip.duration)} s</span>
        <span className={`conf conf-${level}`} title="How sure the detection is. Never 100%.">
          {Math.round(clip.confidence * 100)}% sure
        </span>
        {clip.ranges.length > 1 && <span>{clip.ranges.length - 1} pause cut</span>}
      </div>
      <p className="reason">{clip.detection_reason}</p>
      {clip.warnings.map((w) => (
        <p key={w} className="note">
          {w}
        </p>
      ))}
    </li>
  )
}

function clock(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
