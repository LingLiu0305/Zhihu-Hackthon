import { useEffect, useState } from 'react'
import { request } from '../services/api.js'
import { Button, Sheet } from '../wireframe/ui.jsx'
export default function ConversationHistory({ currentId, disabled, onSelect, onClose }) {
  const [history, setHistory] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    request('/api/conversations?limit=30', { signal: controller.signal }, { timeoutMs: 10000 }).then(data => {
      if (!controller.signal.aborted) setHistory(data.conversations)
    }).catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [attempt])
  return <Sheet title="历史记录" close={onClose}>
    {error ? <div role="alert"><p>{error}</p><Button onClick={() => setAttempt(n => n + 1)}>重试读取</Button></div> : history === null ? <p role="status">正在读取历史…</p> : history.length ? history.map(item =>
      <button type="button" className="wf-history-item" key={item.conversationId} disabled={disabled} aria-current={item.conversationId === currentId ? 'true' : undefined} onClick={() => onSelect(item.conversationId)}>
        <strong>{item.title || item.preview || '之前的对话'}</strong><span>{item.preview}</span><small>{item.conversationId === currentId ? '当前 · ' : ''}{new Date(item.updatedAt).toLocaleDateString('zh-CN')}</small>
      </button>) : <p className="wf-muted">还没有历史对话。</p>}
    {disabled && <p role="status">请等待当前请求完成，再切换对话。</p>}
  </Sheet>
}
