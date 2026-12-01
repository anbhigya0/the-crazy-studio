/** Microphone recording that works in Chrome/Edge/Firefox (WebM/Opus) and Safari (MP4/AAC). */

const PREFERRED = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']

export function pickRecordingType(isSupported: (t: string) => boolean = (t) => MediaRecorder.isTypeSupported(t)): string | null {
  for (const t of PREFERRED) {
    try {
      if (isSupported(t)) return t
    } catch {
      // isTypeSupported can throw on very old browsers
    }
  }
  return null
}

export function extensionFor(mime: string): string {
  if (mime.includes('mp4')) return 'm4a'
  if (mime.includes('ogg')) return 'ogg'
  return 'webm'
}

export interface Recording {
  stop(): Promise<Blob>
  cancel(): void
  readonly mimeType: string
}

export class MicError extends Error {}

export async function startRecording(maxSec = 300, onAutoStop?: () => void): Promise<Recording> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    throw new MicError('This browser cannot record audio. Upload a recording instead.')
  }
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
  } catch (e) {
    const name = (e as DOMException).name
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new MicError('Microphone permission was denied. Allow it in the browser’s site settings, or upload a recording.')
    if (name === 'NotFoundError') throw new MicError('No microphone was found.')
    throw new MicError(`Could not start the microphone (${name}).`)
  }
  const type = pickRecordingType()
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  rec.start(1000)
  const release = () => stream.getTracks().forEach((t) => t.stop())
  const timer = setTimeout(() => onAutoStop?.(), maxSec * 1000)

  return {
    mimeType: rec.mimeType || type || 'audio/webm',
    stop: () =>
      new Promise<Blob>((resolve) => {
        clearTimeout(timer)
        rec.onstop = () => {
          release()
          resolve(new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' }))
        }
        if (rec.state !== 'inactive') rec.stop()
        else rec.onstop(new Event('stop'))
      }),
    cancel: () => {
      clearTimeout(timer)
      if (rec.state !== 'inactive') rec.stop()
      release()
    }
  }
}
