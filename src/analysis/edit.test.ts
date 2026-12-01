import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../settings/clipSettings'
import type { Word } from '../transcribe/transcript'
import { boundsFor, keptRanges, moveClip, snapToWords } from './edit'
import type { ClipCandidate } from './types'

const words: Word[] = [
  { text: 'Question', start: 10, end: 10.5 },
  { text: 'one.', start: 10.6, end: 11 },
  { text: 'A', start: 12, end: 12.2 },
  { text: 'train', start: 12.3, end: 12.8 },
  { text: 'answer', start: 20, end: 20.5 },
  { text: 'is', start: 20.6, end: 20.8 },
  { text: 'sixty.', start: 20.9, end: 21.5 },
  { text: 'Question', start: 25, end: 25.5 },
  { text: 'two.', start: 25.6, end: 26 }
]

function clip(over: Partial<ClipCandidate>): ClipCandidate {
  return {
    id: 'a',
    question_number: 1,
    question_title: 't',
    start_time: 9.6,
    end_time: 22.3,
    duration: 12.7,
    ranges: [{ start: 9.6, end: 22.3 }],
    transcript: '',
    confidence: 0.9,
    detection_reason: 'cue',
    warnings: [],
    status: 'pending',
    ...over
  }
}

describe('snapToWords', () => {
  it('moves a start inside a word to before it, an end inside a word to after it', () => {
    expect(snapToWords(12.5, words, 'start')).toBeCloseTo(12.25)
    expect(snapToWords(20.7, words, 'end')).toBeCloseTo(20.85)
  })
  it('leaves times in silence alone', () => {
    expect(snapToWords(11.5, words, 'start')).toBe(11.5)
  })
})

describe('boundsFor', () => {
  const clips = [clip({ id: 'a', start_time: 9.6, end_time: 22.3 }), clip({ id: 'b', start_time: 24.6, end_time: 40, status: 'rejected' }), clip({ id: 'c', start_time: 41, end_time: 60 })]
  it('stops at neighbours that are still in play, ignores rejected ones', () => {
    expect(boundsFor(clips, 'a', 100)).toEqual({ min: 0, max: 41 })
    expect(boundsFor(clips, 'c', 100)).toEqual({ min: 22.3, max: 100 })
  })
})

describe('moveClip', () => {
  const bounds = { min: 0, max: 24.6 }

  it('applies new bounds, snaps off words, recomputes transcript and duration', () => {
    const c = moveClip(clip({}), { start: 12.5, end: 20.7 }, words, DEFAULT_SETTINGS, bounds)
    expect(c.start_time).toBeCloseTo(12.25)
    expect(c.end_time).toBeCloseTo(20.85)
    expect(c.transcript).toBe('train answer is')
    expect(c.duration).toBeCloseTo(8.6, 1)
    expect(c.edited).toBe(true)
    expect(c.detection_reason).toMatch(/adjusted by you/)
    expect(c.confidence).toBe(0.9)
  })

  it('cannot overlap the next clip or go before the video', () => {
    const c = moveClip(clip({}), { start: -5, end: 30 }, words, DEFAULT_SETTINGS, bounds)
    expect(c.start_time).toBe(0)
    expect(c.end_time).toBe(24.6)
  })

  it('keeps a minimum length when handles cross', () => {
    const c = moveClip(clip({}), { start: 15, end: 14 }, words, DEFAULT_SETTINGS, bounds)
    expect(c.end_time - c.start_time).toBeGreaterThanOrEqual(2)
  })

  it('re-cuts long pauses inside the new bounds', () => {
    const s = { ...DEFAULT_SETTINGS, removeLongPauses: true, pauseThresholdSec: 2 }
    expect(keptRanges(words, 9.6, 22, s)).toHaveLength(2) // 12.8 → 20 is a 7.2 s pause
    const c = moveClip(clip({}), { start: 9.6, end: 22 }, words, s, bounds)
    expect(c.ranges).toHaveLength(2)
    expect(c.duration).toBeLessThan(c.end_time - c.start_time)
  })

  it('updates the length-limit warning', () => {
    const s = { ...DEFAULT_SETTINGS, maxClipSec: 10 }
    expect(moveClip(clip({}), { start: 9.6, end: 22.3 }, words, s, bounds).warnings.join()).toMatch(/10 s limit/)
    expect(moveClip(clip({ warnings: ['Longer than your 10 s limit'] }), { start: 12, end: 21.6 }, words, s, bounds).warnings.join()).not.toMatch(/limit/)
  })
})
