import { useMemo, useRef, useState } from 'react'
import { boundsFor, moveClip } from '../../analysis/edit'
import type { ClipCandidate } from '../../analysis/types'
import { objectUrlFor } from '../../media/objectUrl'
import { useRangePlayer } from '../../lib/useRangePlayer'
import type { ClipSettings } from '../../settings/clipSettings'
import type { Word } from '../../transcribe/transcript'
import BoundaryBar from './BoundaryBar'

interface Props {
  clip: ClipCandidate
  clips: ClipCandidate[]
  file: File
  words: Word[]
  settings: ClipSettings
  duration: number
  onUpdate(clip: ClipCandidate): void
}

const PREVIEW_EDGE_SEC = 3

/** Adjust one clip: its own preview player, a zoomed timeline with handles, and nudge buttons. No typing of timestamps. */
export default function ClipEditor({ clip, clips, file, words, settings, duration, onUpdate }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const player = useRangePlayer(videoRef)
  const [draft, setDraft] = useState({ start: clip.start_time, end: clip.end_time })
  const [playhead, setPlayhead] = useState<number | null>(null)
  const bounds = useMemo(() => boundsFor(clips, clip.id, duration), [clips, clip.id, duration])

  // The visible window: a little context around the clip, widened if a handle goes outside it.
  const original = clip.detected ?? { start_time: clip.start_time, end_time: clip.end_time }
  const from = Math.max(0, Math.min(original.start_time, draft.start) - 12)
  const to = Math.min(duration, Math.max(original.end_time, draft.end) + 12)

  const commit = (next: { start: number; end: number }) => {
    const moved = moveClip(clip, next, words, settings, bounds)
    setDraft({ start: moved.start_time, end: moved.end_time })
    onUpdate(moved.detected ? moved : { ...moved, detected: clip.detected ?? snapshot(clip) })
  }
  const nudge = (edge: 'start' | 'end', d: number) => commit(edge === 'start' ? { start: draft.start + d, end: draft.end } : { start: draft.start, end: draft.end + d })

  const reset = () => {
    if (!clip.detected) return
    const d = clip.detected
    setDraft({ start: d.start_time, end: d.end_time })
    onUpdate({ ...clip, ...d, edited: false, detection_reason: clip.detection_reason.replace(/; boundaries adjusted by you/, '') })
  }

  const firstWords = words.filter((w) => w.start >= draft.start - 0.01).slice(0, 8).map((w) => w.text).join(' ')
  const lastWords = words.filter((w) => w.end <= draft.end + 0.01).slice(-8).map((w) => w.text).join(' ')

  return (
    <div className="editor">
      <video
        ref={videoRef}
        className="editor-video"
        src={objectUrlFor(file)}
        playsInline
        preload="metadata"
        controls
        onLoadedMetadata={(e) => {
          // Open at the clip, not at the start of the lecture.
          e.currentTarget.currentTime = draft.start
        }}
        onTimeUpdate={(e) => setPlayhead(e.currentTarget.currentTime)}
      />
      <BoundaryBar
        from={from}
        to={to}
        start={draft.start}
        end={draft.end}
        words={words}
        playhead={playhead}
        onChange={setDraft}
        onCommit={commit}
        onSeek={(t) => {
          player.stop()
          if (videoRef.current) videoRef.current.currentTime = t
        }}
      />
      <div className="edges">
        <div className="edge">
          <strong>Start {fmt(draft.start)}</strong>
          <span className="muted small">“{firstWords}…”</span>
          <div className="nudges">
            <button className="secondary small-btn" onClick={() => nudge('start', -0.5)} aria-label="Start 0.5 seconds earlier">
              −0.5 s
            </button>
            <button className="secondary small-btn" onClick={() => nudge('start', 0.5)} aria-label="Start 0.5 seconds later">
              +0.5 s
            </button>
            <button className="secondary small-btn" onClick={() => player.play([{ start: draft.start, end: Math.min(draft.end, draft.start + PREVIEW_EDGE_SEC) }], 'start')}>
              ▶ First {PREVIEW_EDGE_SEC} s
            </button>
          </div>
        </div>
        <div className="edge">
          <strong>End {fmt(draft.end)}</strong>
          <span className="muted small">“…{lastWords}”</span>
          <div className="nudges">
            <button className="secondary small-btn" onClick={() => nudge('end', -0.5)} aria-label="End 0.5 seconds earlier">
              −0.5 s
            </button>
            <button className="secondary small-btn" onClick={() => nudge('end', 0.5)} aria-label="End 0.5 seconds later">
              +0.5 s
            </button>
            <button className="secondary small-btn" onClick={() => player.play([{ start: Math.max(draft.start, draft.end - PREVIEW_EDGE_SEC), end: draft.end }], 'end')}>
              ▶ Last {PREVIEW_EDGE_SEC} s
            </button>
          </div>
        </div>
      </div>
      <div className="actions left wrap">
        <button className="primary small-btn" onClick={() => player.play(clip.ranges, 'clip')}>
          {player.playingId === 'clip' ? 'Playing…' : '▶ Play whole clip'}
        </button>
        {clip.edited && (
          <button className="link small" onClick={reset}>
            Undo my changes
          </button>
        )}
      </div>
    </div>
  )
}

function snapshot(c: ClipCandidate) {
  return { start_time: c.start_time, end_time: c.end_time, ranges: c.ranges, duration: c.duration, transcript: c.transcript }
}

function fmt(t: number): string {
  return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`
}
