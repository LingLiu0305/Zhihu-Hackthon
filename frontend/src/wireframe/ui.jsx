import { useEffect, useRef } from 'react'
import { useSpeechInput } from './useSpeechInput.js'
import { mergeSpeechDraft } from '../services/speechInput.js'

export function Button({ children, primary, className = '', ...props }) {
  return <button className={`${primary ? 'wf-primary' : 'wf-link'} ${className}`} {...props}>{children}</button>
}

export function Card({ children, className = '', ...props }) {
  return <section className={`wf-card ${className}`} {...props}>{children}</section>
}

export function BagChoice({ title, detail, image, onClick }) {
  return <button type="button" className="wf-bag-choice wf-card" onClick={onClick} aria-label={'打开' + title}>
    <img className="wf-bags-image" src={image} alt=""/><h2>{title}</h2><p>{detail}</p>
  </button>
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

export function Composer({ value, write, send, disabled, open, autoFocus }) {
  const speechBase = useRef(value)
  const speech = useSpeechInput({ disabled, onTranscript: (final, interim) => write(mergeSpeechDraft(speechBase.current, final, interim)) })
  return <form className="wf-composer" onSubmit={event => { event.preventDefault(); send() }}>
    <textarea rows={1} autoFocus={autoFocus} onFocus={open} aria-label="聊天消息" placeholder="说说你现在想到的…" maxLength={2000}
      value={value} onChange={event => write(event.target.value)} onKeyDown={event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
          event.preventDefault()
          if (!disabled) send()
        }
      }}/>
    {speech.supported && <button type="button" className="wf-mic" aria-label={speech.listening ? '停止语音输入' : '开始语音输入'} aria-pressed={speech.listening} disabled={disabled} onClick={() => {
      if (speech.listening) speech.stop()
      else { speechBase.current = value; speech.start() }
    }}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3" stroke="currentColor" strokeWidth="1.7"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4m-3 0h6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg></button>}
    <button className="wf-send" aria-label="发送消息" disabled={disabled} type="submit"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 20V4m-6 6 6-6 6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
    {(speech.error || speech.listening) && <p className="wf-speech-status" role={speech.error ? 'alert' : 'status'}>{speech.error || '正在听，再点麦克风结束。'}</p>}
  </form>
}

export function EmptyState({ title, detail }) {
  return <section className="wf-empty"><div className="wf-empty-icon" aria-hidden="true"><svg width="32" height="32" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5"/><path d="m15 9-2 4-4 2 2-4 4-2Z" stroke="currentColor" strokeWidth="1.5"/></svg></div><h2>{title}</h2><p>{detail}</p></section>
}
