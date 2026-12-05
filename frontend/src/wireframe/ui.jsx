import { useEffect, useRef } from 'react'

export function Button({ children, primary, ...props }) {
  return <button className={primary ? 'wf-primary' : 'wf-link'} {...props}>{children}</button>
}

export function Card({ children, ...props }) {
  return <section className="wf-card" {...props}>{children}</section>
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
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog className="wf-sheet" aria-label={title} ref={ref} onCancel={event => { event.preventDefault(); close() }}>
    <div className="wf-row"><h2>{title}</h2><Button aria-label="关闭" onClick={close}>×</Button></div>
    {children}
  </dialog>
}

export function Composer({ value, write, send, voice, disabled, open, autoFocus }) {
  return <form className="wf-composer" onSubmit={event => { event.preventDefault(); send() }}>
    <input autoFocus={autoFocus} onFocus={open} aria-label="聊天消息" placeholder="说说你现在想到的…" maxLength={2000} value={value} onChange={event => write(event.target.value)}/>
    {voice && <button type="button" className="wf-voice" onClick={voice} aria-label="语音输入"><img src="/assets/wireframe/microphone.svg" alt=""/></button>}
    <button className="wf-send" disabled={disabled} type="submit">发送</button>
  </form>
}
