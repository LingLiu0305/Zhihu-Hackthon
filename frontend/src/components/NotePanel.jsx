import { useState } from 'react'
import CardModeLabel from './CardModeLabel.jsx'

export default function NotePanel({onClose,note,fox,error,onRetry,mock,feedback='',onFeedback=()=>{},onGoBackpack,goal,cards,cardMode}) {
 const [draft,setDraft]=useState(feedback)
 const method='今晚12点把手机放到床够不到的地方。'
 return <div className="overlay" onClick={onClose}><section className="panel" onClick={e=>e.stopPropagation()}><button className="close" onClick={onClose}>×</button><h2>看山的便签</h2>
 {mock&&<p className="meta">模拟状态与演示数据</p>}
 <div className="note-board"><b>共同目标：{goal?.question||'尝试改变熬夜习惯'}</b><p>实践方法：{method}</p>{note?<><p>状态：{note.status==='returned'?'已归来':note.status==='error'?'出错':note.status==='exploring'?'正在探索':note.status}</p><p>当前任务：{note.currentTask||'—'}</p><p>地点：{note.location||'—'}</p>{note.status==='returned'&&<CardModeLabel cardMode={cardMode}/>}<p>真实检索卡片数：{typeof note.cardsFound==='number'&&Number.isFinite(note.cardsFound)&&note.cardsFound>=0?note.cardsFound:'暂无数量'}</p></>:<p>尚未开始探索，可以记录今晚的实践。</p>}</div>
 {error&&<div className="error-box">{error}<button className="btn" onClick={onRetry}>重试</button></div>}
 <label>今晚的实践反馈<textarea rows={4} value={draft} onChange={e=>{setDraft(e.target.value);onFeedback(e.target.value)}} placeholder="例如：放远手机后换平板继续刷；或没刷手机，但作业做到凌晨一点"/></label>
 {onGoBackpack&&<button className="btn btn--full" onClick={()=>{onFeedback(draft);onGoBackpack()}}>去背包继续分析</button>}</section></div>
}
