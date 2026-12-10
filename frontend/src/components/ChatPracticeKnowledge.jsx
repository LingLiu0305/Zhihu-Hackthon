import { useEffect, useRef, useState } from 'react'
import { pollStatus } from '../services/api.js'
import { selectChatPracticeCards, startChatPracticeExploration } from '../services/conversation.js'
import CardModeLabel from './CardModeLabel.jsx'
import { currentReturnPacing, hasReturnedToSnowhouse, practiceReturnAt, practiceReturnLabel, returnPacingNotice, useReturnClock } from '../wireframe/practiceExploration.js'

export default function ChatPracticeKnowledge({ practice, onUpdate }) {
  const { id, exploreId, selectedCardIds } = practice
  const [topic, setTopic] = useState(practice.title)
  const [snapshot, setSnapshot] = useState(null)
  const [busy, setBusy] = useState(false)
  const [pendingSelection, setPendingSelection] = useState(null)
  const [error, setError] = useState('')
  const [requestCount, setRequestCount] = useState(0)
  const pending = useRef(null)
  useEffect(() => () => pending.current?.abort(), [])

  useEffect(() => {
    if (!exploreId) return
    const controller = new AbortController()
    pollStatus({ exploreId, signal: controller.signal, useMock: false, onStep: data => {
      if (!controller.signal.aborted) {
        setSnapshot({ id: exploreId, data })
        if (data.goal?.question) setTopic(data.goal.question)
      }
    } }).catch(error => {
      if (!controller.signal.aborted) {
        setSnapshot(current => current?.id === exploreId && current.data.status === 'error'
          ? current
          : { id: exploreId, data: { status: 'unavailable', message: error.message } })
      }
    })
    return () => controller.abort()
  }, [exploreId, requestCount])

  async function update(work, { retryPoll = false, selection = null } = {}) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setPendingSelection(selection)
    setError('')
    try {
      const updated = await work(controller.signal)
      if (!controller.signal.aborted) {
        onUpdate(updated)
        if (retryPoll && updated.exploreId === exploreId) {
          setSnapshot(null)
          setRequestCount(count => count + 1)
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(error.message)
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false)
        setPendingSelection(null)
      }
      pending.current = null
    }
  }

  const visibleSelection = pendingSelection ?? selectedCardIds
  const result = snapshot && snapshot.id === exploreId ? snapshot.data : null
  const returnAt = practiceReturnAt(id, result?.createdAt ?? practice.startedAt, exploreId)
  const clock = useReturnClock(result, returnAt)
  const returnedToSnowhouse = hasReturnedToSnowhouse(result, returnAt, clock)
  const pacingNotice = returnPacingNotice(currentReturnPacing())
  const cards = returnedToSnowhouse
    ? (result.cards?.fox ?? []).filter(card => !card.demo && card.sourceUrl)
    : []
  const searching = exploreId && (!result || result.status === 'exploring')
  const canSearch = !exploreId || result?.status === 'error' || (returnedToSnowhouse && cards.length === 0)

  function start(event) {
    event.preventDefault()
    if (!canSearch || !topic.trim()) return
    void update(signal => startChatPracticeExploration(id, topic.trim(), signal), { retryPoll: true })
  }

  function toggle(cardId) {
    const ids = selectedCardIds.includes(cardId)
      ? selectedCardIds.filter(value => value !== cardId)
      : [...selectedCardIds, cardId]
    void update(signal => selectChatPracticeCards(id, exploreId, ids, signal), { selection: ids })
  }

  return (
    <section className="flow-card" aria-labelledby="practice-knowledge-title">
      <h2 id="practice-knowledge-title">知乎知识卡</h2>
      {pacingNotice && <p role="note"><small>{pacingNotice}</small></p>}
      {canSearch && (
        <form className="chat-practice-form" onSubmit={start}>
          <label htmlFor="practice-search-topic">探索主题</label>
          <input id="practice-search-topic" value={topic} maxLength={120}
            onChange={event => setTopic(event.target.value)} disabled={busy} />
          <button type="submit" className="btn" disabled={busy || !topic.trim()}>
            {busy ? '正在发起…' : exploreId ? '重新探索知乎' : '探索知乎经验'}
          </button>
        </form>
      )}
      {searching && <p role="status">看山还在外面采风。知乎资料会先收好，等这趟路走完再带回来。</p>}
      {result?.status === 'returned' && !returnedToSnowhouse && <p role="status">看山已经找到一些经验，还在路上。大约 {practiceReturnLabel(returnAt - clock)} 后回到雪屋。</p>}
      {result?.status === 'error' && <p role="alert">{result.message || '这次探索未完成，请重试。'}</p>}
      {result?.status === 'unavailable' && <>
        <p role="status">暂时未能获取探索进度，原任务已保留。</p>
        <button type="button" className="btn btn--ghost" onClick={() => {
          setSnapshot(null)
          setRequestCount(count => count + 1)
        }}>刷新探索进度</button>
      </>}
      {returnedToSnowhouse && cards.length === 0 && <p>没有找到相关知识卡。可以修改主题再试。</p>}
      {cards.length > 0 && <>
        <p>选卡后，看山会在复盘时参考。 <CardModeLabel cardMode={result.cardMode}/></p>
        <div className="practice-knowledge-list">
          {cards.map(card => {
            const selected = visibleSelection.includes(card.id)
            return <article key={card.id}>
              <h3>{card.title}</h3>
              <p>{card.summary}</p>
              <a href={card.sourceUrl} target="_blank" rel="noopener noreferrer">查看知乎原文</a>
              <label>
                <input type="checkbox" aria-label={`用于复盘：${card.title}`} checked={selected}
                  disabled={busy || (!selected && visibleSelection.length >= 3)}
                  onChange={() => toggle(card.id)}/>
                用于复盘
              </label>
            </article>
          })}
        </div>
      </>}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
