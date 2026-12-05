import { useEffect, useRef, useState } from 'react'
import { newId } from './id.js'
import { request, USE_MOCK } from '../services/api.js'

export function useStoredState(key, initialValue) {
  const [value, setValue] = useState(() => {
    try { return JSON.parse(localStorage.getItem(key)) ?? initialValue } catch { return initialValue }
  })
  const latest = useRef(value)
  const [storageError, setStorageError] = useState(false)
  function update(next) {
    const result = typeof next === 'function' ? next(latest.current) : next
    latest.current = result
    setValue(result)
    try {
      localStorage.setItem(key, JSON.stringify(result))
      setStorageError(false)
    } catch {
      setStorageError(true)
    }
  }
  return [value, update, storageError]
}

const empty = { id: null, messages: [], input: '', pending: null }


export default function useConversation(enabled, mode = USE_MOCK ? 'demo' : 'live', slot = '') {
  const demo = mode !== 'live'
  const [stored, write] = useStoredState('snowhouse-1205-conversation-' + mode, slot ? {} : empty)
  const thread = slot ? stored[slot] ?? empty : stored
  const update = change => write(previous => slot
    ? { ...previous, [slot]: change(previous[slot] ?? empty) }
    : change(previous))
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [missing, setMissing] = useState(false)
  const [sending, setSending] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const inFlight = useRef(false)
  useEffect(() => {
    if (!enabled || ready) return
    if (demo) { setReady(true); return }
    const controller = new AbortController()
    const query = thread.id ? '?id=' + encodeURIComponent(thread.id) : ''
    setError('')
    setMissing(false)
    request('/api/conversation' + query, { signal: controller.signal }, { timeoutMs: 10000 })
      .then(result => {
        update(previous => ({
          ...previous, id: result.conversationId, messages: result.messages,
          pending: result.messages.some(message => message.requestId === previous.pending?.requestId && previous.pending)
            ? null : previous.pending,
        }))
        setReady(true)
      })
      .catch(failure => {
        if (controller.signal.aborted) return
        setError(failure.message)
        setMissing(failure.status === 404 && Boolean(thread.id))
      })
    return () => controller.abort()
  }, [enabled, ready, attempt])

  async function send(context) {
    if (!ready || inFlight.current || (!thread.input.trim() && !thread.pending)) return
    const pending = thread.pending || {
      requestId: newId(),
      content: thread.input.trim(),
      ...(context ? { context } : {}),
    }
    inFlight.current = true
    setSending(true)
    setError('')
    update(previous => ({ ...previous, pending, input: previous.pending ? previous.input : '' }))
    try {
      const content = pending.context ? pending.context + '\n\n' + pending.content : pending.content
      const result = demo
        ? {
            conversationId: 'demo',
            userMessage: { messageId: pending.requestId, role: 'user', content, requestId: pending.requestId },
            assistantMessage: {
              messageId: pending.requestId + '-reply', role: 'assistant',
              content: '我听到了。我们可以先聊聊具体发生了什么。如果你愿意，也可以把它整理成一个问题。',
            },
          }
        : await request('/api/conversation', {
            method: 'POST',
            body: JSON.stringify({ ...(thread.id ? { conversationId: thread.id } : {}), requestId: pending.requestId, content }),
          }, { timeoutMs: 30000 })
      update(previous => ({ ...previous, id: result.conversationId, pending: null, messages: [...previous.messages, result.userMessage, result.assistantMessage] }))
    } catch (failure) {
      setError(failure.message)
    } finally {
      inFlight.current = false
      setSending(false)
    }
  }

  return {
    ...thread, ready, error, missing, sending, send,
    startNew: () => {
      update(previous => ({ ...empty, input: [previous.pending?.content, previous.input].filter(Boolean).join('\n') }))
      setAttempt(value => value + 1)
    },
    write: input => update(previous => ({ ...previous, input })),
    reload: () => setAttempt(value => value + 1),
  }
}
