export default function JournalPanel({onClose,journal,onReset,mock,showSaved}) {
 const copy=async text=>{try{await navigator.clipboard.writeText(text)}catch{const el=document.createElement('textarea');el.value=text;document.body.appendChild(el);el.select();document.execCommand('copy');el.remove()}}
 const formatTime=value=>{const date=new Date(value);if(Number.isNaN(date.getTime()))return value;const pad=n=>String(n).padStart(2,'0');return `${date.getFullYear()}年${date.getMonth()+1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`}
 return <div className="overlay" onClick={onClose}><section className="panel" onClick={e=>e.stopPropagation()}><button className="close" onClick={onClose}>×</button><h2>观察手账</h2><p className="meta">{mock?'此浏览器中的模拟记录':'当前匿名会话的保存记录'}</p>
 {showSaved&&<p role="status">已保存手账。</p>}
 {journal.length===0?<p>还没有保存记录。</p>:journal.map((e,i)=><article className="card" key={`${e.time}-${i}`}><b>目标：{e.goal}</b><p>我试过：{e.tried}</p><p>分析：{e.analysis}</p><p>下一步：{e.next}</p><small>{formatTime(e.time)}</small><button className="btn btn--ghost" onClick={()=>copy(`我试过：${e.tried}\n下一步：${e.next}`)}>复制“我试过”草稿</button></article>)}
 <div className="row"><button className="btn btn--ghost" onClick={onClose}>关闭</button><button className="btn" onClick={onReset}>再试一次</button></div><p className="meta">复制只生成草稿，不会自动发布。</p></section></div>
}
