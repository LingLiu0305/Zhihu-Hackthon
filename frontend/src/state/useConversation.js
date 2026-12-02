import { useCallback, useEffect, useReducer, useRef } from 'react'
import { getConversation, postConversation } from '../services/conversation.js'

const STORAGE_KEY = 'kanshan-v61-server-conversation-v1'
const NEW_SESSION = '__new__'
const makeId = () => globalThis.crypto?.randomUUID?.() || `req-${Date.now()}-${Math.random().toString(36).slice(2)}`
const isConversationId = value => typeof value === 'string' && value.startsWith('conv_')
const dedupeMessages = messages => {
  const seen = new Set()
  return messages.filter(message => {
    if (seen.has(message.messageId)) return false
    seen.add(message.messageId)
    return true
  })
}

function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (saved && typeof saved === 'object') {
      const sessions = saved.sessions && typeof saved.sessions === 'object' ? saved.sessions : {}
      const legacyId = isConversationId(saved.conversationId) ? saved.conversationId : null
      const id = isConversationId(saved.activeConversationId) ? saved.activeConversationId : legacyId
      if (!Object.keys(sessions).length && (saved.draft || saved.readScrollTop !== undefined)) {
        sessions[id || NEW_SESSION] = { draft: typeof saved.draft === 'string' ? saved.draft : '', readScrollTop: Number(saved.readScrollTop) || 0 }
      }
      const session = sessions[id || NEW_SESSION] || {}
      return { conversationId: id, sessions, draft: typeof session.draft === 'string' ? session.draft : '', readScrollTop: Number(session.readScrollTop) || 0 }
    }
  } catch { /* ignore damaged local preferences; server remains authoritative for messages */ }
  return { conversationId: null, sessions: {}, draft: '', readScrollTop: 0 }
}

const saved = readSaved()
const initial = {
  conversation: {
    conversationId: saved.conversationId,
    messages: saved.sessions[saved.conversationId || NEW_SESSION]?.pending
      ? [{ messageId: saved.sessions[saved.conversationId || NEW_SESSION].pending.optimisticId, role: 'user', content: saved.sessions[saved.conversationId || NEW_SESSION].pending.content, createdAt: new Date().toISOString(), pending: true }]
      : [],
    draft: saved.draft,
    readScrollTop: saved.readScrollTop,
  },
  sessions: saved.sessions,
  conversationStatus: {
    status: 'idle',
    error: null,
    errorCode: null,
    pendingMessage: saved.sessions[saved.conversationId || NEW_SESSION]?.pending || null,
  },
  retrieval: { status: 'idle', error: null },
  import: { status: 'idle', error: null },
  memory: { status: 'idle', error: null },
  voice: { status: 'not_connected', error: null },
}

function remember(sessions, conversationId, draft, readScrollTop, pending = undefined) {
  const key = conversationId || NEW_SESSION
  const previous = sessions[key] || {}
  return { ...sessions, [key]: { draft, readScrollTop, pending: pending === undefined ? previous.pending || null : pending } }
}

function reducer(state, action) {
  const key = state.conversation.conversationId || NEW_SESSION
  switch (action.type) {
    case 'draft': return {
      ...state,
      conversation: { ...state.conversation, draft: action.value },
      sessions: remember(state.sessions, key === NEW_SESSION ? null : key, action.value, state.conversation.readScrollTop),
    }
    case 'scroll': return {
      ...state,
      conversation: { ...state.conversation, readScrollTop: action.value },
      sessions: remember(state.sessions, key === NEW_SESSION ? null : key, state.conversation.draft, action.value),
    }
    case 'restore-start': return { ...state, conversationStatus: { ...state.conversationStatus, status: 'loading', error: null, errorCode: null } }
    case 'restore-success': {
      const serverMessages = dedupeMessages(action.messages)
      const previousSessionKey = state.conversation.conversationId || NEW_SESSION
      const nextSession = state.sessions[action.conversationId] || state.sessions[previousSessionKey] || { draft: state.conversation.draft, readScrollTop: state.conversation.readScrollTop }
      const pending = nextSession.pending || state.conversationStatus.pendingMessage
      const messages = pending && !serverMessages.some(message => message.role === 'user' && message.content === pending.content)
        ? [...serverMessages, { messageId: pending.optimisticId, role: 'user', content: pending.content, createdAt: new Date().toISOString(), pending: true }]
        : serverMessages
      const sessions = remember(state.sessions, action.conversationId, nextSession.draft, nextSession.readScrollTop, pending)
      return {
        ...state,
        conversation: { conversationId: action.conversationId, messages, draft: nextSession.draft, readScrollTop: nextSession.readScrollTop },
        sessions,
        conversationStatus: pending
          ? { status: 'send_error', error: '上一条消息未收到服务端确认，可使用原请求编号安全重试。', errorCode: null, pendingMessage: pending }
          : { status: 'ready', error: null, errorCode: null, pendingMessage: null },
      }
    }
    case 'restore-failure': return { ...state, conversationStatus: { ...state.conversationStatus, status: 'restore_error', error: action.error, errorCode: action.code || null } }
    case 'new-chat': {
      const sessions = {
        ...state.sessions,
        [key]: { draft: state.conversation.draft, readScrollTop: state.conversation.readScrollTop, pending: state.conversationStatus.pendingMessage || state.sessions[key]?.pending || null },
        [NEW_SESSION]: { draft: state.conversation.draft, readScrollTop: 0, pending: null },
      }
      const next = sessions[NEW_SESSION]
      return {
        ...state,
        conversation: { conversationId: null, messages: [], draft: next.draft, readScrollTop: next.readScrollTop },
        sessions,
        conversationStatus: { status: 'idle', error: null, errorCode: null, pendingMessage: null },
      }
    }
    case 'send-start': {
      const withoutPreviousPending = action.replaceMessageId
        ? state.conversation.messages.filter(message => message.messageId !== action.replaceMessageId)
        : state.conversation.messages
      const messages = action.optimistic && !withoutPreviousPending.some(message => message.messageId === action.optimistic.messageId)
        ? [...withoutPreviousPending, action.optimistic]
        : withoutPreviousPending
      return {
        ...state,
        conversation: { ...state.conversation, messages },
        sessions: remember(state.sessions, key === NEW_SESSION ? null : key, state.conversation.draft, state.conversation.readScrollTop, action.pending),
        conversationStatus: { status: 'sending', error: null, errorCode: null, pendingMessage: action.pending },
      }
    }
    case 'send-success': {
      const messages = state.conversation.messages.filter(message => message.messageId !== action.optimisticId)
      const addOnce = (list, message) => list.some(item => item.messageId === message.messageId) ? list : [...list, message]
      let nextMessages = addOnce(messages, action.userMessage)
      nextMessages = addOnce(nextMessages, action.assistantMessage)
      const draft = state.conversation.draft === action.sentContent ? '' : state.conversation.draft
      return {
        ...state,
        conversation: { ...state.conversation, conversationId: action.conversationId, messages: nextMessages, draft },
        sessions: remember(state.sessions, action.conversationId, draft, state.conversation.readScrollTop, null),
        conversationStatus: { status: 'ready', error: null, errorCode: null, pendingMessage: null },
      }
    }
    case 'send-failure': return {
      ...state,
      sessions: remember(state.sessions, key === NEW_SESSION ? null : key, state.conversation.draft, state.conversation.readScrollTop, action.pending),
      conversationStatus: { status: 'send_error', error: action.error, errorCode: action.code || null, pendingMessage: action.pending },
    }
    default: return state
  }
}

export function useConversation() {
  const [state, dispatch] = useReducer(reducer, initial)
  const generation = useRef(0)
  const controller = useRef(null)
  const restorePromise = useRef(false)
  const sending = useRef(false)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ activeConversationId: state.conversation.conversationId, sessions: state.sessions }))
    } catch { /* storage is only used for drafts and scroll position */ }
  }, [state.conversation.conversationId, state.sessions])

  useEffect(() => () => {
    generation.current += 1
    controller.current?.abort()
  }, [])

  const setDraft = useCallback(value => dispatch({ type: 'draft', value }), [])
  const setReadScrollTop = useCallback(value => dispatch({ type: 'scroll', value }), [])

  const openConversation = useCallback(async (force = false) => {
    if (restorePromise.current || (!force && ['ready', 'sending'].includes(state.conversationStatus.status))) return
    restorePromise.current = true
    const requestGeneration = generation.current
    const conversationId = state.conversation.conversationId
    const requestController = new AbortController()
    controller.current = requestController
    dispatch({ type: 'restore-start' })
    try {
      const data = await getConversation(conversationId, { signal: requestController.signal })
      if (requestGeneration !== generation.current) return
      dispatch({ type: 'restore-success', conversationId: data.conversationId, messages: data.messages })
    } catch (error) {
      if (requestGeneration !== generation.current || requestController.signal.aborted) return
      dispatch({ type: 'restore-failure', error: error.message || '恢复对话失败，请重试。', code: error.code })
    } finally {
      if (controller.current === requestController) {
        controller.current = null
        restorePromise.current = false
      }
    }
  }, [state.conversation.conversationId, state.conversationStatus.status])

  const newConversation = useCallback(() => {
    generation.current += 1
    controller.current?.abort()
    controller.current = null
    restorePromise.current = false
    sending.current = false
    dispatch({ type: 'new-chat' })
  }, [])

  const send = useCallback(async (content = state.conversation.draft, retry = false) => {
    const text = retry ? state.conversationStatus.pendingMessage?.content : content.trim()
    if (!text || sending.current || state.conversationStatus.status === 'loading') return
    if (state.conversationStatus.status === 'restore_error') return
    if (state.conversationStatus.status === 'idle') {
      await openConversation()
      return
    }
    const previous = state.conversationStatus.pendingMessage
    const usePrevious = retry || (previous && previous.content === text && state.conversationStatus.status === 'send_error')
    const request = usePrevious && previous ? previous : {
      requestId: makeId(),
      content: text,
      conversationId: state.conversation.conversationId,
      optimisticId: `local-${makeId()}`,
    }
    if (!request) return

    sending.current = true
    const requestGeneration = generation.current
    const requestController = new AbortController()
    controller.current = requestController
    const optimistic = { messageId: request.optimisticId, role: 'user', content: request.content, createdAt: new Date().toISOString(), pending: true }
    dispatch({
      type: 'send-start', pending: request,
      optimistic: usePrevious ? null : optimistic,
      replaceMessageId: previous && !usePrevious ? previous.optimisticId : null,
    })

    try {
      let response
      try {
        response = await postConversation({ ...request, signal: requestController.signal })
      } catch (error) {
        if (error.code !== 'CONVERSATION_CHANGED') throw error
        const latest = await getConversation(request.conversationId, { signal: requestController.signal })
        if (requestGeneration !== generation.current) return
        dispatch({ type: 'restore-success', conversationId: latest.conversationId, messages: latest.messages })
        dispatch({
          type: 'send-failure',
          code: 'CONVERSATION_CHANGED',
          error: '对话已有新消息，已更新服务端历史。请确认后重试原消息。',
          pending: request,
        })
        return
      }
      if (requestGeneration !== generation.current) return
      dispatch({
        type: 'send-success',
        conversationId: response.conversationId,
        userMessage: response.userMessage,
        assistantMessage: response.assistantMessage,
        optimisticId: request.optimisticId,
        sentContent: request.content,
      })
    } catch (error) {
      if (requestGeneration !== generation.current || requestController.signal.aborted) return
      dispatch({ type: 'send-failure', error: error.message || '发送失败，请重试。', code: error.code, pending: request })
    } finally {
      if (controller.current === requestController) controller.current = null
      if (requestGeneration === generation.current) sending.current = false
    }
  }, [openConversation, state.conversation.draft, state.conversation.conversationId, state.conversationStatus])

  return { state, setDraft, setReadScrollTop, send, openConversation, newConversation }
}
