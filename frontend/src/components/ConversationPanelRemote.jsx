import { useEffect, useRef } from 'react'
import ConversationInput from './ConversationInput.jsx'

export default function ConversationPanelRemote({ open, onClose, state, setDraft, setReadScrollTop, send, openConversation, newConversation }) {
  const scrollRef = useRef(null)
  const nearBottom = useRef(true)
  const appliedInitialPosition = useRef(false)
  const conversation = state.conversation
  const status = state.conversationStatus
  const sending = status.status === 'sending'

  useEffect(() => {
    const box = scrollRef.current
    if (!open) {
      appliedInitialPosition.current = false
      return
    }
    if (!box || status.status === 'loading' || status.status === 'idle' || status.status === 'restore_error') return
    if (!appliedInitialPosition.current) {
      box.scrollTop = conversation.readScrollTop
      appliedInitialPosition.current = true
      nearBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 48
      return
    }
    if (nearBottom.current) box.scrollTop = box.scrollHeight
  }, [open, conversation.messages, status.status, conversation.readScrollTop])

  const onScroll = event => {
    const box = event.currentTarget
    nearBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 48
    setReadScrollTop(box.scrollTop)
  }

  return <div className={'conversation-overlay ' + (open ? 'is-open' : 'is-closed')}>
    <section className="conversation-panel" aria-label="和看山聊天">
      <header className="conversation-header">
        <div><p className="eyebrow">雪屋 · 自然交流</p><h1>和看山聊聊天</h1><p className="conversation-service-badge">连接服务端对话</p></div>
        <button className="ks-button ks-button--secondary ks-button--icon conversation-close" type="button" onClick={onClose} aria-label="关闭交流">×</button>
      </header>
      <div className="conversation-messages" ref={scrollRef} onScroll={onScroll}>
        {status.status === 'idle' || status.status === 'loading'
          ? <p className="conversation-status" role="status">正在连接并恢复对话…</p>
          : null}
        {conversation.messages.map(message => <article key={message.messageId} className={'message message--' + message.role}>
          <span className="message-role">{message.role === 'user' ? '我' : '看山'}</span><p>{message.content}</p>
        </article>)}
        {sending && <p className="conversation-status" role="status">看山正在回复…</p>}
        {status.status === 'restore_error' && <div className="conversation-error" role="alert">
          {status.errorCode === 'CONVERSATION_NOT_FOUND'
            ? <span>原会话已不可用。草稿仍保留在输入框中；可重试恢复，或明确开始新聊。</span>
            : <span>恢复对话失败：{status.error}</span>}
          <button className="ks-button ks-button--secondary" type="button" onClick={() => openConversation(true)}>重试恢复</button>
          {status.errorCode === 'CONVERSATION_NOT_FOUND' && <button className="ks-button ks-button--secondary" type="button" onClick={newConversation}>保留草稿并开始新聊</button>}
        </div>}
        {status.status === 'send_error' && <div className="conversation-error" role="alert">
          {status.errorCode === 'REQUEST_CONFLICT'
            ? <span>消息请求编号冲突：{status.error}。不会自动换编号或重复发送。</span>
            : status.errorCode === 'CONVERSATION_NOT_FOUND'
              ? <span>原会话已不可用：{status.error}。草稿已保留，可开始新聊后再发送。</span>
              : <span>发送失败：{status.error}{status.errorCode === 'CONVERSATION_CHANGED' ? ' 历史已刷新，请确认后重试原消息。' : ' 失败消息重试会沿用原请求编号和内容。'}</span>}
          {status.errorCode === 'CONVERSATION_CHANGED' && <button className="ks-button ks-button--secondary" type="button" onClick={() => send(undefined, true)}>重试原消息</button>}
          {!['REQUEST_CONFLICT', 'CONVERSATION_NOT_FOUND', 'CONVERSATION_CHANGED'].includes(status.errorCode) && <button className="ks-button ks-button--secondary" type="button" onClick={() => send(undefined, true)}>重试发送</button>}
          {['REQUEST_CONFLICT', 'CONVERSATION_NOT_FOUND'].includes(status.errorCode) && <button className="ks-button ks-button--secondary" type="button" onClick={newConversation}>保留草稿并开始新聊</button>}
        </div>}
      </div>
      <ConversationInput value={conversation.draft} onChange={setDraft} onSend={() => send()} sending={sending || status.status === 'idle' || status.status === 'loading' || status.status === 'restore_error'} />
      <p className="conversation-footnote">此浏览器仅存会话 ID、草稿、阅读位置和待重试请求；历史按服务端匿名 Cookie 恢复，conversationId 不是身份凭据。</p>
    </section>
  </div>
}
