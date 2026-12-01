import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from './clipSettings'
import { interpretWithRules, parseMaxDuration, parseOnlyQuestions, splitClauses } from './ruleParser'

const s = (text: string) => interpretWithRules(text).settings

describe('English instructions', () => {
  it('reads the full example brief', () => {
    const r = interpretWithRules(
      'Extract every question separately. Include complete solutions. Remove unnecessary introductions. Remove long pauses. Keep the teacher visible. Do not add subtitles. Maximum 60 seconds per clip. Vertical 9:16, high quality.'
    )
    expect(r.settings).toMatchObject({
      splitEachQuestion: true,
      includeFullSolution: true,
      removeIntro: true,
      removeLongPauses: true,
      keepTeacherVisible: true,
      subtitles: false,
      maxClipSec: 60,
      aspectRatio: '9:16',
      quality: 'high'
    })
    expect(r.reasons.find((x) => x.field === 'subtitles')?.evidence).toMatch(/do not add subtitles/i)
    expect(r.source).toBe('rules')
  })

  it('turns subtitles on when asked', () => {
    expect(s('Please add subtitles').subtitles).toBe(true)
  })

  it('keeps the intro when told to', () => {
    expect(s('keep the introduction').removeIntro).toBe(false)
  })

  it('square and minutes', () => {
    expect(s('make it square, under 2 minutes')).toMatchObject({ aspectRatio: '1:1', maxClipSec: 120 })
  })
})

describe('Hinglish (Roman) instructions', () => {
  it('reads a typical teacher voice note', () => {
    const r = s('Har question alag alag banana, pura solution rakhna, intro hata do, lambe pause hatao, subtitle mat lagana, ek minute se zyada nahi')
    expect(r).toMatchObject({
      splitEachQuestion: true,
      includeFullSolution: true,
      removeIntro: true,
      removeLongPauses: true,
      subtitles: false,
      maxClipSec: 60
    })
  })

  it('"lagana" is not a "no" (contains "na")', () => {
    expect(s('subtitle lagana').subtitles).toBe(true)
    expect(s('subtitle mat lagana').subtitles).toBe(false)
    expect(s('subtitle na lagana').subtitles).toBe(false)
  })

  it('"time" does not count as "me" (teacher)', () => {
    expect(s('show the time frame').keepTeacherVisible).toBe(true) // stays default, no reason recorded
    expect(interpretWithRules('show the time frame').reasons.some((r) => r.field === 'keepTeacherVisible')).toBe(false)
  })

  it('teacher must be visible', () => {
    expect(s('mera face dikhna chahiye').keepTeacherVisible).toBe(true)
  })

  it('only some questions', () => {
    expect(s('sirf question 3 aur 5 chahiye').onlyQuestions).toEqual([3, 5])
  })

  it('pause threshold is not taken as clip length', () => {
    const r = s('2 second se lambe pause hata do')
    expect(r.removeLongPauses).toBe(true)
    expect(r.pauseThresholdSec).toBe(2)
    expect(r.maxClipSec).toBeNull()
  })
})

describe('Hindi (Devanagari, as Whisper writes it)', () => {
  it('reads Devanagari instructions', () => {
    const r = s('हर क्वेश्चन अलग बनाना। पूरा सॉल्यूशन रखना। इंट्रो हटा दो। पॉज़ हटाओ। सबटाइटल मत लगाना। डेढ़ मिनट से ज्यादा नहीं। वर्टिकल रील चाहिए।')
    expect(r).toMatchObject({
      splitEachQuestion: true,
      includeFullSolution: true,
      removeIntro: true,
      removeLongPauses: true,
      subtitles: false,
      maxClipSec: 90,
      aspectRatio: '9:16'
    })
  })

  it('mixed script, as Whisper often outputs Hinglish', () => {
    const r = s('हर question अलग करना और subtitle नहीं चाहिए, maximum 45 seconds')
    expect(r).toMatchObject({ splitEachQuestion: true, subtitles: false, maxClipSec: 45 })
  })

  it('teacher visible in Devanagari', () => {
    expect(s('टीचर दिखना चाहिए').keepTeacherVisible).toBe(true)
  })
})

describe('defaults and leftovers', () => {
  it('empty note keeps defaults', () => {
    const r = interpretWithRules('')
    expect(r.settings).toEqual(DEFAULT_SETTINGS)
    expect(r.reasons).toEqual([])
  })

  it('collects instructions it cannot act on', () => {
    const r = s('add background music to every clip')
    expect(r.otherInstructions).toEqual(['add background music to every clip'])
  })

  it('a "no" in one clause does not leak into the next', () => {
    const r = s('subtitle mat lagana, aur intro hata do')
    expect(r.subtitles).toBe(false)
    expect(r.removeIntro).toBe(true)
  })
})

describe('helpers', () => {
  it('splitClauses', () => {
    expect(splitClauses('a b. c d, e f aur g h')).toEqual(['a b', 'c d', 'e f', 'g h'])
  })
  it('parseMaxDuration', () => {
    expect(parseMaxDuration('maximum 90 sec')).toBe(90)
    expect(parseMaxDuration('dhai minute tak')).toBe(150)
    expect(parseMaxDuration('ek minute se kam')).toBe(60)
    expect(parseMaxDuration('the video is 10 minutes long')).toBeNull() // no limit word
    expect(parseMaxDuration('max 2 seconds')).toBeNull() // too short to be a clip limit
  })
  it('parseOnlyQuestions', () => {
    expect(parseOnlyQuestions('only questions 2, 4 and 7')).toEqual([2, 4, 7])
    expect(parseOnlyQuestions('सिर्फ प्रश्न 1 और 3')).toEqual([1, 3])
    expect(parseOnlyQuestions('every question')).toBeNull()
  })
})
