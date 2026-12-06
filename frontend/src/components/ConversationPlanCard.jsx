export default function ConversationPlanCard({ plan }) {
  return (
    <section className="chat-plan" aria-label={plan.title}>
      <header className="chat-plan-header">
        <h2>{plan.title}</h2>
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
    </section>
  )
}
