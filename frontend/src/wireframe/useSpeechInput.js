import { useEffect, useRef, useState } from 'react'
import { speechErrorMessage, speechRecognitionConstructor } from '../services/speechInput.js'

// 管理 Web Speech API 的生命周期；文字输入链路完全不依赖它。
export function useSpeechInput({ disabled = false, onTranscript } = {}) {
  const [supported] = useState(() => Boolean(speechRecognitionConstructor()))
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const recognitionRef = useRef(null)
  const transcriptRef = useRef(onTranscript)
  transcriptRef.current = onTranscript

  useEffect(() => () => {
    const recognition = recognitionRef.current
    recognitionRef.current = null
    try { recognition?.abort() } catch { /* 浏览器可能已自行结束 */ }
  }, [])

  function stop() {
    const recognition = recognitionRef.current
    recognitionRef.current = null
    setListening(false)
    try { recognition?.stop() } catch { /* 忽略重复停止 */ }
  }

  function start() {
    if (disabled || listening) return
    const Constructor = speechRecognitionConstructor()
    if (!Constructor) {
      setError('此浏览器不支持语音输入，请使用文字输入。')
      return
    }
    setError('')
    let recognition
    try {
      recognition = new Constructor()
    } catch {
      setError('无法启动语音识别，请重试。')
      return
    }
    recognition.lang = 'zh-CN'
    recognition.continuous = true
    recognition.interimResults = true
    recognition.maxAlternatives = 1
    let finalText = ''
    recognition.onresult = event => {
      let interimText = ''
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index]
        const text = result[0]?.transcript ?? ''
        if (result.isFinal) finalText += text
        else interimText += text
      }
      transcriptRef.current?.(finalText, interimText)
    }
    recognition.onerror = event => {
      const message = speechErrorMessage(event.error)
      if (message) setError(message)
      stop()
    }
    recognition.onend = () => {
      recognitionRef.current = null
      setListening(false)
    }
    recognitionRef.current = recognition
    try {
      recognition.start()
      setListening(true)
    } catch {
      recognitionRef.current = null
      setListening(false)
      setError('无法启动语音识别，请重试。')
    }
  }

  return {
    supported,
    listening,
    error,
    start,
    stop,
    toggle: () => (listening ? stop() : start()),
    clearError: () => setError(''),
  }
}
