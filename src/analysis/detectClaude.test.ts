import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../settings/clipSettings'
import type { Transcript } from '../transcribe/transcript'
import { ClaudeDetectError, detectWithClaude } from './detectClaude'

const T: Transcript = {
  version: 1,
  model: 'test',
  device: 'wasm',
  language: 'hindi',
  createdAt: '2026-12-01T00:00:00Z',
  durationSec: 60,
  processingSec: 1,
  segments: [
    [0, 4, 'नमस्ते बच्चों'],
    [5, 9, 'पहला सवाल एक ट्रेन'],
    [10, 20, 'तो उत्तर है साठ'],
    [22, 26, 'दूसरा सवाल एक कार'],
    [27, 40, 'तो उत्तर है एक सौ बीस'],
    [50, 55, 'मिलते हैं']
  ].map(([s, e, text]) => {
    const ws = String(text).split(' ')
    const step = ((e as number) - (s as number)) / ws.length
    return { text: String(text), start: s as number, end: e as number, words: ws.map((w, i) => ({ text: w, start: (s as number) + i * step, end: (s as number) + (i + 1) * step - 0.05 })) }
  })
}

function fakeAnthropic(answer: unknown, stop_reason = 'end_turn') {
  const bodies: any[] = []
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    bodies.push(JSON.parse(await new Request(input, init).text()))
    const msg = { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }
    return new Response(JSON.stringify(msg), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  return { fn, bodies }
}

describe('detectWithClaude', () => {
  it('sends numbered lines and maps Claude’s line numbers to precise clip times', async () => {
    const { fn, bodies } = fakeAnthropic({
      intro_end_line: 0,
      outro_start_line: 5,
      questions: [
        { number: 1, title: 'ट्रेन की चाल', first_line: 1, last_line: 2, confidence: 0.99, reason: 'पहला सवाल cue' },
        { number: 2, title: 'कार की दूरी', first_line: 3, last_line: 4, confidence: 0.8, reason: 'दूसरा सवाल cue' }
      ]
    })
    const a = await detectWithClaude(T, DEFAULT_SETTINGS, 'sk-ant-test', undefined, fn)

    const userText = bodies[0].messages[0].content as string
    expect(userText).toContain('[1] 5.0-9.0 पहला सवाल एक ट्रेन')
    expect(bodies[0].output_config.effort).toBe('medium')

    expect(a.engine).toBe('claude')
    expect(a.clips.map((c) => [c.question_number, c.question_title])).toEqual([
      [1, 'ट्रेन की चाल'],
      [2, 'कार की दूरी']
    ])
    expect(a.clips[0].start_time).toBeGreaterThanOrEqual(4.05) // padding stops at the previous word
    expect(a.clips[0].start_time).toBeLessThanOrEqual(5)
    expect(a.clips[0].end_time).toBeGreaterThanOrEqual(19.9)
    expect(a.clips[1].end_time).toBeLessThan(50)
    expect(a.clips[0].confidence).toBe(0.95) // capped: never certain
    expect(a.intro).toEqual({ start: 0, end: 4 })
    expect(a.outro?.start).toBe(50)
  })

  it('never lets two questions overlap', async () => {
    const { fn } = fakeAnthropic({
      intro_end_line: null,
      outro_start_line: null,
      questions: [
        { number: 1, title: 'a', first_line: 1, last_line: 3, confidence: 0.9, reason: 'x' },
        { number: 2, title: 'b', first_line: 2, last_line: 4, confidence: 0.9, reason: 'y' }
      ]
    })
    const a = await detectWithClaude(T, DEFAULT_SETTINGS, 'k', undefined, fn)
    expect(a.clips[0].end_time).toBeLessThanOrEqual(a.clips[1].start_time)
  })

  it('reports a refusal clearly', async () => {
    const { fn } = fakeAnthropic({}, 'refusal')
    await expect(detectWithClaude(T, DEFAULT_SETTINGS, 'k', undefined, fn)).rejects.toThrow(ClaudeDetectError)
  })
})
