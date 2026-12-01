import { useMemo, useState } from 'react'
import { detectWithRules } from '../../analysis/detectRules'
import { allWords } from '../../analysis/edit'
import type { Analysis, ClipCandidate, Range } from '../../analysis/types'
import type { Project } from '../../project/project'
import type { ProjectDb } from '../../project/projectDb'
import { DEFAULT_SETTINGS } from '../../settings/clipSettings'
import { loadApiKey } from '../../settings/claudeKey'
import ClipEditor from './ClipEditor'

interface Props {
  project: Project
  file: File
  db: ProjectDb
  onProjectChange(p: Project): void
  onPlayClip(ranges: Range[], id: string): void
  playingId: string | null
}

/** W3 + W4: find every question automatically, then review, adjust and approve each clip. */
export default function AnalyseStep({ project, file, db, onProjectChange, onPlayClip, playingId }: Props) {
  const [busy, setBusy] = useState<'rules' | 'claude' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const transcript = project.transcript
  const settings = project.settings?.settings ?? DEFAULT_SETTINGS
  const analysis = project.analysis
  const hasKey = !!loadApiKey()

  const saveAnalysis = async (a: Analysis) => {
    const next = { ...project, analysis: a }
    await db.put(next)
    onProjectChange(next)
  }

  const run = async (engine: 'rules' | 'claude') => {
    if (!transcript) return
    const reviewed = analysis?.clips.some((c) => c.status !== 'pending' || c.edited)
    if (reviewed && !confirm('Finding the questions again replaces your approvals and adjustments. Continue?')) return
    setError(null)
    setBusy(engine)
    try {
      if (engine === 'rules') {
        await saveAnalysis(detectWithRules(transcript, settings))
      } else {
        const key = loadApiKey()?.key
        if (!key) throw new Error('Add your Anthropic API key in the voice-note step first.')
        const { detectWithClaude } = await import('../../analysis/detectClaude')
        await saveAnalysis(await detectWithClaude(transcript, settings, key))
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
            <button className={analysis ? 'secondary' : 'primary'} onClick={() => run('rules')} disabled={!!busy}>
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

      {analysis && !busy && transcript && (
        <Review
          analysis={analysis}
          file={file}
          duration={transcript.durationSec}
          words={allWords(transcript.segments)}
          onChange={saveAnalysis}
          onPlayClip={onPlayClip}
          playingId={playingId}
        />
      )}
    </section>
  )
}

function Review({
  analysis,
  file,
  duration,
  words,
  onChange,
  onPlayClip,
  playingId
}: {
  analysis: Analysis
  file: File
  duration: number
  words: ReturnType<typeof allWords>
  onChange(a: Analysis): void
  onPlayClip(r: Range[], id: string): void
  playingId: string | null
}) {
  const { clips, intro, outro, notes } = analysis
  const [open, setOpen] = useState<string | null>(null)
  const counts = useMemo(
    () => ({
      approved: clips.filter((c) => c.status === 'approved').length,
      rejected: clips.filter((c) => c.status === 'rejected').length,
      pending: clips.filter((c) => c.status === 'pending').length
    }),
    [clips]
  )

  const update = (clip: ClipCandidate) => onChange({ ...analysis, clips: clips.map((c) => (c.id === clip.id ? clip : c)) })
  const setStatus = (id: string, status: ClipCandidate['status']) => onChange({ ...analysis, clips: clips.map((c) => (c.id === id ? { ...c, status } : c)) })
  const approveWhere = (pred: (c: ClipCandidate) => boolean) =>
    onChange({ ...analysis, clips: clips.map((c) => (c.status === 'pending' && pred(c) ? { ...c, status: 'approved' } : c)) })
  const sureCount = clips.filter((c) => c.status === 'pending' && c.confidence >= 0.8).length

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

      <div className="review-bar">
        <span className="tally">
          <span className="yes">{counts.approved} approved</span> · <span className="no">{counts.rejected} rejected</span> · {counts.pending} to review
        </span>
        <div className="actions left wrap">
          {sureCount > 0 && (
            <button className="secondary small-btn" onClick={() => approveWhere((c) => c.confidence >= 0.8)}>
              Approve the {sureCount} sure ones (≥ 80 %)
            </button>
          )}
          {counts.pending > 0 && (
            <button className="secondary small-btn" onClick={() => approveWhere(() => true)}>
              Approve all remaining
            </button>
          )}
        </div>
      </div>
      <p className="muted small">Automatic detection can be wrong. Play each clip, adjust its start or end if needed, then approve or reject it.</p>

      <ol className="clips">
        {clips.map((c) => (
          <li key={c.id} className={`clip status-${c.status}${playingId === c.id ? ' playing' : ''}`}>
            <ClipSummary clip={c} onPlay={() => onPlayClip(c.ranges, c.id)} />
            <div className="clip-actions">
              <button className={`small-btn ${c.status === 'approved' ? 'approve on' : 'approve'}`} aria-pressed={c.status === 'approved'} onClick={() => setStatus(c.id, c.status === 'approved' ? 'pending' : 'approved')}>
                ✓ {c.status === 'approved' ? 'Approved' : 'Approve'}
              </button>
              <button className={`small-btn ${c.status === 'rejected' ? 'reject on' : 'reject'}`} aria-pressed={c.status === 'rejected'} onClick={() => setStatus(c.id, c.status === 'rejected' ? 'pending' : 'rejected')}>
                ✕ {c.status === 'rejected' ? 'Rejected' : 'Reject'}
              </button>
              <button className="secondary small-btn" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
                {open === c.id ? 'Close editor' : 'Adjust start / end'}
              </button>
              {c.edited && <span className="badge">adjusted</span>}
            </div>
            {open === c.id && <ClipEditor clip={c} clips={clips} file={file} words={words} settings={analysis.settings} duration={duration} onUpdate={update} />}
          </li>
        ))}
      </ol>
    </div>
  )
}

function ClipSummary({ clip, onPlay }: { clip: ClipCandidate; onPlay(): void }) {
  const level = clip.confidence >= 0.8 ? 'high' : clip.confidence >= 0.6 ? 'medium' : 'low'
  return (
    <>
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
    </>
  )
}

function clock(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
