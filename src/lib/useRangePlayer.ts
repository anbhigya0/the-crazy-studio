import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { Range } from '../analysis/types'

/**
 * Plays a list of ranges of a <video> in order (skipping what lies between them) and stops at the end,
 * which is exactly how a clip will look when exported. Checks every animation frame for precise stops.
 */
export function useRangePlayer(videoRef: RefObject<HTMLVideoElement | null>) {
  const [playingId, setPlayingId] = useState<string | null>(null)
  const state = useRef<{ ranges: Range[]; i: number; raf: number } | null>(null)

  const stop = useCallback(() => {
    if (state.current) cancelAnimationFrame(state.current.raf)
    state.current = null
    setPlayingId(null)
  }, [])

  const play = useCallback(
    (ranges: Range[], id: string) => {
      const v = videoRef.current
      if (!v || !ranges.length) return
      stop()
      const s = { ranges, i: 0, raf: 0 }
      state.current = s
      setPlayingId(id)
      v.currentTime = ranges[0].start
      v.play().catch(() => {})
      const tick = () => {
        if (state.current !== s) return
        const r = s.ranges[s.i]
        if (v.paused && v.currentTime < r.end - 0.05) {
          // The user paused with the controls: stop following.
          stop()
          return
        }
        if (v.currentTime >= r.end) {
          if (s.i + 1 < s.ranges.length) {
            s.i++
            v.currentTime = s.ranges[s.i].start
          } else {
            v.pause()
            stop()
            return
          }
        }
        s.raf = requestAnimationFrame(tick)
      }
      s.raf = requestAnimationFrame(tick)
    },
    [videoRef, stop]
  )

  useEffect(() => stop, [stop])
  return { play, stop, playingId }
}
