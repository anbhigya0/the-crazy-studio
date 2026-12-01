import { useEffect, useState } from 'react'
import { detectCapabilities } from './detect'
import type { Capabilities } from './tier'

let cached: Promise<Capabilities> | null = null

/** Detect once per page load; every screen shares the result. */
export function getCapabilities(): Promise<Capabilities> {
  cached ??= detectCapabilities()
  return cached
}

export function useCapabilities(): Capabilities | null {
  const [caps, setCaps] = useState<Capabilities | null>(null)
  useEffect(() => {
    let live = true
    getCapabilities().then((c) => live && setCaps(c))
    return () => {
      live = false
    }
  }, [])
  return caps
}
