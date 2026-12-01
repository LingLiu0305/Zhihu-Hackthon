import { useEffect, useState } from 'react'
import CardModeLabel from './CardModeLabel.jsx'
import { FoxStatus } from '../state/machine.js'

function Card({ data, on, onClick }) {
  return <button className={`card card-button ${on ? 'card--on' : ''}`} onClick={onClick}>
    <div className="title">{data.title}{data.demo && <span className="demo-tag">演示</span>}</div>
    <div>{data.summary}</div>
    <div className="meta">适用条件：{data.condition}</div>
    <div className="meta">推荐理由：{data.reason}</div>
    {data.sourceUrl && <a onClick={e => e.stopPropagation()} href={data.sourceUrl} target="_blank" rel="noreferrer">查看原文</a>}
  </button>
}

export default function BackpackPanel({ onClose, fox, cards, selected, onOpenExplore, analysis, analysisRevision, analysisFeedback, loading, saving, onToggle, onSubmit, onSave, feedback, onFeedback, error, goal, cardMode }) {
  const [next, setNext] = useState('')
  const [accepted, setAccepted] = useState(false)
  useEffect(() => { setNext(analysis?.suggestion || ''); setAccepted(false) }, [analysisRevision, analysis?.suggestion])
  const ready = [FoxStatus.RETURNED, FoxStatus.EXCHANGING, FoxStatus.SAVED].includes(fox)
  const citedCards = (analysis?.usedCardIds || []).map(id => cards.fox.find(card => card.id === id)).filter(Boolean)

  return <div className="overlay" onClick={onClose}><section className="panel" onClick={e => e.stopPropagation()}><button className="close" onClick={onClose}>×</button><h2>背包与反馈</h2><p className="legacy-feature-tag">旧版探索能力 · 可选入口</p>{onOpenExplore&&<button className="btn btn--ghost" onClick={onOpenExplore}>打开目标探索</button>}
    {!ready && <p>看山还在探索。你可以先到便签记录今晚的实践。</p>}
    <p><b>共同目标：</b>{goal?.question || '尝试改变熬夜习惯'}</p><p><b>实践方法：</b>今晚12点把手机放到床够不到的地方。</p>
    <div className="row"><button className="btn btn--ghost" onClick={() => onFeedback('放远手机后换平板继续刷')}>反馈 A：换平板继续刷</button><button className="btn btn--ghost" onClick={() => onFeedback('没刷手机，但作业做到凌晨一点')}>反馈 B：作业做到凌晨一点</button></div>
    <label>今晚的实践反馈<textarea rows={3} value={feedback} onChange={e => onFeedback(e.target.value)} placeholder="记录实际情况" /></label>
    {error && <p className="error-box">{error}</p>}
    <h3>看山的知识卡 {ready && <CardModeLabel cardMode={cardMode}/>}</h3>{cards.fox.length ? cards.fox.map(card => <Card key={card.id} data={card} on={selected.fox.includes(card.id)} onClick={() => onToggle('fox', card.id)}/>) : <p>本次没有知识卡，也可以继续分析。</p>}
    {cards.user.map(card => <Card key={card.id} data={card} on={selected.user.includes(card.id)} onClick={() => onToggle('user', card.id)}/>)}
    <button className="btn btn--full" disabled={!ready || loading || !feedback.trim()} onClick={() => onSubmit(feedback)}>{loading ? '正在分析…' : '提交反馈并分析'}</button>
    {analysis && <div className="note-board"><b>分析</b>{analysis.demo && <span className="demo-tag">规则样例</span>}<p>{analysis.text}</p>
      <label>下一步建议<textarea value={next} onChange={e => { setNext(e.target.value); setAccepted(false) }} /></label><p>理由：{analysis.reason}</p>
      {citedCards.length > 0 && <div className="meta"><b>本次引用</b>{citedCards.map(card => <p key={card.id}>{card.sourceUrl ? <a href={card.sourceUrl} target="_blank" rel="noreferrer">{card.title} · 查看知乎原文</a> : <span>{card.title}{card.demo && ' · 演示卡'}</span>}</p>)}</div>}
      <button className="btn" disabled={saving || !next.trim()} onClick={async () => { const ok = await onSave({ goal: goal?.question || '尝试改变熬夜习惯', tried: analysisFeedback || feedback, analysis: analysis.text, next: next.trim(), time: new Date().toISOString() }); setAccepted(ok === true) }}>{saving ? '保存中…' : '接受建议并保存'}</button>
      <button className="btn btn--ghost" disabled={saving} onClick={() => { setAccepted(false); onClose() }}>拒绝，补充反馈</button>{accepted && <p>已保存手账。</p>}
    </div>}
  </section></div>
}
