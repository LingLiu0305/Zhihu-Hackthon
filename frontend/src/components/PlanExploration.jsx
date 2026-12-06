import { useEffect, useState } from 'react'
import { pollStatus } from '../services/api.js'

export default function PlanExploration({ exploreId, reason, retry }) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!exploreId) return
    const controller = new AbortController()
    pollStatus({ exploreId, signal: controller.signal, useMock: false, onStep: setResult }).catch(() => {
      if (!controller.signal.aborted) {
        setResult(previous => previous?.status === 'error' ? previous : { status: 'unavailable' })
      }
    })
    return () => controller.abort()
  }, [exploreId, attempt])

  const cards = (result?.cards?.fox ?? []).filter(card => !card.demo && card.sourceUrl)

  return <section className="wf-card" aria-label="本次采风">
    <h3>本次采风</h3>
    {reason === 'busy' && <>
      <p>看山还在处理其他采风任务，你可以先开始实践。</p>
      <button type="button" className="wf-link" onClick={retry}>再试一次采风</button>
    </>}
    {reason === 'sensitive' && <p>当前目标含有可能的个人信息，未自动发送给知乎。</p>}
    {exploreId && (!result || result.status === 'exploring') &&
      <p role="status">看山在找相关的知乎经验，你可以继续聊天。</p>}
    {result?.status === 'unavailable' && <>
      <p role="status">暂时没能读取采风进度，任务仍保留。</p>
      <button type="button" className="wf-link" onClick={() => { setResult(null); setAttempt(value => value + 1) }}>刷新采风进度</button>
    </>}
    {result?.status === 'error' && <p role="status">这次采风未完成。开始实践后，可以在实践页重新探索。</p>}
    {result?.status === 'returned' && <>
      <p>{cards.length ? '看山带回了这些经验，可以带到实践里参考。' : '这次没有找到可核验的知乎经验。'}</p>
      {cards.map(card => <article key={card.id}>
        <h4>{card.title}</h4>
        <p>{card.summary}</p>
        <a href={card.sourceUrl} target="_blank" rel="noopener noreferrer">查看知乎原文</a>
      </article>)}
    </>}
  </section>
}
