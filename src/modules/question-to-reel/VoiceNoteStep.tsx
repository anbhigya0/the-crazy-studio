import { useEffect, useMemo, useRef, useState } from 'react'
import { useCapabilities } from '../../capabilities/useCapabilities'
import { extensionFor, startRecording, type Recording } from '../../media/recorder'
import { pickWithInput } from '../../media/pickFile'
import { objectUrlFor, releaseObjectUrl } from '../../media/objectUrl'
import type { Project, VoiceNote } from '../../project/project'
import type { ProjectDb } from '../../project/projectDb'
import { DEFAULT_SETTINGS, type InterpretedSettings } from '../../settings/clipSettings'
import { interpretWithRules } from '../../settings/ruleParser'
import { CLAUDE_MODEL, forgetApiKey, loadApiKey, saveApiKey } from '../../settings/claudeKey'
import { chooseModel, LANGUAGES, type Language } from '../../transcribe/models'
import { transcriber, type TranscribeProgress } from '../../transcribe/transcriber'
import SettingsEditor from './SettingsEditor'

interface Props {
  project: Project
  db: ProjectDb
  onProjectChange(p: Project): void
}

const AUDIO_ACCEPT = 'audio/*,.m4a,.mp3,.wav,.ogg,.opus,.webm,.aac,.flac'

/** W2: the teacher says how the clips should be cut; the app turns that into settings. */
export default function VoiceNoteStep({ project, db, onProjectChange }: Props) {
  const caps = useCapabilities()
  const note = project.voiceNote
  const [recording, setRecording] = useState<Recording | null>(null)
  const [recSeconds, setRecSeconds] = useState(0)
  const [progress, setProgress] = useState<TranscribeProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [language, setLanguage] = useState<Language>('hindi')
  const [draft, setDraft] = useState(note?.text ?? '')
  const [typing, setTyping] = useState(false)
  const [claudeBusy, setClaudeBusy] = useState(false)

  useEffect(() => setDraft(project.voiceNote?.text ?? ''), [project.voiceNote?.text])

  const save = async (p: Project) => {
    await db.put(p)
    onProjectChange(p)
  }

  // ---- capture -------------------------------------------------------------
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const beginRecording = async () => {
    setError(null)
    try {
      const rec = await startRecording(300, () => void finishRecording(rec))
      setRecording(rec)
      setRecSeconds(0)
      const t0 = Date.now()
      timer.current = setInterval(() => setRecSeconds(Math.floor((Date.now() - t0) / 1000)), 250)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const finishRecording = async (rec: Recording) => {
    if (timer.current) clearInterval(timer.current)
    const blob = await rec.stop()
    setRecording(null)
    if (blob.size < 2000) {
      setError('The recording is empty. Check the microphone and try again.')
      return
    }
    await attachAudio(blob, `voice-note.${extensionFor(rec.mimeType)}`, 'recorded')
  }
  const cancelRecording = () => {
    if (timer.current) clearInterval(timer.current)
    recording?.cancel()
    setRecording(null)
  }
  useEffect(() => () => recording?.cancel(), [recording])

  const upload = async () => {
    setError(null)
    const picked = await pickWithInput(AUDIO_ACCEPT)
    if (!picked) return
    if (picked.file.size > 100 * 1024 * 1024) {
      setError('That file is larger than 100 MB. A voice note is usually under 5 MB.')
      return
    }
    await attachAudio(picked.file, picked.file.name, 'uploaded')
  }

  // ---- speech to text -------------------------------------------------------
  const attachAudio = async (audio: Blob, name: string, source: VoiceNote['source']) => {
    if (project.voiceNote) releaseObjectUrl(project.voiceNote.audio)
    const vn: VoiceNote = { audio, mimeType: audio.type || 'audio/webm', name, source, createdAt: new Date().toISOString(), text: null }
    const withNote = { ...project, voiceNote: vn }
    await save(withNote)
    await transcribeNote(withNote)
  }

  const transcribeNote = async (p: Project) => {
    if (!caps || !p.voiceNote) return
    const auto = chooseModel(caps)
    setError(null)
    setProgress({ stage: 'model', fraction: 0, message: 'Starting…' })
    try {
      const t = await transcriber.run({
        file: p.voiceNote.audio,
        durationSec: 0,
        model: auto.model,
        device: auto.device,
        language,
        shaderF16: caps.webgpu.shaderF16,
        onProgress: setProgress
      })
      const text = t.segments.map((s) => s.text).join(' ').trim()
      if (!text) throw new Error('No speech was recognised in the voice note. Record again, closer to the microphone.')
      await applyText(p, text)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message)
    } finally {
      setProgress(null)
    }
  }

  // ---- interpretation ---------------------------------------------------------
  const applyText = async (p: Project, text: string, settings?: InterpretedSettings) => {
    const vn = p.voiceNote ?? { audio: new Blob(), mimeType: '', name: 'typed', source: 'typed' as const, createdAt: new Date().toISOString(), text: null }
    const next = { ...p, voiceNote: { ...vn, text }, settings: settings ?? interpretWithRules(text) }
    await save(next)
    setDraft(text)
    setTyping(false)
  }

  const askClaude = async () => {
    const key = loadApiKey()?.key
    if (!key || !draft.trim()) return
    setError(null)
    setClaudeBusy(true)
    try {
      // The SDK is only downloaded when someone actually uses Claude.
      const { interpretWithClaude, ClaudeInterpretError } = await import('../../settings/claudeInterpreter')
      try {
        const result = await interpretWithClaude(draft.trim(), key)
        await applyText(project, draft.trim(), result)
      } catch (e) {
        setError(e instanceof ClaudeInterpretError ? e.message : `Claude could not be used: ${(e as Error).message}`)
      }
    } catch (e) {
      setError(`Claude could not be loaded: ${(e as Error).message}`)
    } finally {
      setClaudeBusy(false)
    }
  }

  const audioUrl = useMemo(() => (note && note.audio.size ? objectUrlFor(note.audio) : null), [note])
  const busy = !!progress || !!recording || claudeBusy
  const canRecord = !!caps?.microphoneApi && !!caps?.mediaRecorder.available

  return (
    <section className="step-panel">
      <h2>Voice note: how should the clips be cut?</h2>
      <p className="muted small">
        Say it in Hindi, English or Hinglish, for example: “har question alag banana, pura solution rakhna, intro hata do, subtitle mat lagana, ek minute se
        zyada nahi.” You can also type it.
      </p>

      {!recording && !progress && (
        <div className="form-row">
          <label>
            <span>Language of the voice note</span>
            <select value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {!recording && !progress && (
        <div className="actions left wrap">
          {canRecord && (
            <button className="primary" onClick={beginRecording} disabled={busy || !caps}>
              <span className="rec-dot idle" aria-hidden /> {note ? 'Record again' : 'Record voice note'}
            </button>
          )}
          <button className="secondary" onClick={upload} disabled={busy || !caps}>
            Upload a recording
          </button>
          <button className="secondary" onClick={() => setTyping(true)} disabled={busy}>
            Type instructions
          </button>
        </div>
      )}

      {recording && (
        <div className="progress-box recording" aria-live="polite">
          <div className="progress-head">
            <strong>
              <span className="rec-dot" aria-hidden /> Recording… {Math.floor(recSeconds / 60)}:{String(recSeconds % 60).padStart(2, '0')}
            </strong>
            <span className="muted small">Up to 5 minutes</span>
          </div>
          <div className="actions left">
            <button className="primary" onClick={() => finishRecording(recording)}>
              Stop and use
            </button>
            <button className="secondary" onClick={cancelRecording}>
              Discard
            </button>
          </div>
        </div>
      )}

      {progress && (
        <div className="progress-box" aria-live="polite">
          <div className="progress-head">
            <strong>Understanding the voice note</strong>
            <span className="muted small">{progress.message}</span>
          </div>
          <progress value={progress.fraction ?? undefined} max={1} />
          <button className="secondary" onClick={() => transcriber.cancel()}>
            Cancel
          </button>
        </div>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {audioUrl && !recording && <audio className="voice-player" src={audioUrl} controls preload="metadata" />}

      {(typing || note?.text != null) && !progress && (
        <div className="instruction">
          <label className="block-field">
            <span>{note?.source === 'typed' || typing ? 'Instructions' : 'What the app heard (fix any mistakes, then press Update)'}</span>
            <textarea rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="har question alag, pura solution, intro hata do…" />
          </label>
          <div className="actions left wrap">
            <button className="primary" disabled={!draft.trim() || busy} onClick={() => applyText(project, draft.trim())}>
              Update settings
            </button>
            <ClaudeButton busy={claudeBusy} disabled={!draft.trim() || busy} onAsk={askClaude} />
          </div>
        </div>
      )}

      {project.settings && (
        <>
          <h3>
            Clip settings <span className="badge">{project.settings.source === 'claude' ? `understood by Claude` : project.settings.source === 'rules' ? 'understood offline' : 'set by hand'}</span>
          </h3>
          <SettingsEditor value={project.settings} onChange={(s) => save({ ...project, settings: s })} />
          <button className="link small" onClick={() => save({ ...project, settings: { settings: { ...DEFAULT_SETTINGS }, reasons: [], source: 'manual', instruction: '' } })}>
            Reset to defaults
          </button>
        </>
      )}
    </section>
  )
}

/** "Improve with Claude" plus the one-time API key form. The key never leaves this browser except to Anthropic. */
function ClaudeButton({ busy, disabled, onAsk }: { busy: boolean; disabled: boolean; onAsk(): void }) {
  const [hasKey, setHasKey] = useState(!!loadApiKey())
  const [open, setOpen] = useState(false)
  const [key, setKey] = useState('')
  const [remember, setRemember] = useState(false)

  if (hasKey) {
    return (
      <>
        <button className="secondary" disabled={disabled} onClick={onAsk}>
          {busy ? 'Asking Claude…' : 'Improve with Claude'}
        </button>
        <button
          className="link small"
          onClick={() => {
            forgetApiKey()
            setHasKey(false)
          }}
        >
          Forget API key
        </button>
      </>
    )
  }
  if (!open) {
    return (
      <button className="link small" onClick={() => setOpen(true)}>
        Use Claude for better understanding (optional)
      </button>
    )
  }
  return (
    <div className="claude-key">
      <p className="muted small">
        Needs your own Anthropic API key. Only the text of the voice note is sent, directly from this browser to Anthropic ({CLAUDE_MODEL}); each request is
        billed to your key. Without a key, settings are understood offline.
      </p>
      <input type="password" autoComplete="off" placeholder="sk-ant-…" value={key} onChange={(e) => setKey(e.target.value)} />
      <label className="check">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember on this device
      </label>
      <div className="actions left">
        <button
          className="primary"
          disabled={!key.trim().startsWith('sk-')}
          onClick={() => {
            saveApiKey(key, remember)
            setKey('')
            setHasKey(true)
            setOpen(false)
          }}
        >
          Save key
        </button>
        <button className="secondary" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  )
}
