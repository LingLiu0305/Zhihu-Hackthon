import { useLayoutEffect, useRef } from 'react'
import { mergeSpeechDraft } from '../services/speechInput.js'
import { useSpeechInput } from '../wireframe/useSpeechInput.js'

export default function ConversationInput({ value, onChange, onSend, sending, inputId = 'conversation-draft' }) {
  const textareaRef = useRef(null)
  const speechBase = useRef(value)
  const resize = () => {
    const input = textareaRef.current
    if (!input) return
    input.style.height = '44px'
    const height = Math.min(input.scrollHeight, 160)
    input.style.height = `${height}px`
    input.style.overflowY = input.scrollHeight > 160 ? 'auto' : 'hidden'
  }
  useLayoutEffect(resize, [value])
  const speech = useSpeechInput({
    disabled: sending,
    onTranscript: (finalText, interimText) => onChange(mergeSpeechDraft(speechBase.current, finalText, interimText)),
  })
  const submit = event => {
    event.preventDefault()
    if (!sending && value.trim()) { speech.stop(); onSend() }
  }
  const toggleSpeech = () => {
    if (speech.listening) { speech.stop(); return }
    speechBase.current = value
    speech.start()
  }
  const hint = speech.error || (speech.listening ? '正在听你说话，再点一次麦克风结束。' : '')
  return <form className="conversation-input" onSubmit={submit}>
    <label className="sr-only" htmlFor={inputId}>输入消息</label>
    <textarea ref={textareaRef} id={inputId} rows={1} value={value} onChange={event => { onChange(event.target.value); resize() }} placeholder="说说你现在想到的…" disabled={sending} />
    {speech.supported && <button type="button" className={'conversation-mic' + (speech.listening ? ' is-listening' : '')}
      onClick={toggleSpeech} disabled={sending} aria-label={speech.listening ? '停止语音输入' : '开始语音输入'}
      aria-pressed={speech.listening} title={speech.listening ? '停止语音输入' : '语音输入'}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="currentColor">
        <path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5.3-3a5.3 5.3 0 0 1-10.6 0H4.5a7.5 7.5 0 0 0 6.5 7.43V22h2v-2.57A7.5 7.5 0 0 0 19.5 12h-2.2Z"/>
      </svg>
    </button>}
    <button className="ks-button ks-button--primary conversation-send" type="submit" disabled={sending || !value.trim()} aria-label="发送消息">发送</button>
    {hint && <p className={'conversation-speech-hint' + (speech.error ? ' is-error' : '')} role={speech.error ? 'alert' : 'status'}>{hint}</p>}
  </form>
}
