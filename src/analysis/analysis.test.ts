import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type ClipSettings } from '../settings/clipSettings'
import type { Transcript } from '../transcribe/transcript'
import { detectWithRules, findQuestionMarkers, indexWords } from './detectRules'
import { MAX_CONFIDENCE } from './types'

/** Build a transcript from [start, end, text] lines, spreading word times evenly inside each line. */
function transcript(lines: [number, number, string][], durationSec: number): Transcript {
  return {
    version: 1,
    model: 'test',
    device: 'wasm',
    language: 'english',
    createdAt: '2026-12-01T00:00:00Z',
    durationSec,
    processingSec: 1,
    segments: lines.map(([start, end, text]) => {
      const ws = text.split(/\s+/).filter(Boolean)
      const step = (end - start) / ws.length
      return {
        text,
        start,
        end,
        words: ws.map((w, i) => ({ text: w, start: +(start + i * step).toFixed(2), end: +(start + (i + 1) * step - 0.05).toFixed(2) }))
      }
    })
  }
}

// The 2:06 English test lecture as Whisper large-v3-turbo transcribed it (line start/end times).
const LECTURE = transcript(
  [
    [0.3, 2.9, 'Hello students, welcome back to the class.'],
    [3.1, 7.9, 'Today we will solve five questions on speed, time, and distance.'],
    [10.0, 11.4, 'Question number 1.'],
    [12.0, 15.6, 'A train covers 300 kilometers in five hours.'],
    [16.0, 17.4, 'What is its speed?'],
    [18.0, 19.6, 'The solution is simple.'],
    [20.0, 23.4, 'Speed equals distance divided by time.'],
    [24.0, 26.6, '300 divided by 5 is 60.'],
    [27.0, 30.0, 'So the answer is 60 km per hour.'],
    [33.0, 34.4, 'Question number 2.'],
    [35.0, 38.6, 'A car moves at 40 km per hour for 3 hours.'],
    [39.0, 40.6, 'How far does it travel?'],
    [41.0, 44.6, 'Distance equals speed multiplied by time.'],
    [45.0, 47.6, '40 times 3 is 120.'],
    [48.0, 51.0, 'The answer is 120 kilometers.'],
    [55.0, 56.4, 'Question number 3.'],
    [57.0, 59.6, 'A man walks 2 kilometers in 30 minutes.'],
    [60.0, 62.6, 'What is his speed in kilometers per hour?'],
    [63.0, 64.6, '30 minutes is half an hour.'],
    [65.0, 67.6, '2 divided by 1 half is 4.'],
    [68.0, 71.0, 'So the speed is 4 km per hour.'],
    [75.0, 76.4, 'Question number 4.'],
    [76.5, 84.6, 'Two trains start towards each other from stations 200 km apart, at speeds of 60 and 40 km per hour.'],
    [85.0, 85.9, 'When do they meet?'],
    [86.0, 89.6, 'Their relative speed is 100 km per hour.'],
    [90.0, 93.6, '200 divided by 100 is 2.'],
    [94.0, 96.0, 'They meet after two hours.'],
    [99.0, 100.4, 'Question number 5.'],
    [101.0, 105.6, 'A cyclist travels 90 km at 15 km per hour.'],
    [106.0, 107.6, 'How long does it take?'],
    [108.0, 110.6, 'Time equals distance divided by speed.'],
    [111.0, 113.6, '90 divided by 15 is 6.'],
    [114.0, 116.0, 'The answer is 6 hours.'],
    [119.0, 121.4, 'That is all for today.'],
    [122.0, 125.6, 'Practice these questions and see you in the next class.']
  ],
  126.67
)

const run = (over: Partial<ClipSettings> = {}) => detectWithRules(LECTURE, { ...DEFAULT_SETTINGS, ...over })

describe('detectWithRules on the test lecture', () => {
  it('finds all five questions at the right times', () => {
    const a = run()
    expect(a.clips.map((c) => c.question_number)).toEqual([1, 2, 3, 4, 5])
    const starts = a.clips.map((c) => c.start_time)
    const truth = [10, 33, 55, 75, 99]
    starts.forEach((s, i) => expect(Math.abs(s - truth[i])).toBeLessThanOrEqual(0.5))
  })

  it('clips never overlap, even when questions follow each other closely', () => {
    const tight = transcript(
      [
        [0, 2, 'question number 1 a'],
        [2.3, 5, 'the answer is 5'],
        [5.6, 7, 'question number 2 b'],
        [7.2, 10, 'the answer is 6']
      ],
      10
    )
    const c = detectWithRules(tight, DEFAULT_SETTINGS).clips
    expect(c).toHaveLength(2)
    expect(c[0].end_time).toBeLessThanOrEqual(c[1].start_time)
  })

  it('each clip ends after its answer and before the next question', () => {
    const a = run()
    for (let i = 0; i < a.clips.length - 1; i++) {
      expect(a.clips[i].end_time).toBeLessThan(a.clips[i + 1].start_time)
      expect(a.clips[i].transcript).toMatch(/answer|speed is|meet after/i)
    }
  })

  it('removes the introduction and the closing remarks', () => {
    const a = run()
    expect(a.intro).toEqual({ start: 0, end: 10 })
    expect(a.outro?.start).toBe(119)
    expect(a.clips[4].end_time).toBeLessThan(119)
    expect(a.clips[0].transcript.startsWith('Question number 1.')).toBe(true)
  })

  it('reports metadata with honest confidence', () => {
    const c = run().clips[0]
    expect(c).toMatchObject({ question_number: 1, status: 'pending' })
    expect(c.question_title).toBe('A train covers 300 kilometers in five hours.')
    expect(c.duration).toBeCloseTo(c.end_time - c.start_time, 1)
    expect(c.confidence).toBeGreaterThan(0.8)
    expect(c.confidence).toBeLessThanOrEqual(MAX_CONFIDENCE)
    expect(c.detection_reason).toMatch(/question number 1/i)
    expect(c.detection_reason).toMatch(/answer is announced/)
  })

  it('keeps the intro in the first clip and the ending in the last when asked', () => {
    const a = run({ removeIntro: false, removeOutro: false })
    expect(a.clips[0].start_time).toBe(0)
    expect(a.clips[4].end_time).toBeCloseTo(126.67, 1)
  })

  it('removes long pauses inside clips', () => {
    // Question 1 has 0.4–0.6 s gaps between sentences; a 0.5 s threshold cuts the 0.6 s ones.
    const a = run({ removeLongPauses: true, pauseThresholdSec: 0.5 })
    const c = a.clips[0]
    expect(c.ranges.length).toBeGreaterThan(1)
    expect(c.duration).toBeLessThan(c.end_time - c.start_time)
    expect(c.detection_reason).toMatch(/pause/)
  })

  it('flags clips over the length limit but keeps the full solution', () => {
    const c = run({ maxClipSec: 15 }).clips[0]
    expect(c.end_time - c.start_time).toBeGreaterThan(15)
    expect(c.warnings.join(' ')).toMatch(/15 s limit/)
  })

  it('cuts to the limit when the full solution is not required', () => {
    const c = run({ maxClipSec: 15, includeFullSolution: false }).clips[0]
    expect(c.duration).toBeLessThanOrEqual(15.01)
    expect(c.warnings.join(' ')).toMatch(/Cut to your 15 s limit/)
  })

  it('only selected questions / one clip for all', () => {
    expect(run({ onlyQuestions: [2, 4] }).clips.map((c) => c.question_number)).toEqual([2, 4])
    const one = run({ splitEachQuestion: false }).clips
    expect(one).toHaveLength(1)
    expect(one[0].start_time).toBeLessThan(10.1)
    expect(one[0].end_time).toBeGreaterThan(116)
  })
})

describe('markers in Hinglish and Hindi', () => {
  const t = transcript(
    [
      [0, 4, 'चलिए शुरू करते हैं आज का टॉपिक'],
      [10, 13, 'पहला सवाल देखिए एक ट्रेन'],
      [14, 30, 'तो इसका सही उत्तर होगा ऑप्शन सी'],
      [35, 38, 'अब अगला प्रश्न पढ़ते हैं'],
      [39, 60, 'answer hoga option b'],
      [65, 68, 'question number तीन है'],
      [69, 90, 'तो उत्तर है 45'],
      [100, 104, 'आज के लिए इतना ही, मिलते हैं']
    ],
    110
  )

  it('finds ordinal, "next" and numbered cues in Devanagari', () => {
    const m = findQuestionMarkers(indexWords(t))
    expect(m.map((x) => [x.kind, x.number, Math.round(x.time)])).toEqual([
      ['ordinal', 1, 10],
      ['next', null, 35],
      ['numbered', 3, 65]
    ])
  })

  it('numbers questions, sees answers and the Hindi goodbye', () => {
    const a = detectWithRules(t, DEFAULT_SETTINGS)
    expect(a.clips.map((c) => c.question_number)).toEqual([1, 2, 3])
    expect(a.clips.every((c) => /answer is announced/.test(c.detection_reason))).toBe(true)
    expect(a.outro?.start).toBe(100)
  })

  it('does not treat a general mention of "question" as a new question', () => {
    const m = findQuestionMarkers(indexWords(transcript([[0, 5, 'this question is very important for the exam']], 5)))
    expect(m).toEqual([])
  })
})

describe('ending detection', () => {
  it('ignores a goodbye that is followed by a lot more talk', () => {
    const t = transcript(
      [
        [0, 3, 'question number 1 a train'],
        [4, 20, 'so the answer is 60'],
        [70, 72, 'bye for now'],
        [73, 160, 'actually one more thing about the batch timings and fees and the books you need and the plan for next week']
      ],
      165
    )
    expect(detectWithRules(t, DEFAULT_SETTINGS).outro).toBeNull()
  })
})

describe('no cues at all', () => {
  it('falls back to pauses with low confidence and tells the user', () => {
    const t = transcript(
      [
        [0, 25, 'some talk about the exam pattern and the batch timings for everyone here today'],
        [30, 55, 'more talk about fees and classes and what will happen in the coming weeks'],
        [60, 85, 'and finally a few words about books and practice material for all students']
      ],
      90
    )
    const a = detectWithRules(t, DEFAULT_SETTINGS)
    expect(a.notes.join(' ')).toMatch(/No spoken question cues/)
    expect(a.clips.length).toBeGreaterThan(0)
    expect(a.clips.every((c) => c.confidence <= 0.3)).toBe(true)
  })
})
