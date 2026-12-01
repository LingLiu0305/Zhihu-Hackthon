import { useState } from 'react'
export default function ChatPanel({onClose,onConfirm,loading,exploring,goalDraft,onExplore,error}) {
 const [question,setQuestion]=useState('尝试改变熬夜习惯'); const [link,setLink]=useState('')
 return <div className="overlay" onClick={onClose}><div className="panel" onClick={e=>e.stopPropagation()}><button className="close" onClick={onClose}>×</button><h2>和看山商量目标</h2>
 <textarea rows={3} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="尝试改变熬夜习惯"/><input value={link} onChange={e=>setLink(e.target.value)} placeholder="知乎回答链接（可选）"/><small>仅支持 HTTPS 知乎回答页，例如问题下的回答或直接回答链接。</small>
 {error&&<p className="error-box">{error}</p>}<button className="btn btn--full" disabled={loading||!question.trim()} onClick={()=>onConfirm({question,link})}>{loading?'正在确认目标…':'确认目标'}</button>
 {goalDraft&&<div className="note-board"><b>共同目标：{goalDraft.goal?.question}</b><p>你的任务：{goalDraft.tasks?.user}</p><p>看山的任务：{goalDraft.tasks?.fox}</p><button className="btn btn--full" disabled={exploring} onClick={onExplore}>{exploring?'正在开始探索…':'确认并开始探索'}</button></div>}</div></div>
}
