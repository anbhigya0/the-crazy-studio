import { useEffect, useState } from 'react'
import { detectCapabilities } from './detect'
import { decideTier, formatReport, type Capabilities, type TierResult } from './tier'

const TIER_TEXT: Record<TierResult['tier'], { title: string; body: string }> = {
  fast: { title: 'Fast', body: 'This device can use its graphics chip for speech recognition and video export.' },
  normal: { title: 'Normal', body: 'Everything works, but some steps run on the CPU and take longer.' },
  fallback: { title: 'Slow (fallback)', body: 'This browser lacks modern video features. It works, but processing a full lecture takes a long time.' },
  unsupported: { title: 'Not supported', body: 'This browser cannot run the app.' }
}

/** Shows what this browser can do, and lets the user copy a report to share. */
export default function DeviceCheck() {
  const [caps, setCaps] = useState<Capabilities | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    detectCapabilities()
      .then(setCaps)
      .catch((e: Error) => setError(e.message))
  }, [])

  if (error) return <section className="card"><p className="error">Device check failed: {error}</p></section>
  if (!caps) return <section className="card"><p className="muted">Checking this browser…</p></section>

  const tier = decideTier(caps)
  const report = formatReport(caps, tier)
  const yn = (b: boolean) => <span className={b ? 'yes' : 'no'}>{b ? 'Yes' : 'No'}</span>

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report)
    } catch {
      // Older Safari / insecure contexts: select the text so the user can copy it.
      const ta = document.getElementById('report-text') as HTMLTextAreaElement | null
      ta?.select()
      document.execCommand?.('copy')
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <section className="card">
      <h1>Device check</h1>
      <p className="muted">
        {caps.browser} on {caps.os}
        {caps.mobile ? ' (mobile)' : ''}
      </p>

      <div className={`tier tier-${tier.tier}`}>
        <strong>{TIER_TEXT[tier.tier].title}</strong>
        <span>{TIER_TEXT[tier.tier].body}</span>
      </div>

      {tier.notes.length > 0 && (
        <ul className="notes">
          {tier.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      <div className="table-wrap">
        <table className="caps">
          <tbody>
            <tr><th>Speech recognition</th><td>{tier.transcription === 'whisper-webgpu' ? 'GPU (WebGPU)' : tier.transcription === 'whisper-wasm' ? 'CPU (WebAssembly)' : 'Not available'}</td></tr>
            <tr><th>Video export</th><td>{tier.videoExport === 'webcodecs-hardware' ? 'Hardware encoder' : tier.videoExport === 'webcodecs-software' ? 'Software encoder' : 'WebAssembly (slow)'}</td></tr>
            <tr><th>Audio export (AAC)</th><td>{tier.audioExport === 'webcodecs-aac' ? 'Built-in' : 'WebAssembly encoder'}</td></tr>
            <tr><th>Saving exports</th><td>{tier.saveTo === 'folder' ? 'Into a folder you choose' : 'One ZIP download'}</td></tr>
            <tr><th>GPU</th><td>{caps.webgpu.available ? caps.webgpu.adapter : 'No WebGPU'}</td></tr>
            <tr><th>H.264 decode / encode</th><td>{yn(caps.webCodecs.h264Decode)} / {yn(caps.webCodecs.h264Encode)}</td></tr>
            <tr><th>Voice recording</th><td>{yn(caps.mediaRecorder.available && caps.microphoneApi)}</td></tr>
            <tr><th>CPU threads · memory</th><td>{caps.cpuThreads ?? '?'} · {caps.deviceMemoryGb ? `${caps.deviceMemoryGb} GB` : 'not reported'}</td></tr>
            <tr><th>Browser storage</th><td>{caps.storageQuotaGb !== null ? `${caps.storageQuotaGb} GB available` : 'not reported'}</td></tr>
          </tbody>
        </table>
      </div>

      <div className="actions">
        <button className="primary" onClick={copy}>
          {copied ? 'Copied ✓' : 'Copy report'}
        </button>
      </div>
      <details>
        <summary>Full report</summary>
        <textarea id="report-text" readOnly value={report} rows={14} />
      </details>
    </section>
  )
}
