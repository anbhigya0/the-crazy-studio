import { useEffect, useState } from 'react'
import type { AppInfo } from '@shared/types'
import HardwarePanel from './components/HardwarePanel'
import QuestionToReel from './modules/question-to-reel/QuestionToReel'

export default function App() {
  const [info, setInfo] = useState<AppInfo | null>(null)

  useEffect(() => {
    window.studio.getAppInfo().then(setInfo)
  }, [])

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">THE CRAZY STUDIO</div>
        <nav>
          <button className="nav-item active">Question to Reel</button>
        </nav>
        <div className="version">{info ? `v${info.version}` : ''}</div>
      </aside>
      <main className="content">
        <QuestionToReel />
        <HardwarePanel />
      </main>
    </div>
  )
}
