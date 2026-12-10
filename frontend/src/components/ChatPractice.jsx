import { useEffect, useRef, useState } from 'react'
import { getChatPractice, listChatPractices, prepareChatPracticeReview, saveChatPracticeFeedback, startChatPractice } from '../services/conversation.js'
import ConversationPlanCard from './ConversationPlanCard.jsx'
import ChatPracticeReview from './ChatPracticeReview.jsx'
import ChatPracticeKnowledge from './ChatPracticeKnowledge.jsx'
import { practiceCompanion } from '../practiceCompanion.js'
import { highfiAssets } from '../highfiAssets.js'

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
        {busy ? '正在开始…' : '确认开始实践'}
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

export function ChatPracticeDetail({ id, initialPractice, externalStatus, recordRequest, focusReview, prepareReview, finishReview, onJournalSaved, onOpenPractice, onExploration }) {
  const [practice, setPractice] = useState(initialPractice)
  const [feedback, setFeedback] = useState(initialPractice?.feedback ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [editingFeedback, setEditingFeedback] = useState(false)
  useEffect(() => {
    if (externalStatus) setPractice(current => current ? { ...current, status: externalStatus } : current)
  }, [externalStatus])
  useEffect(() => { if (recordRequest) setEditingFeedback(true) }, [recordRequest])
  const feedbackField = useRef(null)
  const reviewHeading = useRef(null)
  useEffect(() => {
    if (recordRequest && editingFeedback) feedbackField.current?.focus()
  }, [recordRequest, editingFeedback])
  const hasPractice = Boolean(practice)
  const hasFeedback = Boolean(practice?.feedback)
  useEffect(() => {
    if (focusReview && hasPractice) (hasFeedback ? reviewHeading : feedbackField).current?.focus()
  }, [focusReview, hasPractice, hasFeedback])
  useEffect(() => {
    if (saved && !editingFeedback) reviewHeading.current?.focus()
  }, [saved, editingFeedback])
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
    if (updated.exploreId && updated.exploreId !== practice?.exploreId) onExploration?.(updated)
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
      setEditingFeedback(false)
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
  const showFeedbackForm = !hasFeedback || editingFeedback
  return (
    <>
      <article className="wf-practice-hero">
        <div className="wf-practice-hero-meta">
          <span className="wf-tag">{practice.status === 'ended' ? '已结束' : practice.status === 'paused' ? '已搁置' : '进行中'}</span>
          <small>第 {practice.round || 1} 轮{practice.timing ? ` · ${practice.timing}` : ''}</small>
        </div>
        <h2>{practice.title}</h2>
        <div className="wf-practice-action"><small>先试这一步</small><p>{practice.firstAction}</p></div>
      </article>
      {companion && <aside className="wf-practice-companion-note" aria-label="看山">
        <img src={highfiAssets.standing} alt="" />
        <p>{companion.action === 'record'
          ? '试完回来告诉我，哪一步顺利、哪一步卡住了。做了一点也值得记。'
          : '这次的情况记下来了。我们可以一起看看，哪一步值得留到下次。'}</p>
      </aside>}
      {showFeedbackForm ? (
        <form className="wf-practice-feedback chat-practice-form" onSubmit={submit}>
          <label htmlFor="practice-feedback">这次试得怎么样？</label>
          <textarea ref={feedbackField} id="practice-feedback" rows={3} maxLength={2000} value={feedback}
            placeholder="写下一件你试过的事，或者遇到的卡点"
            onChange={event => { setFeedback(event.target.value); setSaved(false) }} disabled={busy || practice.status === 'ended'} />
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="wf-primary" disabled={busy || practice.status === 'ended' || !feedback.trim() || feedback.trim() === practice.feedback}>
            {busy ? '正在保存…' : '保存这次记录'}
          </button>
        </form>
      ) : <section className="wf-practice-feedback wf-practice-feedback-saved">
        <div><h3>这次的记录</h3>{practice.status !== 'ended' &&
          <button type="button" onClick={() => { setSaved(false); setEditingFeedback(true) }}>编辑记录</button>}</div>
        <p>{practice.feedback}</p>
        {saved && <p className="wf-sr" role="status">实践记录已保存。</p>}
      </section>}
      {practice.feedback && <ChatPracticeReview headingRef={reviewHeading} key={practice.feedbackRevision} practice={practice}
        disabled={busy || feedback.trim() !== practice.feedback} finish={finishReview} onJournalSaved={onJournalSaved} />}
      <div className="wf-practice-reference">
        {practice.previous && <details className="chat-practice-original">
          <summary>对照上一轮</summary>
          <p><strong>上一轮行动</strong><br />{practice.previous.firstAction}</p>
          <p><strong>上一轮反馈</strong><br />{practice.previous.tried}</p>
          <p><strong>原先建议的调整</strong><br />{practice.previous.next}</p>
        </details>}
        {practice.plan && <details className="chat-practice-original">
          <summary>查看原计划</summary>
          <ConversationPlanCard plan={practice.plan} />
        </details>}
        <details>
          <summary>知乎参考</summary>
          <ChatPracticeKnowledge practice={practice} onUpdate={updatePractice} />
        </details>
        {onOpenPractice && <button type="button" className="wf-practice-timeline" onClick={onOpenPractice}>查看实践时间线 <span aria-hidden="true">›</span></button>}
      </div>
    </>
  )
}
