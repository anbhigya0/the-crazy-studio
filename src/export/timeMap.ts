import type { Range } from '../analysis/types'

/**
 * Maps source-video time to clip time for a clip made of several kept ranges (pauses removed):
 * time inside a kept range moves earlier by the length of the removed gaps before it; time in a
 * removed gap (or outside the clip) maps to null and is dropped.
 */
export function makeTimeMap(ranges: Range[]): (t: number) => number | null {
  const rs = [...ranges].sort((a, b) => a.start - b.start)
  const offsets: number[] = []
  let acc = 0
  for (const r of rs) {
    offsets.push(acc)
    acc += r.end - r.start
  }
  return (t: number) => {
    for (let i = 0; i < rs.length; i++) {
      if (t >= rs[i].start - 1e-6 && t < rs[i].end) return offsets[i] + (t - rs[i].start)
    }
    return null
  }
}

export function totalLength(ranges: Range[]): number {
  return ranges.reduce((n, r) => n + (r.end - r.start), 0)
}
