import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod/v4'
import { ClipSettingsSchema, type InterpretedSettings } from './clipSettings'

/**
 * Optional: let Claude turn the voice-note transcript into settings. Only the transcript text is sent
 * (never audio or video), directly from this browser to Anthropic with the user's own API key.
 */

import { CLAUDE_MODEL } from './claudeKey'
export { CLAUDE_MODEL }

const ResultSchema = z.object({
  settings: ClipSettingsSchema,
  reasons: z
    .array(
      z.object({
        field: z.string().describe('Name of the settings field this explains'),
        evidence: z.string().describe('The exact words from the voice note that set it')
      })
    )
    .describe('One entry for each setting that the voice note changed from its default')
})

const SYSTEM = `You convert a teacher's spoken instructions for cutting a lecture video into short vertical clips into a settings object.
The transcript comes from speech recognition of Hindi, English or Hinglish speech, so it may mix Devanagari and Latin script and contain recognition mistakes; read it for intent.
Defaults, used for anything the teacher does not mention: one clip per question, complete solutions, intro and outro removed, long pauses kept, teacher kept visible, no subtitles, no maximum length, 9:16, standard quality, all questions, pause threshold 2 seconds.
Set maxClipSec only when the teacher states a maximum clip length; a number that describes pauses is pauseThresholdSec instead.
Put any instruction the settings cannot express (for example music, colours, logos) into otherInstructions, in the teacher's own words.`

export class ClaudeInterpretError extends Error {}

export async function interpretWithClaude(
  instruction: string,
  apiKey: string,
  signal?: AbortSignal,
  /** Tests only: replaces the network. */
  fetchImpl?: typeof fetch
): Promise<InterpretedSettings> {
  // The key belongs to the person using the site and is sent only to Anthropic, so a browser client is intended here.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: fetchImpl ? 0 : 2, ...(fetchImpl ? { fetch: fetchImpl } : {}) })
  let response
  try {
    // create() rather than parse(): parse() throws on a refusal before stop_reason can be read (ERROR_LOG W-010).
    response = await client.beta.messages.create(
      {
        model: CLAUDE_MODEL,
        max_tokens: 4000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low', format: zodOutputFormat(ResultSchema) },
        system: SYSTEM,
        messages: [{ role: 'user', content: `Teacher's voice note (transcript):\n\n${instruction}` }]
      },
      { signal }
    )
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new ClaudeInterpretError('The Anthropic API key was rejected. Check the key and try again.')
    if (err instanceof Anthropic.PermissionDeniedError) throw new ClaudeInterpretError('This API key is not allowed to use the model.')
    if (err instanceof Anthropic.RateLimitError) throw new ClaudeInterpretError('Anthropic rate limit reached. Wait a minute and try again.')
    if (err instanceof Anthropic.APIConnectionError) throw new ClaudeInterpretError('Could not reach Anthropic. Check the internet connection.')
    if (err instanceof Anthropic.APIError) throw new ClaudeInterpretError(`Anthropic returned an error (${err.status}): ${err.message}`)
    throw err
  }

  if (response.stop_reason === 'refusal') throw new ClaudeInterpretError('Claude declined to interpret this voice note.')
  if (response.stop_reason === 'max_tokens') throw new ClaudeInterpretError('Claude’s answer was cut off. Try a shorter voice note.')
  const text = response.content
    .filter((b) => b.type === 'text')
    .map((b) => (b as { text: string }).text)
    .join('')
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new ClaudeInterpretError('Claude’s answer could not be read as settings.')
  }
  const result = ResultSchema.safeParse(json)
  if (!result.success) throw new ClaudeInterpretError('Claude’s answer did not match the settings format.')
  const parsed = result.data

  const fields = new Set(Object.keys(parsed.settings))
  return {
    settings: parsed.settings,
    reasons: parsed.reasons
      .filter((r) => fields.has(r.field))
      .map((r) => ({
        field: r.field as keyof typeof parsed.settings,
        value: parsed.settings[r.field as keyof typeof parsed.settings],
        evidence: r.evidence
      })),
    source: 'claude',
    instruction
  }
}
