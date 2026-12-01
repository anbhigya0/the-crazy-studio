import { useMemo, useRef } from 'react'
import { checkVideo } from '../../media/videoInfo'
import { objectUrlFor, releaseObjectUrl } from '../../media/objectUrl'
import type { ProjectDb } from '../../project/projectDb'
import { formatBytes, formatDuration } from '../../lib/format'
import type { OpenState } from './QuestionToReel'

interface Props {
  open: OpenState
  db: ProjectDb
  onClose(): void
}

/** Shows the loaded video. The voice-note step (W2) continues from here. */
export default function ProjectOverview({ open, onClose }: Props) {
  const { project, file } = open
  const info = project.source.info
  // A blob URL plays the local file directly; seeking works in every browser.
  const url = objectUrlFor(file)
  const videoRef = useRef<HTMLVideoElement>(null)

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
        <video ref={videoRef} className="preview" src={url} controls playsInline preload="metadata" />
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
      <p className="muted next">Next step: record or upload your voice note (coming in W2).</p>
    </div>
  )
}
