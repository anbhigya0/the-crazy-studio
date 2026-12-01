import type { ClipSettings } from '../settings/clipSettings'
import type { Word } from '../transcribe/transcript'
import { PAUSE_KEEP } from './refine'
import type { ClipCandidate, Range } from './types'

/** The smallest clip a user can make by dragging. */
export const MIN_CLIP_SEC = 2

const round = (n: number) => Math.round(n * 100) / 100

/**
 * Move a boundary so it never cuts a word in half: a start inside a word moves to just before it,
 * an end inside a word moves to just after it.
 */
export function snapToWords(t: number, words: Word[], edge: 'start' | 'end'): number {
  for (const w of words) {
    if (t > w.start && t < w.end) return edge === 'start' ? Math.max(0, w.start - 0.05) : w.end + 0.05
    if (w.start > t) break
  }
  return t
}

/** Kept parts of [start, end] when long pauses are removed (same rule as detection). */
export function keptRanges(words: Word[], start: number, end: number, s: ClipSettings): Range[] {
  if (!s.removeLongPauses) return [{ start, end }]
  const inside = words.filter((w) => w.start >= start - 0.01 && w.end <= end + 0.01)
  const ranges: Range[] = []
  let cur = start
  for (let i = 0; i + 1 < inside.length; i++) {
    const gapStart = inside[i].end
    const gapEnd = inside[i + 1].start
    if (gapEnd - gapStart > s.pauseThresholdSec) {
      ranges.push({ start: cur, end: gapStart + PAUSE_KEEP })
      cur = gapEnd - PAUSE_KEEP
    }
  }
  ranges.push({ start: cur, end })
  return ranges
}

export interface Bounds {
  /** End of the previous non-rejected clip (0 if none). */
  min: number
  /** Start of the next non-rejected clip (video length if none). */
  max: number
}

/** Limits for moving a clip: it may not overlap the clips around it that are still in play. */
export function boundsFor(clips: ClipCandidate[], id: string, duration: number): Bounds {
  const active = clips.filter((c) => c.status !== 'rejected' || c.id === id).sort((a, b) => a.start_time - b.start_time)
  const i = active.findIndex((c) => c.id === id)
  return {
    min: i > 0 ? active[i - 1].end_time : 0,
    max: i >= 0 && i + 1 < active.length ? active[i + 1].start_time : duration
  }
}

/**
 * Apply a user's new start/end to a clip: clamp to neighbours and the video, keep a minimum length,
 * snap off words, recompute ranges, duration and transcript. Confidence is left as detected.
 */
export function moveClip(
  clip: ClipCandidate,
  wanted: { start: number; end: number },
  words: Word[],
  settings: ClipSettings,
  bounds: Bounds
): ClipCandidate {
  let start = Math.max(bounds.min, Math.min(wanted.start, bounds.max - MIN_CLIP_SEC))
  let end = Math.min(bounds.max, Math.max(wanted.end, start + MIN_CLIP_SEC))
  start = Math.max(bounds.min, snapToWords(start, words, 'start'))
  end = Math.min(bounds.max, snapToWords(end, words, 'end'))
  if (end - start < MIN_CLIP_SEC) end = Math.min(bounds.max, start + MIN_CLIP_SEC)

  const ranges = keptRanges(words, start, end, settings).map((r) => ({ start: round(r.start), end: round(r.end) }))
  const duration = round(ranges.reduce((n, r) => n + (r.end - r.start), 0))
  const text = words
    .filter((w) => w.start >= start - 0.01 && w.end <= end + 0.01)
    .map((w) => w.text)
    .join(' ')

  const warnings = clip.warnings.filter((w) => !/limit|Very short/.test(w))
  if (settings.maxClipSec && duration > settings.maxClipSec) warnings.push(`Longer than your ${settings.maxClipSec} s limit (${Math.round(duration)} s).`)
  if (duration < 8) warnings.push('Very short clip: check that the whole question is included.')

  const note = 'boundaries adjusted by you'
  return {
    ...clip,
    start_time: ranges[0].start,
    end_time: ranges[ranges.length - 1].end,
    ranges,
    duration,
    transcript: text,
    warnings,
    detection_reason: clip.detection_reason.includes(note) ? clip.detection_reason : `${clip.detection_reason}; ${note}`,
    edited: true
  }
}

/** Words of the whole transcript in time order. */
export function allWords(segments: { words: Word[] }[]): Word[] {
  return segments.flatMap((s) => s.words).filter((w) => w.text.trim())
}
