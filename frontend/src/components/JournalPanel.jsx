export default function JournalPanel({ onClose, journal, onReset, mock, showSaved }) {
  const copy = async text => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const element = document.createElement('textarea')
      element.value = text
      document.body.appendChild(element)
      element.select()
      document.execCommand('copy')
      element.remove()
    }
  }

  const formatTime = value => {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return value
    const pad = number => String(number).padStart(2, '0')
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`
  }

  return <div className="overlay" onClick={onClose}><section className="panel" onClick={event => event.stopPropagation()}>
    <button className="close" onClick={onClose}>×</button><h2>观察手账</h2>
    <p className="meta">{mock ? '此浏览器中的模拟记录' : '当前匿名会话的保存记录'}</p>
    {showSaved && <p role="status">已保存手账。</p>}
    {journal.length === 0 ? <p>还没有保存记录。</p> : journal.map((entry, index) => <article className="card" key={`${entry.entryId || entry.time}-${index}`}>
      <b>目标：{entry.goal}</b><p>我试过：{entry.tried}</p><p>分析：{entry.analysis}</p><p>下一步：{entry.next}</p>
      <small>{formatTime(entry.time)}</small>
      {entry.originalAnswerUrl && <p><a href={entry.originalAnswerUrl} target="_blank" rel="noreferrer">打开最初的知乎回答</a></p>}
      {entry.references?.map(reference => <p key={reference.id}>{reference.sourceUrl
        ? <a href={reference.sourceUrl} target="_blank" rel="noreferrer">{reference.title} · 知乎原文</a>
        : reference.title}</p>)}
      <button className="btn btn--ghost" onClick={() => copy(`我试过：${entry.tried}\n下一步：${entry.next}`)}>复制“我试过”草稿</button>
    </article>)}
    <div className="row"><button className="btn btn--ghost" onClick={onClose}>关闭</button><button className="btn" onClick={onReset}>再试一次</button></div>
    <p className="meta">复制只生成草稿，不会自动发布。</p>
  </section></div>
}
