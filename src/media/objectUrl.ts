/**
 * One blob URL per File, released explicitly. Revoking inside a React effect cleanup broke playback
 * (dev mode runs effects twice; the player was still loading the revoked URL — ERROR_LOG W-005).
 */
const urls = new WeakMap<Blob, string>()

export function objectUrlFor(file: Blob): string {
  let u = urls.get(file)
  if (!u) {
    u = URL.createObjectURL(file)
    urls.set(file, u)
  }
  return u
}

/** Call after the player has let go of the URL. */
export function releaseObjectUrl(file: Blob): void {
  const u = urls.get(file)
  if (u) {
    URL.revokeObjectURL(u)
    urls.delete(file)
  }
}
