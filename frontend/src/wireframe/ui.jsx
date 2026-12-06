import { useEffect, useRef } from 'react'

export function Button({ children, primary, className = '', ...props }) {
  return <button className={`${primary ? 'wf-primary' : 'wf-link'} ${className}`} {...props}>{children}</button>
}

export function Card({ children, className = '', ...props }) {
  return <section className={`wf-card ${className}`} {...props}>{children}</section>
}

export function Tabs({ choices, value, onChange, label }) {
  return <div className="wf-tabs" role="group" aria-label={label}>
    {choices.map(choice => <button key={choice} aria-pressed={choice === value} onClick={() => onChange(choice)}>{choice}</button>)}
  </div>
}

export function Field({ label, multiline, ...props }) {
  return <label className="wf-field">{label}{multiline ? <textarea aria-label={label} {...props}/> : <input aria-label={label} {...props}/>}</label>
}

export function Sheet({ title, close, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    const previous = document.activeElement
    dialog.showModal()
    dialog.querySelector('button')?.focus({ preventScroll: true })
    return () => { dialog.close(); if (previous?.isConnected) previous.focus({ preventScroll: true }) }
  }, [])
  return <dialog className="wf-sheet" aria-label={title} ref={ref}
    onKeyDown={event => {
      if (event.key === 'Tab') {
        const controls = [...ref.current.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]')]
          .filter(control => control.getClientRects().length && !control.closest('[inert]'))
        const first = controls[0], last = controls.at(-1)
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
      }
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
        event.preventDefault(); event.stopPropagation(); close()
      }
    }} onCancel={event => { event.preventDefault(); event.stopPropagation(); close() }}>
    <div className="wf-sheet-heading"><button className="wf-icon-button" aria-label="关闭" onClick={close}><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="m3 3 14 14M17 3 3 17" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg></button><h2>{title}</h2></div>
    {children}
  </dialog>
}

export function Composer({ value, write, send, disabled, open, autoFocus, onVoice }) {
  return <form className="wf-composer" onSubmit={event => { event.preventDefault(); send() }}>
    <textarea rows={1} autoFocus={autoFocus} onFocus={open} aria-label="聊天消息" placeholder="说说你现在想到的…" maxLength={2000}
      value={value} onChange={event => write(event.target.value)} onKeyDown={event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
          event.preventDefault()
          if (!disabled) send()
        }
      }}/>
    {onVoice && <button type="button" className="wf-voice-button" aria-label="语音输入" onClick={onVoice}>
      <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8"/></svg>
    </button>}
    <button className="wf-send" disabled={disabled} type="submit">发送</button>
  </form>
}
