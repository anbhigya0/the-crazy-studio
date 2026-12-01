/**
 * Splits long audio into windows of at most 30 s (Whisper's input size), cutting at the quietest
 * moment so words are not chopped, and marks windows that are silent so they can be skipped.
 */

export interface AudioWindow {
  start: number // sample index, inclusive
  end: number // sample index, exclusive
  silent: boolean
}

export interface WindowOptions {
  sampleRate: number
  maxSec?: number
  minSec?: number
  /** RMS frame size for finding quiet cut points. */
  frameSec?: number
  /** Window RMS below this counts as silence (≈ -46 dBFS). */
  silenceRms?: number
}

/** RMS per frame. */
export function frameRms(samples: Float32Array, frameLen: number): Float32Array {
  const n = Math.ceil(samples.length / frameLen)
  const out = new Float32Array(n)
  for (let f = 0; f < n; f++) {
    const a = f * frameLen
    const b = Math.min(samples.length, a + frameLen)
    let sum = 0
    for (let i = a; i < b; i++) sum += samples[i] * samples[i]
    out[f] = Math.sqrt(sum / Math.max(1, b - a))
  }
  return out
}

export function planWindows(samples: Float32Array, opts: WindowOptions): AudioWindow[] {
  const { sampleRate, maxSec = 29.5, minSec = 18, frameSec = 0.1, silenceRms = 0.005 } = opts
  const frameLen = Math.max(1, Math.round(frameSec * sampleRate))
  const rms = frameRms(samples, frameLen)
  const maxLen = Math.floor(maxSec * sampleRate)
  const minLen = Math.floor(minSec * sampleRate)

  const windows: AudioWindow[] = []
  let start = 0
  while (start < samples.length) {
    let end: number
    if (samples.length - start <= maxLen) {
      end = samples.length
    } else {
      // Quietest frame between minLen and maxLen after `start`.
      const f0 = Math.ceil((start + minLen) / frameLen)
      const f1 = Math.floor((start + maxLen) / frameLen) - 1
      let best = f1
      for (let f = f0; f <= f1; f++) if (rms[f] < rms[best]) best = f
      end = Math.min(samples.length, (best + 1) * frameLen)
      if (end <= start) end = Math.min(samples.length, start + maxLen)
    }
    // Silent if every frame in the window is quiet.
    const fa = Math.floor(start / frameLen)
    const fb = Math.ceil(end / frameLen)
    let loud = false
    for (let f = fa; f < fb && !loud; f++) if (rms[f] >= silenceRms) loud = true
    windows.push({ start, end, silent: !loud })
    start = end
  }
  return windows
}
