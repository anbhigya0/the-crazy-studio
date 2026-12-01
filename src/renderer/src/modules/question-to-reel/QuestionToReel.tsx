import { useState } from 'react'

/** Placeholder screen for module 1. The real pipeline UI comes once the steps are designed. */
export default function QuestionToReel() {
  const [question, setQuestion] = useState('')

  return (
    <section className="card">
      <h1>Question to Reel</h1>
      <p className="muted">Type a question. Reel generation will be added in the next step.</p>
      <textarea
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        placeholder="e.g. Why is the sky blue?"
        rows={3}
      />
      <div className="actions">
        <button className="primary" disabled>
          Generate reel
        </button>
      </div>
    </section>
  )
}
