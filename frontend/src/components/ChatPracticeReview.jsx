import { useEffect, useRef, useState } from 'react'
import { generateChatPracticeReview, saveChatPracticeJournal } from '../services/conversation.js'
import PracticeSources from './PracticeSources.jsx'

export default function ChatPracticeReview({ practice, disabled, headingRef, finish, onJournalSaved }) {
  const [draft, setDraft] = useState(practice.review)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const pending = useRef(null)
  useEffect(() => () => pending.current?.abort(), [])

  async function submit(event) {
    event.preventDefault()
    if (disabled || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(draft ? 'save' : 'review')
    setError('')
    try {
      if (draft) {
        const { entry } = await saveChatPracticeJournal({
          id: practice.id, feedbackRevision: practice.feedbackRevision, analysis: draft.analysis, next: draft.next, finish,
        }, controller.signal)
        if (!controller.signal.aborted) onJournalSaved(entry)
      } else {
        const updated = await generateChatPracticeReview(practice.id, controller.signal)
        if (!controller.signal.aborted) setDraft(updated.review)
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(error.message)
    } finally {
      if (!controller.signal.aborted) setBusy('')
      pending.current = null
    }
  }

  return (
    <form className="flow-card chat-practice-form" onSubmit={submit}>
      <h2 ref={headingRef} tabIndex={-1}>这次复盘</h2>
      {draft && <>
        <p>看看这份复盘和你的感受对不对得上。下次想试的做法可以先改，再存进手帐。</p>
        <label htmlFor="practice-analysis">这次发现</label>
        <textarea id="practice-analysis" rows={3} maxLength={800} value={draft.analysis} disabled={Boolean(busy) || disabled}
          onChange={event => setDraft({ ...draft, analysis: event.target.value })} />
        <label htmlFor="practice-next">下次想试</label>
        <textarea id="practice-next" rows={3} maxLength={400} value={draft.next} disabled={Boolean(busy) || disabled}
          onChange={event => setDraft({ ...draft, next: event.target.value })} />
        <PracticeSources sources={draft.sources}/>
      </>}
      {disabled && <p>请先保存修改后的实践记录。</p>}
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="btn"
        disabled={disabled || Boolean(busy) || Boolean(draft && (!draft.analysis.trim() || !draft.next.trim()))}>
        {busy === 'review' ? '看山正在复盘…' : busy === 'save' ? '正在保存…' : draft ? (finish ? '结束实践并保存手帐' : '保存到我的手帐') : '请看山复盘'}
      </button>
    </form>
  )
}
