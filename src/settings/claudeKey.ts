/**
 * The user's own Anthropic API key, kept only in this browser. Separate from the SDK code so the page
 * does not load the SDK until someone actually asks Claude.
 */

export const CLAUDE_MODEL = 'claude-opus-5-5'

const KEY_NAME = 'crazy-studio.anthropicKey'

function storage(kind: 'session' | 'local'): Storage | null {
  try {
    return kind === 'local' ? localStorage : sessionStorage
  } catch {
    return null
  }
}

/** For this tab session, or on this device if the user chose "remember". */
export function loadApiKey(): { key: string; remembered: boolean } | null {
  const local = storage('local')?.getItem(KEY_NAME)
  if (local) return { key: local, remembered: true }
  const session = storage('session')?.getItem(KEY_NAME)
  return session ? { key: session, remembered: false } : null
}

export function saveApiKey(key: string, remember: boolean): void {
  forgetApiKey()
  storage(remember ? 'local' : 'session')?.setItem(KEY_NAME, key.trim())
}

export function forgetApiKey(): void {
  storage('local')?.removeItem(KEY_NAME)
  storage('session')?.removeItem(KEY_NAME)
}
