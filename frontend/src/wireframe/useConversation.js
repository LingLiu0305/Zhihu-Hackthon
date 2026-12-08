import { useCallback, useEffect, useRef, useState } from 'react'
import { newId } from './id.js'
import { USE_MOCK } from '../services/api.js'
import { getConversation, postConversation } from '../services/conversation.js'
import { persistLocal } from './storage.js'

export function useStoredState(key, initialValue) {
  const [value, setValue] = useState(() => {
    try { return JSON.parse(localStorage.getItem(key)) ?? initialValue } catch { return initialValue }
  })
  const latest = useRef(value)
  const [storageError, setStorageError] = useState(false)
  const update = useCallback((next, retainDraft = false) => {
    const result = typeof next === 'function' ? next(latest.current) : next
    try {
      persistLocal(localStorage, key, result)
      latest.current = result
      setValue(result)
      setStorageError(false)
      return true
    } catch {
      if (retainDraft) { latest.current = result; setValue(result) }
      setStorageError(true)
      return false
    }
  }, [key])
  return [value, update, storageError]
}

const empty = { id: null, messages: [], input: '', revision: 0, pending: null, readScrollTop: 0 }
const initialStatus = { slot: null, status: 'idle', error: '', errorCode: null }
const uniqueMessages = messages => {
  const seen = new Set()
  return messages.filter(message => {
    if (!message?.messageId || seen.has(message.messageId)) return false
    seen.add(message.messageId)
    return true
  })
}
const mergeMessages = (previous, received) => uniqueMessages([...previous, ...received])

function localReply(content) {
  if (/平板|换设备|继续刷/.test(content)) return '本地模拟回复：看起来你已经把手机放远了，但平板仍然在手边。可以继续聊聊怎样让两台设备都离床远一点。'
  if (/作业|凌晨|收尾/.test(content)) return '本地模拟回复：这次主要是作业收尾占用了时间。可以一起想一个停止点，剩下的任务留到明天。'
  return '本地规则演示回复：你可以继续记录想法。这段占位回复没有调用模型；真实模式会通过服务端文字对话回复。'
}

/** Practice and experience discussions use their own local slot and server conversation ID. */
export default function useConversation(enabled, mode = USE_MOCK ? 'demo' : 'live', slot = 'default') {
  const demo = mode === 'demo'
  const storageKey = 'snowhouse-1205-conversation-' + mode
  const [stored, write, storageError] = useStoredState(storageKey, {})
  const thread = stored[slot] ?? (slot === 'default' && Array.isArray(stored.messages) ? stored : empty)
  const threadRef = useRef(thread)
  threadRef.current = thread
  const update = useCallback(change => write(previous => ({
    ...(Array.isArray(previous.messages) ? { default: previous } : previous),
    [slot]: change(previous[slot] ?? (slot === 'default' && Array.isArray(previous.messages) ? previous : empty)),
  }), true), [slot, write])
  const [status, setStatus] = useState(initialStatus)
  const [attempt, setAttempt] = useState(0)
  const generation = useRef(0)
  const controller = useRef(null)
  const sending = useRef(false)
  const current = status.slot === slot ? status : { ...initialStatus, slot }
  const ready = current.status === 'ready' || current.status === 'send_error'

  const applySuccess = useCallback((pending, result, gen) => {
    if (gen !== generation.current) return
    update(previous => ({
      ...previous,
      id: result.conversationId,
      harness: result.harness,
      messages: mergeMessages(previous.messages, [result.userMessage, result.assistantMessage]),
      input: previous.revision === pending.draftRevision && previous.input === pending.draftSnapshot ? '' : previous.input,
      pending: null,
    }))
    setStatus({ slot, status: 'ready', error: '', errorCode: null })
  }, [slot, update])

  const saveFailure = useCallback(async (pending, failure, gen, requestController) => {
    if (gen !== generation.current || requestController.signal.aborted) return
    if (failure.code === 'CONVERSATION_CHANGED' && pending.conversationId) {
      try {
        const latest = await getConversation(pending.conversationId, { signal: requestController.signal })
        if (gen !== generation.current) return
        update(previous => ({ ...previous, id: latest.conversationId, harness: latest.harness, messages: uniqueMessages(latest.messages), pending }))
        setStatus({ slot, status: 'send_error', error: '对话历史已更新；请核对后重试原消息。', errorCode: failure.code })
        return
      } catch (refreshError) {
        if (gen !== generation.current || requestController.signal.aborted) return
        setStatus({ slot, status: 'send_error', error: '刷新对话历史失败：' + refreshError.message, errorCode: refreshError.code || failure.code })
        return
      }
    }
    update(previous => ({ ...previous, pending }))
    const error = failure.code === 'REQUEST_CONFLICT'
      ? '请求编号冲突。为避免重复发送，系统不会自动更换编号；请开始新聊后再决定如何发送。'
      : failure.code === 'CONVERSATION_NOT_FOUND'
        ? '原会话已不可用。草稿和失败消息仍保留；你可以明确开始新聊。'
        : failure.message || '发送失败，原消息和请求编号已保留，可重试。'
    setStatus({ slot, status: 'send_error', error, errorCode: failure.code || null })
  }, [slot, update])

  const sendPending = useCallback(async (pending, gen, requestController, confirming = false) => {
    if (gen !== generation.current || sending.current) return
    sending.current = true
    controller.current = requestController
    setStatus({ slot, status: confirming ? 'confirming' : 'sending', error: '', errorCode: null })
    try {
      const result = demo
        ? {
            conversationId: pending.conversationId || 'demo-' + slot,
            userMessage: { messageId: pending.requestId, requestId: pending.requestId, role: 'user', content: pending.content, createdAt: new Date().toISOString() },
            assistantMessage: { messageId: pending.requestId + '-reply', role: 'assistant', content: localReply(pending.content), createdAt: new Date().toISOString() },
          }
        : await postConversation({ requestId: pending.requestId, content: pending.content, conversationId: pending.conversationId, signal: requestController.signal,
            onPreview: confirming ? undefined : text => {
              if (gen === generation.current && !requestController.signal.aborted) {
                setStatus({ slot, status: 'sending', error: '', errorCode: null, partial: text })
              }
            } })
      applySuccess(pending, result, gen)
    } catch (failure) {
      await saveFailure(pending, failure, gen, requestController)
    } finally {
      if (gen === generation.current) sending.current = false
      if (controller.current === requestController) controller.current = null
    }
  }, [applySuccess, demo, saveFailure, slot])

  useEffect(() => {
    if (!enabled) return
    const gen = ++generation.current
    const requestController = new AbortController()
    controller.current?.abort()
    controller.current = requestController
    setStatus({ slot, status: demo ? 'ready' : 'loading', error: '', errorCode: null })
    if (demo) return () => {
      generation.current += 1
      requestController.abort()
      if (controller.current === requestController) controller.current = null
      sending.current = false
    }

    const restored = threadRef.current
    getConversation(restored.id, { signal: requestController.signal }).then(async history => {
      if (gen !== generation.current) return
      const pending = restored.pending
      update(previous => ({ ...previous, id: history.conversationId, harness: history.harness, messages: uniqueMessages(history.messages), pending }))
      if (pending) {
        const originalRequest = { ...pending, conversationId: pending.conversationId }
        await sendPending(originalRequest, gen, requestController, true)
      } else {
        setStatus({ slot, status: 'ready', error: '', errorCode: null })
      }
    }).catch(error => {
      if (gen !== generation.current || requestController.signal.aborted) return
      setStatus({ slot, status: 'restore_error', error: error.message || '恢复对话失败，请重试。', errorCode: error.code || null })
    })
    return () => {
      generation.current += 1
      requestController.abort()
      if (controller.current === requestController) controller.current = null
      sending.current = false
    }
  }, [enabled, demo, slot, attempt, sendPending, update])

  const writeDraft = useCallback(input => update(previous => ({ ...previous, input, revision: (previous.revision || 0) + 1 })), [update])
  const send = useCallback(async (context = '', retry = false, explicitText) => {
    if (!ready || sending.current || (!explicitText && !thread.input.trim() && !thread.pending)) return
    const existing = retry ? thread.pending : null
    if (retry && !existing) return
    const snapshot = thread.input
    const text = explicitText ?? snapshot.trim()
    const content = existing?.content ?? (context ? context + '\n\n用户补充：' + text : text)
    const pending = existing || {
      requestId: newId(),
      content,
      displayContent: text,
      draftSnapshot: explicitText ? null : snapshot,
      draftRevision: thread.revision || 0,
      conversationId: thread.id || undefined,
    }
    const gen = generation.current
    const requestController = new AbortController()
    update(previous => {
      const clear = !existing && !explicitText && previous.input === snapshot && previous.revision === thread.revision
      return { ...previous, pending, ...(clear ? { input: '', revision: (previous.revision || 0) + 1 } : {}) }
    })
    await sendPending(pending, gen, requestController, false)
  }, [ready, thread.input, thread.pending, thread.id, thread.revision, update, sendPending])

  const startNew = useCallback(() => {
    generation.current += 1
    controller.current?.abort()
    controller.current = null
    sending.current = false
    update(previous => ({ ...empty, input: previous.input || previous.pending?.displayContent || previous.pending?.content || '' }))
    setStatus({ slot, status: 'idle', error: '', errorCode: null })
    setAttempt(value => value + 1)
  }, [slot, update])

  const reload = useCallback(() => setAttempt(value => value + 1), [])

  return {
    conversationId: thread.id,
    ...thread, ready, error: current.error, errorCode: current.errorCode,
    partial: current.partial,
    loading: current.status === 'loading' || current.status === 'confirming',
    sending: current.status === 'sending' || current.status === 'confirming',
    missing: current.errorCode === 'CONVERSATION_NOT_FOUND',
    status: current.status, storageError, send, write: writeDraft, startNew, reload,
    setHarness: (conversationId, harness) => update(previous => previous.id === conversationId &&
      (previous.harness?.revision ?? 0) <= harness.revision ? { ...previous, harness } : previous),
    setReadScrollTop: value => update(previous => ({ ...previous, readScrollTop: value })),
  }
}
