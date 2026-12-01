import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod/v4'
import type { ClipSettings } from '../settings/clipSettings'
import { CLAUDE_MODEL } from '../settings/claudeKey'
import type { Transcript } from '../transcribe/transcript'
import { indexWords } from './detectRules'
import { refineClips, type RawQuestion } from './refine'
import { MAX_CONFIDENCE, type Analysis } from './types'

/**
 * Optional: Claude reads the numbered transcript lines and says where each question starts and ends.
 * Only text with timestamps is sent (no audio/video), from this browser with the user's own key.
 */

const ResultSchema = z.object({
  intro_end_line: z.number().int().nullable().describe('Last line of the introduction before the first question, or null if there is none'),
  outro_start_line: z.number().int().nullable().describe('First line of the closing remarks after the last solution, or null'),
  questions: z.array(
    z.object({
      number: z.number().int().describe('The question number as the teacher says it, or its position if unnumbered'),
      title: z.string().describe('Short title: what the question asks, max 12 words, in the language of the transcript'),
      first_line: z.number().int().describe('Line where the teacher starts reading or introducing this question'),
      last_line: z.number().int().describe('Last line of its complete solution / explanation'),
      confidence: z.number().min(0).max(1).describe('How sure you are about these boundaries'),
      reason: z.string().describe('Short reason, e.g. the spoken cue that starts it and how the solution ends')
    })
  )
})

const SYSTEM = `You split a recorded lesson into one clip per question.
The input is a speech-recognition transcript of a teacher (Hindi, English or Hinglish; Devanagari and Latin script may be mixed; recognition errors are common), as numbered lines with start-end times in seconds.
Find every individual question the teacher poses and solves. A question's clip starts where the teacher begins stating it (cues like "question 3", "agla sawal", "प्रश्न 2", reading the question) and ends at the end of its complete explanation or answer, before the next question begins.
Do not include greetings, announcements or general talk that is not part of a question. Do not invent questions. Lines must not overlap between questions. Give honest confidence; boundaries you are unsure about must get lower confidence.`

export class ClaudeDetectError extends Error {}

export async function detectWithClaude(
  transcript: Transcript,
  settings: ClipSettings,
  apiKey: string,
  signal?: AbortSignal,
  fetchImpl?: typeof fetch
): Promise<Analysis> {
  const segs = transcript.segments.filter((s) => s.words.some((w) => w.text.trim()))
  if (!segs.length) throw new ClaudeDetectError('The transcript is empty.')
  const lines = segs.map((s, i) => `[${i}] ${s.start.toFixed(1)}-${s.end.toFixed(1)} ${s.text}`).join('\n')

  // Word index range of every line, in the same flattening the rules engine uses.
  const ix = indexWords({ ...transcript, segments: segs })
  const lineFirstWord: number[] = []
  let n = 0
  for (const s of segs) {
    lineFirstWord.push(n)
    n += s.words.filter((w) => w.text.trim()).length
  }
  const lineLastWord = (i: number) => (i + 1 < segs.length ? lineFirstWord[i + 1] - 1 : n - 1)

  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: fetchImpl ? 0 : 2, ...(fetchImpl ? { fetch: fetchImpl } : {}) })
  let response
  try {
    response = await client.beta.messages.create(
      {
        model: CLAUDE_MODEL,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium', format: zodOutputFormat(ResultSchema) },
        system: SYSTEM,
        messages: [{ role: 'user', content: `Video length: ${transcript.durationSec.toFixed(0)} s.\n\nTranscript lines:\n${lines}` }]
      },
      { signal }
    )
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new ClaudeDetectError('The Anthropic API key was rejected.')
    if (err instanceof Anthropic.RateLimitError) throw new ClaudeDetectError('Anthropic rate limit reached. Wait a minute and try again.')
    if (err instanceof Anthropic.APIConnectionError) throw new ClaudeDetectError('Could not reach Anthropic. Check the internet connection.')
    if (err instanceof Anthropic.APIError) throw new ClaudeDetectError(`Anthropic returned an error (${err.status}): ${err.message}`)
    throw err
  }
  if (response.stop_reason === 'refusal') throw new ClaudeDetectError('Claude declined to analyse this transcript.')
  if (response.stop_reason === 'max_tokens') throw new ClaudeDetectError('Claude’s answer was cut off (too many questions?).')

  const text = response.content
    .filter((b) => b.type === 'text')
    .map((b) => (b as { text: string }).text)
    .join('')
  let parsed
  try {
    parsed = ResultSchema.parse(JSON.parse(text))
  } catch {
    throw new ClaudeDetectError('Claude’s answer could not be read.')
  }

  const notes: string[] = []
  const clampLine = (l: number) => Math.min(segs.length - 1, Math.max(0, l))
  const raw: RawQuestion[] = []
  let lastUsed = -1
  for (const q of [...parsed.questions].sort((a, b) => a.first_line - b.first_line)) {
    let first = clampLine(q.first_line)
    const last = clampLine(Math.max(q.last_line, q.first_line))
    if (first <= lastUsed) first = lastUsed + 1 // never overlap
    if (first > last) {
      notes.push(`Claude’s question ${q.number} overlapped another question and was skipped.`)
      continue
    }
    lastUsed = last
    raw.push({
      number: q.number,
      firstWord: lineFirstWord[first],
      lastWord: lineLastWord(last),
      title: q.title,
      confidence: Math.min(MAX_CONFIDENCE, q.confidence),
      reasons: [`Claude: ${q.reason}`]
    })
  }
  if (!raw.length) notes.push('Claude found no questions in this transcript.')

  const intro = parsed.intro_end_line !== null ? { start: 0, end: segs[clampLine(parsed.intro_end_line)].end } : null
  const outro = parsed.outro_start_line !== null ? { start: segs[clampLine(parsed.outro_start_line)].start, end: transcript.durationSec } : null
  const clips = refineClips(raw, ix, transcript.durationSec, settings, {
    intro: settings.removeIntro ? null : intro,
    outro: settings.removeOutro ? null : outro
  })
  return { version: 1, engine: 'claude', createdAt: new Date().toISOString(), settings, intro, outro, clips, notes }
}
