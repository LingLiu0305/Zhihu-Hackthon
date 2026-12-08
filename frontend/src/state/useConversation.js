import { useCallback, useEffect, useReducer, useRef } from 'react'
import { getConversation, postConversation } from '../services/conversation.js'

const STORAGE_KEY = 'kanshan-v61-server-conversation-v1'
const NEW_SESSION = '__new__'
const makeId = () => globalThis.crypto?.randomUUID?.() || 'req-' + Date.now() + '-' + Math.random().toString(36).slice(2)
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
        sessions[id || NEW_SESSION] = { draft: typeof saved.draft === 'string' ? saved.draft : '', readScrollTop: Number(saved.readScrollTop) || 0, draftRevision: 0 }
      }
      const session = sessions[id || NEW_SESSION] || {}
      return { conversationId: id, sessions, draft: typeof session.draft === 'string' ? session.draft : '', readScrollTop: Number(session.readScrollTop) || 0, draftRevision: Number(session.draftRevision) || 0 }
    }
  } catch { /* ignore damaged local preferences; server remains authoritative for messages */ }
  return { conversationId: null, sessions: {}, draft: '', readScrollTop: 0, draftRevision: 0 }
}

const saved = readSaved()
export const initialConversationState = {
  conversation: {
    conversationId: saved.conversationId,
    harness: null,
    messages: saved.sessions[saved.conversationId || NEW_SESSION]?.pending
      ? [{ messageId: saved.sessions[saved.conversationId || NEW_SESSION].pending.optimisticId, role: 'user', content: saved.sessions[saved.conversationId || NEW_SESSION].pending.content, createdAt: new Date().toISOString(), pending: true }]
      : [],
    draft: saved.draft,
    draftRevision: saved.draftRevision,
    readScrollTop: saved.readScrollTop,
  },
  sessions: saved.sessions,
  conversationStatus: {
    status: 'idle', error: null, errorCode: null,
    pendingMessage: saved.sessions[saved.conversationId || NEW_SESSION]?.pending || null,
  },
  retrieval: { status: 'idle', error: null },
  import: { status: 'idle', error: null },
  memory: { status: 'idle', error: null },
  voice: { status: 'not_connected', error: null },
}

function remember(sessions, conversationId, draft, readScrollTop, draftRevision, pending = undefined) {
  const key = conversationId || NEW_SESSION
  const previous = sessions[key] || {}
  return { ...sessions, [key]: { draft, readScrollTop, draftRevision, pending: pending === undefined ? previous.pending || null : pending } }
}

export function conversationReducer(state, action) {
  const key = state.conversation.conversationId || NEW_SESSION
  switch (action.type) {
    case 'draft': {
      const draftRevision = state.conversation.draftRevision + 1
      return {
        ...state,
        conversation: { ...state.conversation, draft: action.value, draftRevision },
        sessions: remember(state.sessions, key === NEW_SESSION ? null : key, action.value, state.conversation.readScrollTop, draftRevision),
      }
    }
    case 'harness':
      if (state.conversation.conversationId !== action.conversationId ||
        (state.conversation.harness?.revision ?? 0) > action.harness.revision) return state
      return { ...state, conversation: { ...state.conversation, harness: action.harness } }
    case 'scroll': return {
      ...state,
      conversation: { ...state.conversation, readScrollTop: action.value },
      sessions: remember(state.sessions, key === NEW_SESSION ? null : key, state.conversation.draft, action.value, state.conversation.draftRevision),
    }
    case 'restore-start': return { ...state, conversationStatus: { ...state.conversationStatus, status: 'loading', error: null, errorCode: null } }
    case 'restore-success': {
      const serverMessages = dedupeMessages(action.messages)
      const previousSessionKey = state.conversation.conversationId || NEW_SESSION
      const sameSession = (action.conversationId || NEW_SESSION) === previousSessionKey
      const nextSession = state.sessions[action.conversationId || NEW_SESSION] || (sameSession ? {
        draft: state.conversation.draft, readScrollTop: state.conversation.readScrollTop, draftRevision: state.conversation.draftRevision,
      } : { draft: '', readScrollTop: 0, draftRevision: 0 })
      const pending = nextSession.pending || (sameSession ? state.conversationStatus.pendingMessage : null)
      // History has no requestId relation. Keep the pending bubble until the original request is idempotently confirmed.
      const messages = pending && !serverMessages.some(message => message.messageId === pending.optimisticId)
        ? [...serverMessages, { messageId: pending.optimisticId, role: 'user', content: pending.content, createdAt: new Date().toISOString(), pending: true }]
        : serverMessages
      const sessions = remember(state.sessions, action.conversationId, nextSession.draft, nextSession.readScrollTop, nextSession.draftRevision || 0, pending)
      return {
        ...state,
        conversation: { conversationId: action.conversationId, harness: action.harness, messages, draft: nextSession.draft, draftRevision: nextSession.draftRevision || 0, readScrollTop: nextSession.readScrollTop },
        sessions,
        conversationStatus: pending
          ? { status: action.confirmPending === false ? 'send_error' : 'confirming', error: action.confirmPending === false ? action.error || '\u4e0a\u4e00\u6761\u6d88\u606f\u5c1a\u672a\u786e\u8ba4\uff0c\u53ef\u7528\u539f\u8bf7\u6c42\u91cd\u8bd5\u3002' : null, errorCode: action.code || null, pendingMessage: pending }
          : { status: 'ready', error: null, errorCode: null, pendingMessage: null },
      }
    }
    case 'restore-failure': return { ...state, conversationStatus: { ...state.conversationStatus, status: 'restore_error', error: action.error, errorCode: action.code || null } }
    case 'new-chat': {
      const draft = action.empty ? '' : state.conversation.draft || state.conversationStatus.pendingMessage?.content || ''
      const sessions = {
        ...state.sessions,
        [key]: { ...state.sessions[key], draft: state.conversation.draft, draftRevision: state.conversation.draftRevision, readScrollTop: state.conversation.readScrollTop, pending: state.conversationStatus.pendingMessage || state.sessions[key]?.pending || null },
        [NEW_SESSION]: { draft, draftRevision: state.conversation.draftRevision, readScrollTop: 0, pending: null },
      }
      const next = sessions[NEW_SESSION]
      return {
        ...state,
        conversation: { conversationId: null, harness: null, messages: [], draft: next.draft, draftRevision: next.draftRevision, readScrollTop: next.readScrollTop },
        sessions,
        conversationStatus: { status: action.empty ? 'ready' : 'idle', error: null, errorCode: null, pendingMessage: null },
      }
    }
    case 'send-preview':
      return state.conversationStatus.pendingMessage?.requestId === action.requestId
        ? { ...state, conversationStatus: { ...state.conversationStatus, partial: action.text } } : state
    case 'send-start': {
      const withoutPreviousPending = action.replaceMessageId
        ? state.conversation.messages.filter(message => message.messageId !== action.replaceMessageId)
        : state.conversation.messages
      const messages = action.optimistic && !withoutPreviousPending.some(message => message.messageId === action.optimistic.messageId)
        ? [...withoutPreviousPending, action.optimistic]
        : withoutPreviousPending
      const clear = action.pending?.draftRevision === state.conversation.draftRevision &&
        action.pending?.draftSnapshot === state.conversation.draft && Boolean(state.conversation.draft)
      const draft = clear ? '' : state.conversation.draft
      const draftRevision = state.conversation.draftRevision + Number(clear)
      return {
        ...state,
        conversation: { ...state.conversation, messages, draft, draftRevision },
        sessions: remember(state.sessions, key === NEW_SESSION ? null : key, draft, state.conversation.readScrollTop, draftRevision, action.pending),
        conversationStatus: { status: 'sending', error: null, errorCode: null, pendingMessage: action.pending },
      }
    }
    case 'send-success': {
      const messages = state.conversation.messages.filter(message => message.messageId !== action.optimisticId)
      const addOnce = (list, message) => list.some(item => item.messageId === message.messageId) ? list : [...list, message]
      let nextMessages = addOnce(messages, action.userMessage)
      nextMessages = addOnce(nextMessages, action.assistantMessage)
      const matchesDraftSnapshot = state.conversation.draftRevision === action.draftRevision && state.conversation.draft === action.draftSnapshot
      const draft = matchesDraftSnapshot ? '' : state.conversation.draft
      const draftRevision = matchesDraftSnapshot ? state.conversation.draftRevision + 1 : state.conversation.draftRevision
      const sessions = remember(state.sessions, action.conversationId, draft, state.conversation.readScrollTop, draftRevision, null)
      // A first-turn request migrates from __new__; clear its persisted pending marker to avoid a ghost bubble on later restore.
      if (action.wasFirstTurn && sessions[NEW_SESSION]) sessions[NEW_SESSION] = { ...sessions[NEW_SESSION], pending: null }
      return {
        ...state,
        conversation: { ...state.conversation, conversationId: action.conversationId, harness: action.harness, messages: nextMessages, draft, draftRevision },
        sessions,
        conversationStatus: { status: 'ready', error: null, errorCode: null, pendingMessage: null },
      }
    }
    case 'send-failure': return {
      ...state,
      sessions: remember(state.sessions, key === NEW_SESSION ? null : key, state.conversation.draft, state.conversation.readScrollTop, state.conversation.draftRevision, action.pending),
      conversationStatus: { status: 'send_error', error: action.error, errorCode: action.code || null, pendingMessage: action.pending },
    }
    default: return state
  }
}

export function useConversation(startFresh = false) {
  const [state, dispatch] = useReducer(conversationReducer, initialConversationState,
    initial => startFresh ? conversationReducer(initial, { type: 'new-chat', empty: true }) : initial)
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

  const openConversation = useCallback(async (force = false, targetId = state.conversation.conversationId) => {
    if (restorePromise.current || (!force && ['ready', 'sending', 'confirming'].includes(state.conversationStatus.status))) return
    restorePromise.current = true
    const requestGeneration = generation.current
    const conversationId = targetId
    const requestController = new AbortController()
    controller.current?.abort()
    controller.current = requestController
    dispatch({ type: 'restore-start' })
    try {
      const data = await getConversation(conversationId, { signal: requestController.signal })
      if (requestGeneration !== generation.current) return
      const sessionKey = conversationId || NEW_SESSION
      const pending = state.sessions[sessionKey]?.pending ||
        (conversationId === state.conversation.conversationId ? state.conversationStatus.pendingMessage : null)
      dispatch({ type: 'restore-success', conversationId: data.conversationId, messages: data.messages, harness: data.harness })
      if (!pending) return
      await sendRequest(pending, requestGeneration, requestController, true)
    } catch (error) {
      if (requestGeneration !== generation.current || requestController.signal.aborted) return
      dispatch({ type: 'restore-failure', error: error.message || '\u6062\u590d\u5bf9\u8bdd\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5\u3002', code: error.code })
    } finally {
      if (controller.current === requestController) controller.current = null
      if (requestGeneration === generation.current) restorePromise.current = false
    }
  }, [state.conversation.conversationId, state.conversationStatus.pendingMessage, state.conversationStatus.status, state.sessions])

  const sendRequest = useCallback(async (pending, requestGeneration, requestController, confirming = false) => {
    if (sending.current) return
    sending.current = true
    controller.current = requestController
    if (!confirming) dispatch({ type: 'send-start', pending, replaceMessageId: pending.replaceMessageId, optimistic: {
      messageId: pending.optimisticId, role: 'user', content: pending.content, createdAt: new Date().toISOString(), pending: true,
    } })
    try {
      const response = await postConversation({ requestId: pending.requestId, content: pending.content, conversationId: pending.conversationId, signal: requestController.signal,
        onPreview: confirming ? undefined : text => {
          if (requestGeneration === generation.current && !requestController.signal.aborted) {
            dispatch({ type: 'send-preview', requestId: pending.requestId, text })
          }
        } })
      if (requestGeneration !== generation.current) return
      dispatch({
        type: 'send-success', conversationId: response.conversationId, harness: response.harness,
        userMessage: response.userMessage, assistantMessage: response.assistantMessage,
        optimisticId: pending.optimisticId, draftSnapshot: pending.draftSnapshot, draftRevision: pending.draftRevision,
        wasFirstTurn: !pending.conversationId,
      })
    } catch (error) {
      if (requestGeneration !== generation.current || requestController.signal.aborted) return
      if (error.code === 'CONVERSATION_CHANGED' && pending.conversationId) {
        try {
          const latest = await getConversation(pending.conversationId, { signal: requestController.signal })
          if (requestGeneration !== generation.current) return
          dispatch({ type: 'restore-success', conversationId: latest.conversationId, messages: latest.messages, harness: latest.harness, confirmPending: false, error: '\u5bf9\u8bdd\u5386\u53f2\u5df2\u5237\u65b0\uff0c\u8bf7\u786e\u8ba4\u540e\u91cd\u8bd5\u539f\u6d88\u606f\u3002', code: error.code })
        } catch (refreshError) {
          if (requestGeneration !== generation.current || requestController.signal.aborted) return
          dispatch({ type: 'send-failure', error: '\u5237\u65b0\u5bf9\u8bdd\u5386\u53f2\u5931\u8d25\uff1a' + refreshError.message, code: refreshError.code, pending })
          return
        }
      }
      dispatch({ type: 'send-failure', error: error.message || '\u53d1\u9001\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5\u3002', code: error.code, pending })
    } finally {
      if (requestGeneration === generation.current) sending.current = false
      if (controller.current === requestController) controller.current = null
    }
  }, [])

  const newConversation = useCallback((empty = false) => {
    generation.current += 1
    controller.current?.abort()
    controller.current = null
    restorePromise.current = false
    sending.current = false
    dispatch({ type: 'new-chat', empty })
  }, [])

  const send = useCallback(async (content, retry = false) => {
    const text = retry ? state.conversationStatus.pendingMessage?.content : (content ?? state.conversation.draft).trim()
    if (!text || sending.current || ['loading', 'confirming'].includes(state.conversationStatus.status)) return
    if (state.conversationStatus.status === 'restore_error') return
    if (state.conversationStatus.status === 'idle') {
      await openConversation()
      return
    }
    const previous = state.conversationStatus.pendingMessage
    const usePrevious = retry && !!previous
    const draftSnapshot = content === undefined ? state.conversation.draft : null
    const draftRevision = state.conversation.draftRevision
    const request = usePrevious && previous ? previous : {
      requestId: makeId(), content: text, conversationId: state.conversation.conversationId || undefined,
      optimisticId: 'local-' + makeId(), draftSnapshot, draftRevision, replaceMessageId: previous?.optimisticId || null,
    }
    const requestGeneration = generation.current
    const requestController = new AbortController()
    controller.current?.abort()
    controller.current = requestController
    await sendRequest(request, requestGeneration, requestController)
  }, [openConversation, sendRequest, state.conversation.draft, state.conversation.draftRevision, state.conversation.conversationId, state.conversationStatus])

  const setHarness = useCallback((conversationId, harness) => dispatch({ type: 'harness', conversationId, harness }), [])
  return { state, setHarness, setDraft, setReadScrollTop, send, openConversation, newConversation }
}
