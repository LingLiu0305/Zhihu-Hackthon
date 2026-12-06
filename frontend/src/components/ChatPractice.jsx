import { useEffect, useRef, useState } from 'react'
import { getChatPractice, listChatPractices, prepareChatPracticeReview, saveChatPracticeFeedback, startChatPractice } from '../services/conversation.js'
import ConversationPlanCard from './ConversationPlanCard.jsx'
import ChatPracticeReview from './ChatPracticeReview.jsx'
import ChatPracticeKnowledge from './ChatPracticeKnowledge.jsx'
import PracticeCompanion from './PracticeCompanion.jsx'
import { practiceCompanion } from '../practiceCompanion.js'

export function ChatPracticeStart({ draft, onStarted }) {
  const [firstAction, setFirstAction] = useState(draft.firstAction)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(null)
  useEffect(() => () => pending.current?.abort(), [])

  async function submit(event) {
    event.preventDefault()
    if (pending.current || !firstAction.trim()) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      const { practice, harness } = await startChatPractice({ ...draft, firstAction: firstAction.trim() }, controller.signal)
      if (!controller.signal.aborted) onStarted(practice, harness)
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error.message)
        setBusy(false)
      }
    } finally {
      pending.current = null
    }
  }

  return (
    <form className="flow-card chat-practice-form" onSubmit={submit}>
      <h2>{draft.title}</h2>
      {draft.timing && <p>{draft.timing}</p>}
      <p>先选一件现在做得了的小事。试过之后，我们再一起看看。</p>
      <label htmlFor="practice-first-action">这次先做什么？</label>
      <textarea id="practice-first-action" rows={3} maxLength={draft.previousPracticeId ? 400 : 300} value={firstAction}
        onChange={event => setFirstAction(event.target.value)} disabled={busy} />
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="btn" disabled={busy || !firstAction.trim()}>
        {busy ? '正在开始…' : '确认开始'}
      </button>
    </form>
  )
}

export function ChatPracticeList({ onOpen }) {
  const [practices, setPractices] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    listChatPractices(controller.signal).then(setPractices).catch(error => {
      if (!controller.signal.aborted) setError(error.message)
    })
    return () => controller.abort()
  }, [attempt])

  if (error) return (
    <div className="flow-card">
      <p role="alert">读取实践失败：{error}</p>
      <button className="btn" onClick={() => { setError(''); setAttempt(attempt + 1) }}>重试</button>
    </div>
  )
  if (!practices) return <p role="status" className="flow-hint">正在读取我的实践…</p>
  if (!practices.length) return (
    <article className="flow-card">
      <h2>还没有开始的实践</h2>
      <p>在聊天的计划卡上点「开始实践」，记录你想先做的一步。</p>
    </article>
  )
  return practices.map(practice => (
    <button type="button" key={practice.id} className="flow-card flow-card-button" onClick={() => onOpen(practice)}>
      <small>第 {practice.round || 1} 轮 · {practice.status === 'ended' ? '已结束' : practice.feedbackAt ? '已记录反馈' : '进行中'}</small>
      <h2>{practice.title}</h2>
      <p>{practice.firstAction}</p>
      <span>查看实践 ›</span>
    </button>
  ))
}

export function ChatPracticeDetail({ id, initialPractice, focusReview, prepareReview, finishReview, onJournalSaved }) {
  const [practice, setPractice] = useState(initialPractice)
  const [feedback, setFeedback] = useState(initialPractice?.feedback ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const feedbackField = useRef(null)
  const reviewHeading = useRef(null)
  const hasPractice = Boolean(practice)
  const hasFeedback = Boolean(practice?.feedback)
  useEffect(() => {
    if (focusReview && hasPractice) (hasFeedback ? reviewHeading : feedbackField).current?.focus()
  }, [focusReview, hasPractice, hasFeedback])
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (initialPractice) return
    const controller = new AbortController()
    const load = prepareReview ? prepareChatPracticeReview : getChatPractice
    load(id, controller.signal).then(practice => {
      setPractice(practice)
      setFeedback(practice.feedback)
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message)
    })
    return () => controller.abort()
  }, [id, initialPractice, attempt, prepareReview])

  function updatePractice(updated) {
    setPractice(current => current?.feedbackRevision > updated.feedbackRevision
      ? { ...current, exploreId: updated.exploreId ?? current.exploreId }
      : updated)
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || !feedback.trim()) return
    setBusy(true)
    setError('')
    try {
      const updated = await saveChatPracticeFeedback(id, feedback.trim())
      updatePractice(updated)
      setFeedback(updated.feedback)
      setSaved(true)
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  if (!practice) return error ? (
    <div className="flow-card">
      <p role="alert">{error}</p>
      <button className="btn" onClick={() => { setError(''); setAttempt(attempt + 1) }}>重试</button>
    </div>
  ) : <p role="status" className="flow-hint">正在读取实践…</p>

  if (practice.journalEntry) return <article className="flow-card">
    <h2>{practice.title}</h2>
    <p>这次实践已结束，复盘已存入私人手帐。</p>
    <button type="button" className="btn" onClick={() => onJournalSaved(practice.journalEntry)}>打开手帐</button>
  </article>

  const companion = practiceCompanion({ status: practice.status, action: practice.firstAction, feedback: practice.feedback })
  return (
    <>
      <article className="flow-card">
        <small>第 {practice.round || 1} 轮 · {practice.status === 'ended' ? '已结束' : practice.feedbackAt ? '已记录反馈' : '进行中'}</small>
        <h2>{practice.title}</h2>
        {practice.timing && <p>{practice.timing}</p>}
        {companion?.action !== 'record' && <p><strong>这次先做</strong><br />{practice.firstAction}</p>}
      </article>
      {companion?.action === 'record' && <PracticeCompanion prompt={companion} onContinue={() => feedbackField.current?.focus()} />}
      {practice.previous && (
        <details className="flow-card chat-practice-original">
          <summary>对照上一轮</summary>
          <p><strong>上一轮行动</strong><br />{practice.previous.firstAction}</p>
          <p><strong>上一轮反馈</strong><br />{practice.previous.tried}</p>
          <p><strong>原先建议的调整</strong><br />{practice.previous.next}</p>
        </details>
      )}
      <form className="flow-card chat-practice-form" onSubmit={submit}>
        <label htmlFor="practice-feedback">记录这次实践</label>
        <textarea ref={feedbackField} id="practice-feedback" rows={4} maxLength={2000} value={feedback}
          placeholder="你试了什么？有什么发现？"
          onChange={event => { setFeedback(event.target.value); setSaved(false) }} disabled={busy || practice.status === 'ended'} />
        {error && <p role="alert">{error}</p>}
        {saved && <p role="status">实践记录已保存。</p>}
        <button type="submit" className="btn" disabled={busy || practice.status === 'ended' || !feedback.trim() || feedback.trim() === practice.feedback}>
          {busy ? '正在保存…' : '保存记录'}
        </button>
      </form>
      {companion?.action === 'review' && <PracticeCompanion prompt={companion} onContinue={() => reviewHeading.current?.focus()} />}
      <ChatPracticeKnowledge practice={practice} onUpdate={updatePractice} />
      {practice.feedback && <ChatPracticeReview headingRef={reviewHeading} key={practice.feedbackRevision} practice={practice}
        disabled={busy || feedback.trim() !== practice.feedback} finish={finishReview} onJournalSaved={onJournalSaved} />}
      {practice.plan && <details className="flow-card chat-practice-original">
        <summary>查看原计划</summary>
        <ConversationPlanCard plan={practice.plan} />
      </details>}
    </>
  )
}
