import type { ClipSettings } from '../settings/clipSettings'
import type { Transcript, Word } from '../transcribe/transcript'
import { ANSWER_MARKER, numberFrom, OUTRO_MARKER, QUESTION_MARKERS, type MarkerKind } from './markers'
import { refineClips, type RawQuestion } from './refine'
import { MAX_CONFIDENCE, type Analysis, type Range } from './types'

/** Closing remarks longer than this are not treated as an ending to drop. */
export const MAX_OUTRO_SPEECH_SEC = 45

/** All words of the transcript in time order, with their character position in one joined string. */
export interface WordIndex {
  words: Word[]
  text: string
  /** charStart[i] = position of word i in `text`. */
  charStart: number[]
}

export function indexWords(t: Transcript): WordIndex {
  const words = t.segments.flatMap((s) => s.words).filter((w) => w.text.trim())
  const charStart: number[] = []
  let text = ''
  for (const w of words) {
    if (text) text += ' '
    charStart.push(text.length)
    text += w.text.trim()
  }
  return { words, text, charStart }
}

/** Index of the word that contains character position `pos`. */
export function wordAt(ix: WordIndex, pos: number): number {
  let lo = 0
  let hi = ix.charStart.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (ix.charStart[mid] <= pos) lo = mid
    else hi = mid - 1
  }
  return lo
}

export interface FoundMarker {
  wordIndex: number
  time: number
  kind: MarkerKind
  number: number | null
  confidence: number
  phrase: string
}

/** Question-start cues in the transcript, merged when several fall within `mergeSec` (e.g. "question 3… question 3 says…"). */
export function findQuestionMarkers(ix: WordIndex, mergeSec = 8): FoundMarker[] {
  const found: FoundMarker[] = []
  for (const p of QUESTION_MARKERS) {
    p.re.lastIndex = 0
    for (const m of ix.text.matchAll(p.re)) {
      const wi = wordAt(ix, m.index ?? 0)
      found.push({
        wordIndex: wi,
        time: ix.words[wi].start,
        kind: p.kind,
        number: p.kind === 'next' ? null : numberFrom(m[1]),
        confidence: p.confidence,
        phrase: m[0].trim()
      })
    }
  }
  found.sort((a, b) => a.time - b.time || b.confidence - a.confidence)

  const merged: FoundMarker[] = []
  for (const f of found) {
    const prev = merged[merged.length - 1]
    if (prev && f.time - prev.time < mergeSec && (f.number === null || prev.number === null || f.number === prev.number)) {
      // Same announcement: keep the earlier time, the stronger kind and any number.
      if (f.confidence > prev.confidence) {
        prev.kind = f.kind
        prev.confidence = f.confidence
        prev.phrase = f.phrase
      }
      prev.number ??= f.number
      continue
    }
    merged.push({ ...f })
  }
  return merged
}

function sentence(ix: WordIndex, from: number, maxWords = 12): string {
  const out: string[] = []
  for (let i = from; i < ix.words.length && out.length < maxWords; i++) {
    out.push(ix.words[i].text)
    if (/[.?!।]$/.test(ix.words[i].text) && out.length >= 3) break
  }
  return out.join(' ')
}

/** Offline question detection from spoken cues. */
export function detectWithRules(transcript: Transcript, settings: ClipSettings): Analysis {
  const ix = indexWords(transcript)
  const duration = transcript.durationSec
  const notes: string[] = []
  const markers = findQuestionMarkers(ix)

  // Ending: the first goodbye/subscribe cue after the last question start (and in the last 40% of the video).
  let outro: Range | null = null
  const lastMarkerTime = markers.length ? markers[markers.length - 1].time : 0
  const outroWindowStart = Math.max(lastMarkerTime, duration * 0.6)
  // Match on the whole text and map back to the exact word, so the cue's own word starts the ending (ERROR_LOG W-012).
  // A goodbye only counts as the ending if little speech follows it (ERROR_LOG W-013: a "bye" at 5:00 of 7:55).
  const outroRe = new RegExp(OUTRO_MARKER.source, 'giu')
  const lastSpeech = ix.words.length ? ix.words[ix.words.length - 1].end : 0
  for (const m of ix.text.matchAll(outroRe)) {
    const wi = wordAt(ix, m.index ?? 0)
    const t = ix.words[wi].start
    if (t >= outroWindowStart && lastSpeech - t <= MAX_OUTRO_SPEECH_SEC) {
      outro = { start: t, end: duration }
      break
    }
  }

  const raw: RawQuestion[] = []
  if (markers.length === 0) {
    notes.push('No spoken question cues (like “question 1”, “agla sawal”, “प्रश्न 2”) were found. The video was split at long pauses instead; please check every clip.')
    raw.push(...splitAtPauses(ix, outro?.start ?? duration))
  } else {
    let expected = 1
    for (let k = 0; k < markers.length; k++) {
      const m = markers[k]
      const firstWord = m.wordIndex
      const endLimit = k + 1 < markers.length ? markers[k + 1].time : (outro?.start ?? duration)
      let lastWord = firstWord
      while (lastWord + 1 < ix.words.length && ix.words[lastWord + 1].start < endLimit) lastWord++

      const span = ix.words.slice(firstWord, lastWord + 1)
      const spanText = span.map((w) => w.text).join(' ')
      const reasons = [`starts at the spoken cue “${m.phrase}”`]
      let confidence = m.confidence

      const number = m.number ?? expected
      if (m.number !== null && m.number !== expected) {
        reasons.push(`numbered ${m.number} (expected ${expected})`)
        confidence -= 0.1
      }
      expected = number + 1

      if (ANSWER_MARKER.test(spanText)) reasons.push('an answer is announced inside')
      else {
        reasons.push('no answer announcement found inside')
        confidence -= 0.15
      }
      const len = (span[span.length - 1]?.end ?? m.time) - m.time
      if (len < 10) {
        reasons.push('very short')
        confidence -= 0.2
      }
      const isLast = k === markers.length - 1
      reasons.push(isLast ? (outro ? 'ends before the closing remarks' : 'ends at the end of the video') : 'ends where the next question starts')

      // Title: what the question says, i.e. the words after the cue ("Question number 1. A train covers…").
      const cueWords = m.phrase.split(/\s+/).length
      let titleStart = Math.min(lastWord, firstWord + cueWords)
      while (titleStart <= lastWord && /^[.,:;!?।\-–]+$/.test(ix.words[titleStart].text)) titleStart++
      const title = titleStart <= lastWord && titleStart > firstWord ? sentence(ix, titleStart) : sentence(ix, firstWord)

      raw.push({
        number,
        firstWord,
        lastWord,
        title,
        confidence: Math.max(0.05, Math.min(MAX_CONFIDENCE, confidence)),
        reasons
      })
    }
  }

  const intro: Range | null = raw.length && ix.words[raw[0].firstWord].start > 1 ? { start: 0, end: ix.words[raw[0].firstWord].start } : null
  if (intro && intro.end > 60) notes.push(`The introduction is ${Math.round(intro.end)} s long; check that the first question really starts there.`)

  const clips = refineClips(raw, ix, duration, settings, {
    intro: settings.removeIntro ? null : intro,
    outro: settings.removeOutro ? null : outro
  })
  return { version: 1, engine: 'rules', createdAt: new Date().toISOString(), settings, intro, outro, clips, notes }
}

/** Fallback without cues: cut at pauses of 2.5 s or more, keeping chunks of at least 20 s. */
function splitAtPauses(ix: WordIndex, endTime: number): RawQuestion[] {
  const out: RawQuestion[] = []
  let first = 0
  for (let i = 1; i <= ix.words.length; i++) {
    const atEnd = i === ix.words.length || ix.words[i].start >= endTime
    const gap = atEnd ? Infinity : ix.words[i].start - ix.words[i - 1].end
    if (gap >= 2.5 && ix.words[i - 1].end - ix.words[first].start >= 20) {
      out.push({
        number: out.length + 1,
        firstWord: first,
        lastWord: i - 1,
        title: sentence(ix, first),
        confidence: 0.3,
        reasons: ['no question cue found; split at a long pause']
      })
      first = i
    }
    if (atEnd) break
  }
  return out
}
