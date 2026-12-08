import test from 'node:test'
import assert from 'node:assert/strict'
import { conversationReducer, initialConversationState } from '../src/state/useConversation.js'
import { postConversation } from '../src/services/conversation.js'

const fresh = () => structuredClone(initialConversationState)

test('explicit new chat preserves draft and unavailable session, then GET initialization enables sending', () => {
  const pending = { requestId: 'unchanged', content: '保留待发内容', conversationId: 'conv_missing', optimisticId: 'local-missing' }
  let state = { ...fresh(), conversation: { ...fresh().conversation, conversationId: 'conv_missing', draft: '' },
    conversationStatus: { status: 'restore_error', errorCode: 'CONVERSATION_NOT_FOUND', pendingMessage: pending }, sessions: {} }
  state = conversationReducer(state, { type: 'new-chat' })
  assert.equal(state.conversation.draft, pending.content)
  assert.equal(state.conversationStatus.status, 'idle')
  assert.equal(state.sessions.conv_missing.pending.requestId, pending.requestId)
  state = conversationReducer(state, { type: 'restore-start' })
  assert.equal(state.conversationStatus.status, 'loading')
  state = conversationReducer(state, { type: 'restore-success', conversationId: null, messages: [] })
  assert.equal(state.conversationStatus.status, 'ready')
  assert.equal(state.conversation.draft, pending.content)
  assert.equal(state.conversationStatus.pendingMessage, null)
})
const serverUser = (messageId, content) => ({ messageId, role: 'user', content, createdAt: '2026-12-02T00:00:00.000Z' })
const serverAssistant = messageId => ({ messageId, role: 'assistant', content: 'reply', createdAt: '2026-12-02T00:00:01.000Z' })

test('explicit new chat opens a blank composer without moving the old draft or request', () => {
  const pending = { requestId: 'old', content: 'old message', conversationId: 'conv_old', optimisticId: 'local-old' }
  const state = fresh()
  state.conversation = { ...state.conversation, conversationId: 'conv_old', draft: 'old draft', messages: [serverUser('old-user', 'old history')] }
  state.conversationStatus = { ...state.conversationStatus, pendingMessage: pending }
  const next = conversationReducer(state, { type: 'new-chat', empty: true })
  assert.equal(next.conversation.conversationId, null)
  assert.deepEqual(next.conversation.messages, [])
  assert.equal(next.conversation.draft, '')
  assert.equal(next.conversationStatus.status, 'ready')
  assert.equal(next.conversationStatus.pendingMessage, null)
  assert.equal(next.sessions.conv_old.draft, 'old draft')
  assert.deepEqual(next.sessions.conv_old.pending, pending)
})

test('restore keeps an unconfirmed request pending even when history has identical text', () => {
  const pending = { requestId: 'req-a', content: 'same text', conversationId: 'conv_a', optimisticId: 'local-a' }
  let state = { ...fresh(), conversationStatus: { ...fresh().conversationStatus, pendingMessage: pending }, sessions: { 'conv_a': { draft: '', draftRevision: 0, readScrollTop: 0, pending } } }
  state = conversationReducer(state, { type: 'restore-success', conversationId: 'conv_a', messages: [serverUser('server-a', 'same text')] })
  assert.equal(state.conversationStatus.status, 'confirming')
  assert.equal(state.conversationStatus.pendingMessage.requestId, 'req-a')
  assert.deepEqual(state.conversation.messages.map(message => message.messageId), ['server-a', 'local-a'])
})

test('same content with different stable message IDs remains distinct', () => {
  const state = conversationReducer(fresh(), { type: 'restore-success', conversationId: 'conv_a', messages: [serverUser('m1', 'repeat'), serverUser('m2', 'repeat')] })
  assert.deepEqual(state.conversation.messages.map(message => message.messageId), ['m1', 'm2'])
})

test('success clears the original raw whitespace draft snapshot', () => {
  let state = conversationReducer(fresh(), { type: 'draft', value: '  hello\nworld  ' })
  const snapshot = state.conversation.draft
  const revision = state.conversation.draftRevision
  state = conversationReducer(state, { type: 'send-start', pending: { requestId: 'r1', content: snapshot.trim(), optimisticId: 'local-r1', draftSnapshot: snapshot, draftRevision: revision }, optimistic: { messageId: 'local-r1', role: 'user', content: snapshot.trim() } })
  state = conversationReducer(state, { type: 'send-success', conversationId: 'conv_a', userMessage: serverUser('u1', snapshot.trim()), assistantMessage: serverAssistant('a1'), optimisticId: 'local-r1', draftSnapshot: snapshot, draftRevision: revision, wasFirstTurn: true })
  assert.equal(state.conversation.draft, '')
  assert.deepEqual(state.conversation.messages.map(message => message.messageId), ['u1', 'a1'])
})

test('success preserves a newer draft edited while the request was pending', () => {
  let state = conversationReducer(fresh(), { type: 'draft', value: 'old draft' })
  const snapshot = state.conversation.draft
  const revision = state.conversation.draftRevision
  state = conversationReducer(state, { type: 'send-start', pending: { requestId: 'r1', content: 'old draft', optimisticId: 'local-r1', draftSnapshot: snapshot, draftRevision: revision }, optimistic: { messageId: 'local-r1', role: 'user', content: 'old draft' } })
  state = conversationReducer(state, { type: 'draft', value: 'new draft' })
  state = conversationReducer(state, { type: 'send-success', conversationId: 'conv_a', userMessage: serverUser('u1', 'old draft'), assistantMessage: serverAssistant('a1'), optimisticId: 'local-r1', draftSnapshot: snapshot, draftRevision: revision, wasFirstTurn: true })
  assert.equal(state.conversation.draft, 'new draft')
})

test('failed retry retains the original request and does not duplicate its optimistic bubble', () => {
  const pending = { requestId: 'stable-rid', content: 'original', conversationId: undefined, optimisticId: 'local-rid', draftSnapshot: 'original', draftRevision: 1 }
  let state = conversationReducer(fresh(), { type: 'send-start', pending, optimistic: { messageId: pending.optimisticId, role: 'user', content: pending.content } })
  state = conversationReducer(state, { type: 'send-failure', pending, error: 'network', code: null })
  state = conversationReducer(state, { type: 'send-start', pending, optimistic: { messageId: pending.optimisticId, role: 'user', content: pending.content } })
  assert.equal(state.conversationStatus.pendingMessage.requestId, 'stable-rid')
  assert.equal(state.conversationStatus.pendingMessage.content, 'original')
  assert.equal(state.conversation.messages.filter(message => message.messageId === 'local-rid').length, 1)
})

test('lost receipt recovery posts the exact original request and deduplicates by returned IDs', async () => {
  const previousFetch = globalThis.fetch
  const requests = []
  globalThis.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body))
    return new Response(JSON.stringify({ ok: true, data: { conversationId: 'conv_a', userMessage: serverUser('server-user', 'same text'), assistantMessage: serverAssistant('server-assistant') } }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const pending = { requestId: 'original-rid', content: 'same text', conversationId: 'conv_a', optimisticId: 'local-original', draftSnapshot: 'same text', draftRevision: 2 }
    let state = { ...fresh(), conversationStatus: { ...fresh().conversationStatus, pendingMessage: pending }, sessions: { conv_a: { draft: 'same text', draftRevision: 2, readScrollTop: 0, pending } } }
    state = conversationReducer(state, { type: 'restore-success', conversationId: 'conv_a', messages: [serverUser('server-user', 'same text')] })
    assert.equal(state.conversationStatus.status, 'confirming')
    const response = await postConversation({ requestId: pending.requestId, content: pending.content, conversationId: pending.conversationId })
    state = conversationReducer(state, { type: 'send-success', conversationId: response.conversationId, userMessage: response.userMessage, assistantMessage: response.assistantMessage, optimisticId: pending.optimisticId, draftSnapshot: pending.draftSnapshot, draftRevision: pending.draftRevision })
    assert.deepEqual(requests, [{ requestId: 'original-rid', content: 'same text', conversationId: 'conv_a' }])
    assert.deepEqual(state.conversation.messages.map(message => message.messageId), ['server-user', 'server-assistant'])
    assert.equal(state.conversationStatus.status, 'ready')
    assert.equal(state.conversationStatus.pendingMessage, null)
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('first-turn confirmation omits conversationId and can repeat the same idempotent body', async () => {
  const previousFetch = globalThis.fetch
  const requests = []
  globalThis.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body))
    return new Response(JSON.stringify({ ok: true, data: { conversationId: 'conv_a', userMessage: serverUser('u1', 'first'), assistantMessage: serverAssistant('a1') } }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const original = { requestId: 'first-rid', content: 'first', conversationId: undefined }
    await postConversation(original)
    await postConversation(original)
    assert.deepEqual(requests, [{ requestId: 'first-rid', content: 'first' }, { requestId: 'first-rid', content: 'first' }])
    assert.equal(Object.hasOwn(requests[0], 'conversationId'), false)
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('separate sends with equal text and different request IDs remain separate', () => {
  let state = fresh()
  for (const [requestId, optimisticId, serverId, assistantId] of [['r1', 'local-1', 'u1', 'a1'], ['r2', 'local-2', 'u2', 'a2']]) {
    const pending = { requestId, content: 'repeat', optimisticId, draftSnapshot: 'repeat', draftRevision: 0 }
    state = conversationReducer(state, { type: 'send-start', pending, optimistic: { messageId: optimisticId, role: 'user', content: 'repeat' } })
    state = conversationReducer(state, { type: 'send-success', conversationId: 'conv_a', userMessage: serverUser(serverId, 'repeat'), assistantMessage: serverAssistant(assistantId), optimisticId, draftSnapshot: 'repeat', draftRevision: 0 })
  }
  assert.deepEqual(state.conversation.messages.map(message => message.messageId), ['u1', 'a1', 'u2', 'a2'])
})

test('failed history restore leaves pending request available and blocks completion state', () => {
  const pending = { requestId: 'restore-rid', content: 'keep me', conversationId: 'conv_a', optimisticId: 'local-restore' }
  const state = { ...fresh(), conversationStatus: { ...fresh().conversationStatus, pendingMessage: pending } }
  const failed = conversationReducer(state, { type: 'restore-failure', error: 'temporary failure', code: 'UPSTREAM_ERROR' })
  assert.equal(failed.conversationStatus.status, 'restore_error')
  assert.equal(failed.conversationStatus.pendingMessage.requestId, 'restore-rid')
})

test('starting a send immediately clears the submitted draft while keeping the original request', () => {
  const state = conversationReducer(fresh(), { type: 'draft', value: '我想继续聊' })
  const pending = {requestId:'clear', content:'我想继续聊', draftSnapshot:'我想继续聊', draftRevision:state.conversation.draftRevision}
  const sending = conversationReducer(state, {type:'send-start', pending})
  assert.equal(sending.conversation.draft, '')
  assert.equal(sending.conversationStatus.pendingMessage.content, pending.content)
})


test('switching history does not move a failed request or draft into another conversation', () => {
  const state = fresh()
  const pending = { requestId: 'old-request', content: 'old pending', conversationId: 'conv_old', optimisticId: 'local-old' }
  state.conversation = { ...state.conversation, conversationId: 'conv_old', draft: 'old draft' }
  state.sessions = { conv_old: { draft: 'old draft', draftRevision: 2, readScrollTop: 120, pending } }
  state.conversationStatus = { status: 'send_error', pendingMessage: pending, error: 'failed' }
  const next = conversationReducer(state, { type: 'restore-success', conversationId: 'conv_other', messages: [serverAssistant('other-a')] })
  assert.equal(next.conversation.draft, '')
  assert.equal(next.conversationStatus.pendingMessage, null)
  assert.equal(next.conversationStatus.status, 'ready')
  assert.deepEqual(next.conversation.messages.map(m => m.messageId), ['other-a'])
  assert.deepEqual(next.sessions.conv_old.pending, pending)
  assert.equal(next.sessions.conv_old.draft, 'old draft')
})

test('restoring a known history item recovers only its own draft and reading position', () => {
  const state = fresh()
  state.conversation = { ...state.conversation, conversationId: 'conv_a', draft: 'a draft' }
  state.sessions = { conv_a: { draft: 'a draft' }, conv_b: { draft: 'b draft', readScrollTop: 240, draftRevision: 7, pending: null } }
  const next = conversationReducer(state, { type: 'restore-success', conversationId: 'conv_b', messages: [] })
  assert.equal(next.conversation.draft, 'b draft')
  assert.equal(next.conversation.readScrollTop, 240)
  assert.equal(next.conversation.draftRevision, 7)
})
