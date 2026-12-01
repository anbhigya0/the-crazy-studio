import { useMemo, useRef, useState } from 'react'
import { checkVideo } from '../../media/videoInfo'
import { objectUrlFor, releaseObjectUrl } from '../../media/objectUrl'
import type { ProjectDb } from '../../project/projectDb'
import type { Project } from '../../project/project'
import { formatBytes, formatDuration } from '../../lib/format'
import type { OpenState } from './QuestionToReel'
import TranscribeStep from './TranscribeStep'
import VoiceNoteStep from './VoiceNoteStep'
import AnalyseStep from './AnalyseStep'
import type { Range } from '../../analysis/types'

interface Props {
  open: OpenState
  db: ProjectDb
  onClose(): void
}

/** The loaded video, its details, and the speech-to-text step. The voice-note step (W2) continues from here. */
export default function ProjectOverview({ open, db, onClose }: Props) {
  const { file } = open
  const [project, setProject] = useState<Project>(open.project)
  const info = project.source.info
  // A blob URL plays the local file directly; seeking works in every browser.
  const url = objectUrlFor(file)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [currentTime, setCurrentTime] = useState(0)

  const close = () => {
    // Detach the player first, then free the URL, so nothing reads a revoked URL.
    const v = videoRef.current
    if (v) {
      v.pause()
      v.removeAttribute('src')
      v.load()
    }
    releaseObjectUrl(file)
    onClose()
  }

  const seek = (t: number) => {
    stopClip()
    const v = videoRef.current
    if (!v) return
    v.currentTime = t
    v.play().catch(() => {})
  }

  // Play one clip exactly as it will be exported: its ranges in order, skipping removed pauses.
  const [playingId, setPlayingId] = useState<string | null>(null)
  const clipPlayback = useRef<{ ranges: Range[]; i: number; raf: number } | null>(null)
  const stopClip = () => {
    if (clipPlayback.current) cancelAnimationFrame(clipPlayback.current.raf)
    clipPlayback.current = null
    setPlayingId(null)
  }
  const playClip = (ranges: Range[], id: string) => {
    const v = videoRef.current
    if (!v || !ranges.length) return
    stopClip()
    const state = { ranges, i: 0, raf: 0 }
    clipPlayback.current = state
    setPlayingId(id)
    v.currentTime = ranges[0].start
    v.play().catch(() => {})
    v.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const tick = () => {
      if (clipPlayback.current !== state) return
      const r = state.ranges[state.i]
      if (v.currentTime >= r.end) {
        if (state.i + 1 < state.ranges.length) {
          state.i++
          v.currentTime = state.ranges[state.i].start
        } else {
          v.pause()
          stopClip()
          return
        }
      }
      state.raf = requestAnimationFrame(tick)
    }
    state.raf = requestAnimationFrame(tick)
  }

  const warnings = useMemo(() => checkVideo(info, file.size, /Mobi|Android|iPhone|iPad/.test(navigator.userAgent)).warnings, [info, file])

  return (
    <div className="project">
      <div className="project-head">
        <h2>{project.name}</h2>
        <button className="secondary" onClick={close}>
          Open another video
        </button>
      </div>

      {warnings.length > 0 && (
        <ul className="notes">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <div className="project-body">
        <video
          ref={videoRef}
          className="preview"
          src={url}
          controls
          playsInline
          preload="metadata"
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        />
        <dl className="facts">
          <dt>Duration</dt>
          <dd>{formatDuration(info.durationSec)}</dd>
          <dt>Resolution</dt>
          <dd>
            {info.width && info.height ? `${info.width}×${info.height}` : '—'}
            {info.fps ? ` · ${info.fps} fps` : ''}
          </dd>
          <dt>Format</dt>
          <dd>
            {info.container} · {info.videoCodec ?? '—'} / {info.audioCodec ?? '—'}
          </dd>
          <dt>Audio</dt>
          <dd>
            {info.audioSampleRate ? `${info.audioSampleRate / 1000} kHz` : '—'}
            {info.audioChannels ? ` · ${info.audioChannels === 1 ? 'mono' : info.audioChannels === 2 ? 'stereo' : `${info.audioChannels} ch`}` : ''}
          </dd>
          <dt>Size</dt>
          <dd>{formatBytes(file.size)}</dd>
          <dt>File</dt>
          <dd className="path">{project.source.name}</dd>
        </dl>
      </div>

      <TranscribeStep project={project} file={file} db={db} onProjectChange={setProject} onSeek={seek} currentTime={currentTime} />

      <VoiceNoteStep project={project} db={db} onProjectChange={setProject} />

      <AnalyseStep project={project} db={db} onProjectChange={setProject} onPlayClip={playClip} playingId={playingId} />

      <p className="muted next">Next step: review, adjust and approve each clip (coming in W4).</p>
    </div>
  )
}
