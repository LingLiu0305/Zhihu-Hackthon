import { useLayoutEffect, useRef } from 'react'

export default function ConversationInput({ value, onChange, onSend, sending, inputId = 'conversation-draft' }) {
  const textareaRef = useRef(null)
  const resize = () => {
    const input = textareaRef.current
    if (!input) return
    input.style.height = '44px'
    const height = Math.min(input.scrollHeight, 160)
    input.style.height = `${height}px`
    input.style.overflowY = input.scrollHeight > 160 ? 'auto' : 'hidden'
  }
  useLayoutEffect(resize, [value])
  const submit = event => { event.preventDefault(); if (!sending && value.trim()) onSend() }
  return <form className="conversation-input" onSubmit={submit}>
    <label className="sr-only" htmlFor={inputId}>输入消息</label>
    <textarea ref={textareaRef} id={inputId} rows={1} value={value} onChange={event => { onChange(event.target.value); resize() }} placeholder="说说你现在想到的…" disabled={sending} />
    <button className="ks-button ks-button--primary conversation-send" type="submit" disabled={sending || !value.trim()} aria-label="发送消息">发送</button>
  </form>
}
