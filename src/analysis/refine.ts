import type { ClipSettings } from '../settings/clipSettings'
import type { WordIndex } from './detectRules'
import type { ClipCandidate, Range } from './types'

/** A question found by a detector, in words (before timing rules are applied). */
export interface RawQuestion {
  number: number
  firstWord: number
  lastWord: number
  title: string
  confidence: number
  reasons: string[]
}

export const PAD_BEFORE = 0.4
export const PAD_AFTER = 0.8
/** How much of a removed pause is kept on each side so cuts do not feel abrupt. */
export const PAUSE_KEEP = 0.25

const round = (n: number) => Math.round(n * 100) / 100

/**
 * Turn detected questions into clips: add padding without reaching into neighbouring speech, never cut
 * inside a word, optionally remove long pauses, apply the clip-length preference and question filter.
 */
export function refineClips(
  raw: RawQuestion[],
  ix: WordIndex,
  duration: number,
  s: ClipSettings,
  keep: { intro: Range | null; outro: Range | null } = { intro: null, outro: null }
): ClipCandidate[] {
  const W = ix.words
  let questions = [...raw].sort((a, b) => W[a.firstWord].start - W[b.firstWord].start)
  if (!questions.length) return []

  if (!s.splitEachQuestion) {
    const first = questions[0]
    const last = questions[questions.length - 1]
    questions = [
      {
        number: 1,
        firstWord: first.firstWord,
        lastWord: last.lastWord,
        title: `All ${questions.length} questions`,
        confidence: Math.min(...questions.map((q) => q.confidence)),
        reasons: ['one clip for all questions, as requested']
      }
    ]
  }
  const allQuestions = questions
  if (s.onlyQuestions?.length) questions = questions.filter((q) => s.onlyQuestions!.includes(q.number))

  return questions.map((q) => {
    const idx = allQuestions.indexOf(q)
    const prevEnd = q.firstWord > 0 ? W[q.firstWord - 1].end : 0
    const nextStart = q.lastWord + 1 < W.length ? W[q.lastWord + 1].start : duration

    // Padding may use at most half of the silence on each side, so neighbouring clips never share
    // audio even when one question follows another closely (ERROR_LOG W-015).
    const gapBefore = Math.max(0, W[q.firstWord].start - prevEnd)
    const gapAfter = Math.max(0, nextStart - W[q.lastWord].end)
    let start = Math.max(0, W[q.firstWord].start - Math.min(PAD_BEFORE, q.firstWord > 0 ? gapBefore / 2 : PAD_BEFORE))
    let end = Math.min(duration, W[q.lastWord].end + Math.min(PAD_AFTER, q.lastWord + 1 < W.length ? gapAfter / 2 : PAD_AFTER))
    if (start > W[q.firstWord].start) start = W[q.firstWord].start
    if (end < W[q.lastWord].end) end = W[q.lastWord].end

    const reasons = [...q.reasons]
    if (idx === 0 && keep.intro) {
      start = 0
      reasons.push('includes the introduction (you asked to keep it)')
    }
    if (idx === allQuestions.length - 1 && keep.outro) {
      end = duration
      reasons.push('includes the closing remarks (you asked to keep them)')
    }

    // Long pauses inside the clip.
    let ranges: Range[] = [{ start, end }]
    let removedPauses = 0
    if (s.removeLongPauses) {
      ranges = []
      let cur = start
      for (let i = q.firstWord; i < q.lastWord; i++) {
        const gapStart = W[i].end
        const gapEnd = W[i + 1].start
        if (gapEnd - gapStart > s.pauseThresholdSec) {
          ranges.push({ start: cur, end: gapStart + PAUSE_KEEP })
          cur = gapEnd - PAUSE_KEEP
          removedPauses++
        }
      }
      ranges.push({ start: cur, end })
    }

    const warnings: string[] = []
    let total = ranges.reduce((n, r) => n + (r.end - r.start), 0)

    if (s.maxClipSec && total > s.maxClipSec) {
      if (s.includeFullSolution) {
        warnings.push(`Longer than your ${s.maxClipSec} s limit (${Math.round(total)} s). Kept complete so the solution is not cut; shorten it in review if needed.`)
      } else {
        // Trim at the last word that still fits.
        let budget = s.maxClipSec
        const trimmed: Range[] = []
        for (const r of ranges) {
          if (budget <= 0) break
          const len = r.end - r.start
          if (len <= budget) {
            trimmed.push(r)
            budget -= len
          } else {
            const limit = r.start + budget
            const lastFit = W.filter((w) => w.start >= r.start && w.end <= limit).pop()
            trimmed.push({ start: r.start, end: lastFit ? Math.min(lastFit.end + 0.3, limit) : limit })
            budget = 0
          }
        }
        ranges = trimmed
        total = ranges.reduce((n, r) => n + (r.end - r.start), 0)
        warnings.push(`Cut to your ${s.maxClipSec} s limit; the end of the explanation may be missing.`)
      }
    }
    if (total < 8) warnings.push('Very short clip: check that the whole question is included.')
    if (removedPauses) reasons.push(`${removedPauses} long pause${removedPauses > 1 ? 's' : ''} removed`)

    ranges = ranges.map((r) => ({ start: round(r.start), end: round(r.end) }))
    const text = W.slice(q.firstWord, q.lastWord + 1)
      .map((w) => w.text)
      .join(' ')
    return {
      id: `q${q.number}-${Math.round(ranges[0].start * 10)}`,
      question_number: q.number,
      question_title: q.title,
      start_time: ranges[0].start,
      end_time: ranges[ranges.length - 1].end,
      duration: round(total),
      ranges,
      transcript: text,
      confidence: Math.round(q.confidence * 100) / 100,
      detection_reason: reasons.join('; '),
      warnings,
      status: 'pending' as const
    }
  })
}
