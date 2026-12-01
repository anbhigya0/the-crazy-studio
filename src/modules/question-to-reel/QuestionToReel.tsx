import { useCallback, useEffect, useState } from 'react'
import type { Project } from '../../project/project'
import { projectDb } from '../../project/db'
import UploadStep from './UploadStep'
import ProjectOverview from './ProjectOverview'

const STEPS = [
  { label: 'Upload video', phase: '' },
  { label: 'Voice note', phase: 'W2' },
  { label: 'Analyse', phase: 'W3' },
  { label: 'Review clips', phase: 'W4' },
  { label: 'Export all', phase: 'W5' }
]

export interface OpenState {
  project: Project
  file: File
}

/** Question to Reel workflow. Steps after Upload arrive in later phases. */
export default function QuestionToReel() {
  const [open, setOpen] = useState<OpenState | null>(null)

  useEffect(() => {
    document.title = open ? `${open.project.name} — THE CRAZY STUDIO` : 'THE CRAZY STUDIO'
  }, [open])

  const close = useCallback(() => setOpen(null), [])

  return (
    <section className="card">
      <h1>Question to Reel</h1>
      <ol className="steps">
        {STEPS.map((s, i) => (
          <li key={s.label} className={i === 0 ? 'current' : 'later'}>
            <span className="step-num">{i + 1}</span>
            {s.label}
            {s.phase && <span className="soon">{s.phase}</span>}
          </li>
        ))}
      </ol>
      {open ? <ProjectOverview open={open} onClose={close} db={projectDb} /> : <UploadStep onOpen={setOpen} db={projectDb} />}
    </section>
  )
}
