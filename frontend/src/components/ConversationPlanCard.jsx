export default function ConversationPlanCard({ plan, version, onStart, onRevise, confirmed, busy }) {
  return (
    <section className="chat-plan" aria-label={plan.title}>
      <header className="chat-plan-header">
        <h2>{plan.title}</h2>
        {version && <small>第 {version.number} 版</small>}
        {plan.timing && <span className="chat-plan-timing">{plan.timing}</span>}
      </header>
      <div className="chat-plan-sections">
        {plan.sections.map((section, index) => (
          <section className="chat-plan-section" key={index}>
            <h3>{section.title}</h3>
            <ol>
              {section.steps.map((step, index) => (
                <li key={index}>
                  {step.label && <strong>{step.label}</strong>}
                  <span>{step.detail}</span>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      {plan.followUp && <p className="chat-plan-followup">{plan.followUp}</p>}
      {version && onRevise && !plan.followUp && <p className="chat-plan-followup">这份安排里，哪一步可能会卡住？</p>}
      {(onStart || onRevise) && <div className="chat-plan-actions">
        {onStart && <button type="button" className="btn" disabled={busy} onClick={onStart}>
          {version && !confirmed ? '就这样，试一试' : '开始实践'}
        </button>}
        {onRevise && <button type="button" className="btn btn--ghost" disabled={busy} onClick={onRevise}>一起改改</button>}
      </div>}
    </section>
  )
}
