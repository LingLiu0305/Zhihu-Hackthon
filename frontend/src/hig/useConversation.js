import { useEffect, useRef, useState } from 'react'
import { newId } from '../wireframe/id.js'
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


export default function useConversation(enabled, mode = USE_MOCK ? 'demo' : 'live', slot = '', useZhihuKnowledge = false) {
  const demo = mode !== 'live'
  const [stored, write] = useStoredState('snowhouse-1205-conversation-' + mode + (!demo && slot ? '-scoped' : ''), slot ? {} : empty)
  const thread = slot ? stored[slot] ?? empty : Array.isArray(stored.messages) ? stored : stored.default ?? empty
  const update = change => write(previous => slot
    ? { ...previous, [slot]: change(previous[slot] ?? empty) }
    : Array.isArray(previous.messages) ? change(previous) : { ...previous, default: change(previous.default ?? empty) })
  const [readySlot, setReadySlot] = useState(null)
  const ready = readySlot === slot
  const [error, setError] = useState('')
  const [missing, setMissing] = useState(false)
  const [sending, setSending] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const inFlight = useRef(null)
  const [partial, setPartial] = useState('')
  const [stage, setStage] = useState('')
  useEffect(() => {
    cancelReply()
    return () => inFlight.current?.abort()
  }, [slot])

  function cancelReply() {
    inFlight.current?.abort()
    inFlight.current = null
    setSending(false)
    setStage('')
    setPartial('')
  }

  function stop() {
    inFlight.current?.abort()
    inFlight.current = null
    setSending(false)
    setStage('')
    setError('已停止回复，可以用原文重试。')
  }
  useEffect(() => {
    if (!enabled || ready) return
    if (demo) { setReadySlot(slot); return }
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
        setReadySlot(slot)
      })
      .catch(failure => {
        if (controller.signal.aborted) return
        setError(failure.message)
        setMissing(failure.status === 404 && Boolean(thread.id))
      })
    return () => controller.abort()
  }, [enabled, ready, attempt, slot])

  async function send(context, input = thread.input) {
    if (!ready || inFlight.current || (!input.trim() && !thread.pending)) return
    const pending = thread.pending || {
      requestId: newId(),
      content: input.trim(),
      ...(context ? { context } : {}),
    }
    const controller = new AbortController()
    inFlight.current = controller
    setPartial('')
    setStage('')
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
            signal: controller.signal,
            ...(useZhihuKnowledge && { headers: { Accept: 'application/x-ndjson' } }),
            body: JSON.stringify({ ...(thread.id ? { conversationId: thread.id } : {}), requestId: pending.requestId, content, ...(useZhihuKnowledge && { useZhihuKnowledge: true }) }),
          }, {
            timeoutMs: useZhihuKnowledge ? 45000 : 30000,
            onFrame: useZhihuKnowledge ? frame => {
              if (inFlight.current !== controller) return
              if (frame.type === 'preview' && typeof frame.text === 'string') setPartial(frame.text)
              if (frame.type === 'stage') setStage(frame.stage)
            } : undefined,
          })
      if (inFlight.current !== controller) return
      setPartial('')
      update(previous => ({ ...previous, id: result.conversationId, pending: null, messages: [...previous.messages, result.userMessage, result.assistantMessage] }))
    } catch (failure) {
      if (inFlight.current === controller) setError(failure.message)
    } finally {
      if (inFlight.current === controller) {
        inFlight.current = null
        setSending(false)
        setStage('')
      }
    }
  }

  return {
    ...thread, ready, error, missing, sending: ready && sending, send,
    partial: ready ? partial : '', stage: ready ? stage : '', stop,
    startNew: ({ keepInput = true } = {}) => {
      cancelReply()
      setError('')
      setMissing(false)
      update(previous => ({
        ...empty,
        input: keepInput ? [previous.pending?.content, previous.input].filter(Boolean).join('\n') : '',
      }))
      if (!ready) setAttempt(value => value + 1)
    },
    switchConversation: targetId => {
      cancelReply()
      setError('')
      setMissing(false)
      update(() => ({ ...empty, id: targetId }))
      setReadySlot(null)
      setAttempt(value => value + 1)
    },
    write: input => update(previous => ({ ...previous, input })),
    reload: () => setAttempt(value => value + 1),
  }
}
