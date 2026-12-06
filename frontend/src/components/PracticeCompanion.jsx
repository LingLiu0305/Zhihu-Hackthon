export default function PracticeCompanion({ prompt, onContinue }) {
  return (
    <section className="flow-card practice-companion" aria-label="看山陪你实践">
      <h3>看山陪你实践</h3>
      <p>{prompt.text}</p>
      {prompt.detail && <blockquote>{prompt.detail}</blockquote>}
      <button type="button" className="btn btn--ghost" onClick={onContinue}>{prompt.label}</button>
    </section>
  )
}
