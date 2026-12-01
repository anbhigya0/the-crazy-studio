/// <reference lib="webworker" />
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'
import { extractSpeechAudio, SPEECH_SAMPLE_RATE } from '../media/extractAudio'
import { dtypeFor, MODELS, type Device, type ModelId } from './models'
import type { FromWorker, ToWorker } from './protocol'
import { planWindows } from './windows'
import { buildSegments, dropRepeats, type Transcript, type WindowResult } from './transcript'

// Models come from the Hugging Face hub and are cached by the browser after the first download.
env.allowLocalModels = false
env.useBrowserCache = true

const post = (m: FromWorker) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m)

let loaded: { key: string; asr: AutomaticSpeechRecognitionPipeline } | null = null
let abort: AbortController | null = null

class Cancelled extends Error {
  constructor() {
    super('Cancelled')
    this.name = 'AbortError'
  }
}

async function loadModel(model: ModelId, device: Device, shaderF16: boolean): Promise<AutomaticSpeechRecognitionPipeline> {
  const preset = MODELS[model]
  const dtype = dtypeFor(preset, device, shaderF16)
  const key = `${preset.repo}|${device}|${JSON.stringify(dtype)}`
  if (loaded?.key === key) return loaded.asr
  if (loaded) {
    await loaded.asr.dispose?.()
    loaded = null
  }

  // Sum progress over all files of the model.
  const files = new Map<string, { loaded: number; total: number }>()
  post({ type: 'progress', stage: 'model', fraction: 0, message: `Loading ${preset.label}…` })
  const asr = (await pipeline('automatic-speech-recognition', preset.repo, {
    device,
    dtype: dtype as never,
    progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status === 'progress' && p.file && p.total) {
        files.set(p.file, { loaded: p.loaded ?? 0, total: p.total })
        let l = 0
        let t = 0
        for (const f of files.values()) {
          l += f.loaded
          t += f.total
        }
        // Cached files report progress too, so do not claim a download (ERROR_LOG W-008).
        post({ type: 'progress', stage: 'model', fraction: t ? l / t : null, message: `Loading speech model… ${Math.round(l / 1e6)} / ${Math.round(t / 1e6)} MB (downloaded only the first time)` })
      } else if (p.status === 'ready') {
        post({ type: 'progress', stage: 'model', fraction: 1, message: 'Preparing speech model…' })
      }
    }
  })) as AutomaticSpeechRecognitionPipeline
  loaded = { key, asr }
  return asr
}

async function run(msg: Extract<ToWorker, { type: 'run' }>) {
  abort = new AbortController()
  const signal = abort.signal
  const check = () => {
    if (signal.aborted) throw new Cancelled()
  }

  // 1. Model (download once, then from the browser cache).
  let device = msg.device
  let model = msg.model
  let asr: AutomaticSpeechRecognitionPipeline
  try {
    asr = await loadModel(model, device, msg.shaderF16)
  } catch (err) {
    if (device !== 'webgpu') throw err
    // Some GPUs/drivers fail to build the WebGPU session; fall back to the CPU with a smaller model.
    post({ type: 'note', message: `The graphics chip could not run the model (${(err as Error).message}). Falling back to the CPU with the balanced model.` })
    device = 'wasm'
    model = model === 'base' ? 'base' : 'small'
    asr = await loadModel(model, device, false)
  }
  check()

  // 2. Audio: 16 kHz mono.
  post({ type: 'progress', stage: 'audio', fraction: 0, message: 'Reading the audio…' })
  const samples = await extractSpeechAudio(msg.file, {
    signal,
    onProgress: (f) => post({ type: 'progress', stage: 'audio', fraction: f, message: `Reading the audio… ${Math.round(f * 100)}%` })
  })
  check()

  // 3. Transcribe window by window (cancellable between windows, with real progress).
  const windows = planWindows(samples, { sampleRate: SPEECH_SAMPLE_RATE })
  const results: WindowResult[] = []
  const t0 = performance.now()
  const totalSec = samples.length / SPEECH_SAMPLE_RATE
  let wordTimestamps = true
  for (let i = 0; i < windows.length; i++) {
    check()
    const w = windows[i]
    const offsetSec = w.start / SPEECH_SAMPLE_RATE
    const windowEndSec = w.end / SPEECH_SAMPLE_RATE
    const elapsed = (performance.now() - t0) / 1000
    const eta = i > 0 ? Math.round((elapsed / offsetSec) * (totalSec - offsetSec)) : null
    post({
      type: 'progress',
      stage: 'transcribe',
      fraction: offsetSec / totalSec,
      message: `Listening… ${fmt(offsetSec)} of ${fmt(totalSec)}${eta !== null ? ` · about ${fmt(eta)} left` : ''}`
    })
    if (w.silent) continue

    const audio = samples.subarray(w.start, w.end)
    const opts = {
      language: msg.language === 'auto' ? null : msg.language,
      task: 'transcribe',
      return_timestamps: wordTimestamps ? ('word' as const) : true
    }
    let out
    try {
      out = await asr(audio, opts as never)
    } catch (err) {
      if (!wordTimestamps) throw err
      // Model without alignment data: continue with phrase-level timestamps.
      wordTimestamps = false
      post({ type: 'note', message: 'Word-level timing is not available for this model; using phrase-level timing.' })
      out = await asr(audio, { ...opts, return_timestamps: true } as never)
    }
    const o = (Array.isArray(out) ? out[0] : out) as { chunks?: { text: string; timestamp: [number, number | null] }[]; text: string }
    results.push({ offsetSec, windowEndSec, chunks: o.chunks ?? [{ text: o.text, timestamp: [0, windowEndSec - offsetSec] }] })
  }

  const transcript: Transcript = {
    version: 1,
    model: MODELS[model].repo,
    device,
    language: msg.language,
    createdAt: new Date().toISOString(),
    durationSec: Math.round(totalSec * 100) / 100,
    processingSec: Math.round((performance.now() - t0) / 100) / 10,
    segments: dropRepeats(buildSegments(results))
  }
  post({ type: 'progress', stage: 'transcribe', fraction: 1, message: 'Done' })
  post({ type: 'done', transcript })
}

function fmt(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const msg = e.data
  if (msg.type === 'cancel') {
    abort?.abort()
    return
  }
  if (msg.type === 'run') {
    try {
      await run(msg)
    } catch (err) {
      const cancelled = (err as Error)?.name === 'AbortError'
      post({ type: 'error', message: cancelled ? 'Cancelled' : ((err as Error)?.message ?? String(err)), cancelled })
    } finally {
      abort = null
    }
  }
}
