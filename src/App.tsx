import { useEffect, useState } from 'react'
import QuestionToReel from './modules/question-to-reel/QuestionToReel'
import DeviceCheck from './capabilities/DeviceCheck'

type Route = 'reel' | 'check'

/** Hash routing works on any static host (GitHub Pages has no server-side rewrites). */
function routeFromHash(): Route {
  return location.hash === '#/check' ? 'check' : 'reel'
}

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromHash)

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="#/">
          THE CRAZY STUDIO
        </a>
        <nav>
          <a href="#/" className={route === 'reel' ? 'active' : ''}>
            Question to Reel
          </a>
          <a href="#/check" className={route === 'check' ? 'active' : ''}>
            Device check
          </a>
        </nav>
      </header>
      <main className="content">{route === 'check' ? <DeviceCheck /> : <QuestionToReel />}</main>
      <footer className="footer">Your videos never leave this device. Everything runs in your browser.</footer>
    </div>
  )
}
