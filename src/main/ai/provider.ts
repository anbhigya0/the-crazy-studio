/**
 * Optional AI integration. Every feature that can use AI must also work
 * through the 'none' provider, so the app is fully usable without an API key.
 */
export interface AiProvider {
  readonly id: 'none' | 'anthropic'
  readonly available: boolean
  /** Turn a question into a short reel script. Returns null when AI is not available. */
  writeScript(question: string): Promise<string | null>
}

/** Default provider: no network calls, no key. Callers fall back to templates or manual input. */
export const noAiProvider: AiProvider = {
  id: 'none',
  available: false,
  async writeScript() {
    return null
  }
}
