import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import type { Word } from '../../transcribe/transcript'

interface Props {
  from: number
  to: number
  start: number
  end: number
  words: Word[]
  playhead: number | null
  /** Live updates while dragging. */
  onChange(next: { start: number; end: number }): void
  /** Called once when a drag or key press is finished. */
  onCommit(next: { start: number; end: number }): void
  onSeek(t: number): void
}

/**
 * A zoomed timeline around one clip. Drag the two handles (or use arrow keys: 0.1 s, Shift: 1 s) to move
 * the start and end. Grey marks show where words are spoken, so cuts can be placed in silence.
 */
export default function BoundaryBar({ from, to, start, end, words, playhead, onChange, onCommit, onSeek }: Props) {
  const bar = useRef<HTMLDivElement>(null)
  const span = Math.max(0.001, to - from)
  const pct = (t: number) => `${((Math.min(to, Math.max(from, t)) - from) / span) * 100}%`
  const timeAt = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect()
    return from + Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * span
  }

  const drag = (edge: 'start' | 'end') => (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget
    try {
      el.setPointerCapture(e.pointerId)
    } catch {
      // Some browsers refuse capture for certain pointers; dragging still works while over the handle.
    }
    let last = { start, end }
    const move = (ev: globalThis.PointerEvent) => {
      const t = Math.round(timeAt(ev.clientX) * 10) / 10
      last = edge === 'start' ? { start: Math.min(t, end - 0.5), end } : { start, end: Math.max(t, start + 0.5) }
      onChange(last)
    }
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      onCommit(last)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }

  const keys = (edge: 'start' | 'end') => (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 1 : 0.1
    const d = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : 0
    if (!d) return
    e.preventDefault()
    const next = edge === 'start' ? { start: start + d, end } : { start, end: end + d }
    onChange(next)
    onCommit(next)
  }

  const visibleWords = words.filter((w) => w.end > from && w.start < to)
  const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`

  return (
    <div className="boundary">
      <div
        ref={bar}
        className="bbar"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).classList.contains('handle')) return
          onSeek(timeAt(e.clientX))
        }}
      >
        {visibleWords.map((w, i) => (
          <span key={i} className="bword" style={{ left: pct(w.start), width: `calc(${pct(w.end)} - ${pct(w.start)})` }} />
        ))}
        <span className="bregion" style={{ left: pct(start), width: `calc(${pct(end)} - ${pct(start)})` }} />
        {playhead !== null && playhead >= from && playhead <= to && <span className="bplayhead" style={{ left: pct(playhead) }} />}
        <button
          className="handle"
          style={{ left: pct(start) }}
          onPointerDown={drag('start')}
          onKeyDown={keys('start')}
          role="slider"
          aria-label="Clip start"
          aria-valuemin={from}
          aria-valuemax={to}
          aria-valuenow={start}
          aria-valuetext={clock(start)}
        />
        <button
          className="handle"
          style={{ left: pct(end) }}
          onPointerDown={drag('end')}
          onKeyDown={keys('end')}
          role="slider"
          aria-label="Clip end"
          aria-valuemin={from}
          aria-valuemax={to}
          aria-valuenow={end}
          aria-valuetext={clock(end)}
        />
      </div>
      <div className="bscale">
        <span>{clock(from)}</span>
        <span>{clock(to)}</span>
      </div>
    </div>
  )
}
