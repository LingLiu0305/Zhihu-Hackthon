import { useEffect, useRef } from 'react'
import ConversationInput from './ConversationInput.jsx'
import ConversationPlanCard from './ConversationPlanCard.jsx'
import { sceneAssets, sceneAssetUrl } from '../sceneAssets.js'

const FOCUSABLE = 'button:not(:disabled), textarea:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'

export default function ConversationPanelRemote({ open, onClose, state, setDraft, setReadScrollTop, send, openConversation, newConversation, onStartPractice }) {
  const overlayRef = useRef(null)
  const panelRef = useRef(null)
  const scrollRef = useRef(null)
  const returnFocus = useRef(null)
  const inertedSiblings = useRef([])
  const nearBottom = useRef(true)
  const appliedInitialPosition = useRef(false)
  const conversation = state.conversation
  const status = state.conversationStatus
  const sending = status.status === 'sending' || status.status === 'confirming'

  useEffect(() => {
    const overlay = overlayRef.current
    if (!overlay) return
    overlay.inert = !open
    if (!open) return

    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const stage = overlay.parentElement
    inertedSiblings.current = []
    let branch = overlay
    while (branch?.parentElement) {
      const parent = branch.parentElement
      for (const element of parent.children) {
        if (element !== branch) inertedSiblings.current.push({ element, wasInert: element.inert })
      }
      if (parent === document.body) break
      branch = parent
    }
    for (const { element } of inertedSiblings.current) element.inert = true

    const panel = panelRef.current
    const first = panel?.querySelector(FOCUSABLE)
    ;(first || panel)?.focus()

    return () => {
      for (const { element, wasInert } of inertedSiblings.current) element.inert = wasInert
      inertedSiblings.current = []
      const previous = returnFocus.current
      if (previous?.isConnected && !previous.inert) previous.focus()
      else {
        const fallback = stage
        if (fallback) {
          const hadTabIndex = fallback.hasAttribute('tabindex')
          if (!hadTabIndex) fallback.setAttribute('tabindex', '-1')
          fallback.focus()
          if (!hadTabIndex) fallback.removeAttribute('tabindex')
        }
      }
      returnFocus.current = null
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKeyDown = event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const panel = panelRef.current
      if (!panel) return
      const items = [...panel.querySelectorAll(FOCUSABLE)].filter(element => element.getClientRects().length > 0)
      if (!items.length) {
        event.preventDefault()
        panel.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])


  useEffect(() => {
    const box = scrollRef.current
    if (!open) {
      appliedInitialPosition.current = false
      return
    }
    if (!box || ['loading', 'idle', 'restore_error', 'confirming'].includes(status.status)) return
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

  return <div ref={overlayRef} className={'conversation-overlay ' + (open ? 'is-open' : 'is-closed')} aria-hidden={!open}>
    <section ref={panelRef} className="conversation-panel" role="dialog" aria-modal="true" aria-labelledby="conversation-title" tabIndex={-1}>
      <header className="conversation-header">
        <button className="conversation-nav-button conversation-nav-back" type="button" onClick={onClose} aria-label="返回雪屋"><img src={sceneAssetUrl(sceneAssets.icons.back)} alt="" /></button>
        <h1 id="conversation-title">和看山聊着</h1>
        <div className="conversation-nav-actions">
          <button className="conversation-nav-button" type="button" disabled aria-label="历史入口尚未迁移" title="历史入口尚未迁移"><img src={sceneAssetUrl(sceneAssets.icons.history)} alt="" /></button>
          <button className="conversation-nav-button" type="button" disabled aria-label="更多入口尚未迁移" title="更多入口尚未迁移">···</button>
        </div>
      </header>
      <div className="conversation-messages" ref={scrollRef} onScroll={onScroll}>
        {status.status === 'idle' || status.status === 'loading'
          ? <p className="conversation-status" role="status">正在连接并恢复对话…</p>
          : null}
        {status.status === 'confirming' && <p className="conversation-status" role="status">{'\u6b63\u5728\u786e\u8ba4\u4e0a\u4e00\u6761\u6d88\u606f\u2026'}</p>}
        {conversation.messages.map(message => <article key={message.messageId} className={'message message--' + message.role + (message.plan ? ' message--has-plan' : '')}>
          <span className="message-role">{message.role === 'user' ? '我' : '看山'}</span>
          {message.content && <p>{message.content}</p>}
          {message.plan && <ConversationPlanCard plan={message.plan}
            onStart={onStartPractice && (() => onStartPractice(conversation.conversationId, message))} />}
          {message.role === 'assistant' && message.sources?.length > 0 && (
            <details className="message-sources">
              <summary>知乎来源（{message.sources.length}）</summary>
              <ul>
                {message.sources.map(source => (
                  <li key={source.sourceId}>
                    <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </article>)}
        {status.status === 'sending' && <p className="conversation-status" role="status">{'\u770b\u5c71\u6b63\u5728\u56de\u590d\u2026'}</p>}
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
      <ConversationInput value={conversation.draft} onChange={setDraft} onSend={() => send()} sending={sending || ['idle', 'loading', 'restore_error'].includes(status.status)} />
      <p className="conversation-footnote">历史由服务端匿名会话恢复；历史列表尚未迁移</p>
    </section>
  </div>
}
