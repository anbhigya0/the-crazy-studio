import { useEffect, useState } from 'react'
import type { HardwareReport } from '@shared/types'

export default function HardwarePanel() {
  const [report, setReport] = useState<HardwareReport | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    window.studio
      .detectHardware()
      .then(setReport)
      .catch((e: Error) => setError(e.message))
  }, [])

  return (
    <section className="card">
      <h2>This PC</h2>
      {error && <p className="error">Hardware check failed: {error}</p>}
      {!report && !error && <p className="muted">Checking hardware and video encoders…</p>}
      {report && (
        <>
          <dl className="facts">
            <dt>CPU</dt>
            <dd>
              {report.cpuModel} ({report.cpuThreads} threads)
            </dd>
            <dt>RAM</dt>
            <dd>{report.totalRamGb} GB</dd>
            <dt>GPU</dt>
            <dd>{report.gpus.length ? report.gpus.join(', ') : 'Not detected'}</dd>
            <dt>FFmpeg</dt>
            <dd>{report.ffmpegVersion}</dd>
          </dl>
          <table className="encoders">
            <thead>
              <tr>
                <th>Encoder</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {report.encoders.map((e) => (
                <tr key={e.id} className={e.id === report.selectedEncoder ? 'selected' : ''}>
                  <td>{e.label}</td>
                  <td title={e.error}>
                    {e.working ? 'Works' : e.compiled ? 'Not supported on this PC' : 'Not available'}
                    {e.id === report.selectedEncoder && ' — in use'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}
