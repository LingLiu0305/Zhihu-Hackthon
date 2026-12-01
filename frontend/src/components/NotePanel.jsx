import { useState } from 'react'
export default function NotePanel({onClose,note,fox,cards={fox:[]},error,onRetry,mock,feedback='',onFeedback=()=>{},onGoBackpack}) {
 const [draft,setDraft]=useState(feedback)
 const sources=cards.fox||[]
 return <div className="overlay" onClick={onClose}><section className="panel" onClick={e=>e.stopPropagation()}><button className="close" onClick={onClose}>×</button><h2>看山的便签</h2>
 {mock&&<p className="meta">模拟状态与演示数据</p>}{note?<div className="note-board">状态：{note.status==='returned'?'已归来':note.status==='error'?'出错':note.status==='exploring'?'正在探索':note.status}<br/>当前任务：{note.currentTask||'—'}<br/>地点：{note.location||'—'}<br/>真实检索结果数：{note.cardsFound??0}</div>:<p>尚未开始探索，可以记录今晚的实践。</p>}
 {error&&<div className="error-box">{error}<button className="btn" onClick={onRetry}>重试</button></div>}
 {note?.status==='returned'&&sources.length>0&&<div><h3>本轮知乎卡片</h3>{sources.map(card=><article className="card" key={card.id}><div className="title">{card.title}{card.demo&&<span className="demo-tag">演示</span>}</div><p>{card.summary}</p>{card.sourceUrl&&<a href={card.sourceUrl} target="_blank" rel="noreferrer">查看原文</a>}</article>)}</div>}
 <label>今晚的实践反馈<textarea rows={4} value={draft} onChange={e=>{setDraft(e.target.value);onFeedback(e.target.value)}} placeholder="例如：放远手机后换平板继续刷；或没刷手机，但作业做到凌晨一点"/></label>
 {note?.status==='returned'&&onGoBackpack&&<button className="btn btn--full" onClick={()=>{onFeedback(draft);onGoBackpack()}}>去背包继续分析</button>}</section></div>
}
