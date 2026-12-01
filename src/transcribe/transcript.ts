export interface Word {
  text: string
  start: number // seconds in the source video
  end: number
}

export interface Segment {
  text: string
  start: number
  end: number
  words: Word[]
}

/** Stored in the project. Times are seconds from the start of the source video. */
export interface Transcript {
  version: 1
  model: string
  device: 'webgpu' | 'wasm'
  language: string
  createdAt: string
  durationSec: number
  /** Wall-clock seconds the transcription took (excluding model download). */
  processingSec: number
  segments: Segment[]
}

/** Raw Whisper output for one window: chunks with times relative to the window. */
export interface WindowResult {
  offsetSec: number
  windowEndSec: number
  chunks: { text: string; timestamp: [number, number | null] }[]
}

const SENTENCE_END = /[.?!।॥]$/

/**
 * Turn per-window word chunks into one timeline of words, then group words into readable segments:
 * a new segment starts after sentence-ending punctuation or a pause of `gapSec`, or when a segment
 * gets longer than `maxSegSec`.
 */
export function buildSegments(results: WindowResult[], gapSec = 0.8, maxSegSec = 12): Segment[] {
  const words: Word[] = []
  for (const r of results) {
    for (const c of r.chunks) {
      const text = c.text.trim()
      if (!text) continue
      let start = r.offsetSec + (c.timestamp[0] ?? 0)
      let end = r.offsetSec + (c.timestamp[1] ?? c.timestamp[0] ?? 0)
      end = Math.min(end, r.windowEndSec)
      start = Math.min(start, end)
      // Keep time moving forward across window edges.
      const prev = words[words.length - 1]
      if (prev && start < prev.end) start = prev.end
      if (end < start) end = start
      words.push({ text, start: round(start), end: round(end) })
    }
  }

  const segments: Segment[] = []
  let cur: Word[] = []
  const flush = () => {
    if (!cur.length) return
    segments.push({ text: cur.map((w) => w.text).join(' '), start: cur[0].start, end: cur[cur.length - 1].end, words: cur })
    cur = []
  }
  for (const w of words) {
    const prev = cur[cur.length - 1]
    if (prev && (w.start - prev.end >= gapSec || w.end - cur[0].start > maxSegSec)) flush()
    cur.push(w)
    if (SENTENCE_END.test(w.text)) flush()
  }
  flush()
  return segments
}

/** Collapse Whisper's hallucination loops ("thank you. thank you. thank you…") into one occurrence. */
export function dropRepeats(segments: Segment[], maxRepeats = 2): Segment[] {
  const out: Segment[] = []
  let run = 0
  for (const s of segments) {
    const prev = out[out.length - 1]
    if (prev && normalise(prev.text) === normalise(s.text)) {
      run++
      if (run >= maxRepeats) continue
    } else run = 0
    out.push(s)
  }
  return out
}

function normalise(t: string): string {
  return t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function round(n: number): number {
  return Math.round(n * 100) / 100
}
