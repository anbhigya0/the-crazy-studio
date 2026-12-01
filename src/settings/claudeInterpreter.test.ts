import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from './clipSettings'
import { CLAUDE_MODEL, ClaudeInterpretError, interpretWithClaude } from './claudeInterpreter'

/** A fake Anthropic endpoint: records the request, answers with the given body/status. */
function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; headers: Record<string, string>; body: any }[] = []
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init)
    const headers: Record<string, string> = {}
    req.headers.forEach((v, k) => (headers[k] = v))
    calls.push({ url: req.url, headers, body: JSON.parse(await req.text()) })
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  return { fn, calls }
}

function message(text: string, stop_reason = 'end_turn') {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: CLAUDE_MODEL,
    content: [{ type: 'text', text }],
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 }
  }
}

const answer = {
  settings: { ...DEFAULT_SETTINGS, subtitles: true, maxClipSec: 45, otherInstructions: ['add background music'] },
  reasons: [
    { field: 'subtitles', evidence: 'subtitle lagana' },
    { field: 'maxClipSec', evidence: 'paintalis second' },
    { field: 'notAField', evidence: 'ignored' }
  ]
}

describe('interpretWithClaude', () => {
  it('sends only the transcript text to Anthropic and reads structured settings back', async () => {
    const { fn, calls } = fakeFetch(200, message(JSON.stringify(answer)))
    const r = await interpretWithClaude('subtitle lagana, paintalis second', 'sk-ant-test', undefined, fn)

    expect(calls).toHaveLength(1)
    const c = calls[0]
    expect(c.url).toContain('api.anthropic.com/v1/messages')
    // SDK 1.x sends the API key as a bearer token, plus the opt-in header for direct browser calls.
    expect(c.headers['authorization']).toBe('Bearer sk-ant-test')
    expect(c.headers['anthropic-dangerous-direct-browser-access']).toBe('true')
    expect(c.headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01')
    expect(c.body.model).toBe('claude-opus-5-5')
    expect(c.body.fallbacks).toBe('default')
    expect(c.body.output_config.effort).toBe('low')
    expect(c.body.output_config.format.type).toBe('json_schema')
    expect(c.body.messages[0].content).toContain('subtitle lagana, paintalis second')

    expect(r.source).toBe('claude')
    expect(r.settings).toMatchObject({ subtitles: true, maxClipSec: 45 })
    expect(r.settings.otherInstructions).toEqual(['add background music'])
    // Unknown fields from the model are dropped.
    expect(r.reasons.map((x) => x.field)).toEqual(['subtitles', 'maxClipSec'])
  })

  it('explains a rejected key', async () => {
    const { fn } = fakeFetch(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })
    await expect(interpretWithClaude('x', 'sk-ant-bad', undefined, fn)).rejects.toThrow(ClaudeInterpretError)
    await expect(interpretWithClaude('x', 'sk-ant-bad', undefined, fn)).rejects.toThrow(/key was rejected/)
  })

  it('handles a refusal', async () => {
    const { fn } = fakeFetch(200, message('', 'refusal'))
    await expect(interpretWithClaude('x', 'sk-ant-test', undefined, fn)).rejects.toThrow(/declined/)
  })
})
