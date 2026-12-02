import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createStore } from '../lib/store.mjs'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith('@/')) return nextResolve(specifier, context)
    const path = specifier.slice(2)
    const file = new URL('../' + (path.endsWith('.mjs') ? path : path + '.ts'), import.meta.url)
    return nextResolve(file.href, context)
  },
})

const temp = mkdtempSync(join(tmpdir(), 'kanshan-conversation-test-'))
const dbPath = join(temp, 'test.sqlite')
process.env.KANSHAN_DB_PATH = dbPath
process.env.ZHIHU_ACCESS_SECRET = 'test-secret'
process.env.ZHIHU_ZHIDA_MODEL = 'zhida-fast-1p5'
let handlers
let routeStore
test.before(async () => {
  handlers = await import('../app/api/conversation/route.ts').catch(error => {
    if (error.code === 'ERR_MODULE_NOT_FOUND' && error.url?.endsWith('/api/conversation/route.ts')) return null
    throw error
  })
  ;({ store: routeStore } = await import('../lib/store-instance.mjs'))
})
test.after(async () => {
  // All handlers are awaited by their tests; close the route singleton before removing its database.
  routeStore?.close()
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

function request(body, { cookie, conversationId } = {}) {
  const url = new URL('http://localhost/api/conversation')
  if (conversationId) url.searchParams.set('id', conversationId)
  return new Request(url, {
    method: body ? 'POST' : 'GET',
    headers: { ...(cookie ? { cookie } : {}), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
}

async function sessionCookie() {
  assert.ok(handlers?.GET && handlers?.POST, 'conversation must expose GET and POST')
  const response = await handlers.GET(request())
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  return response.headers.get('set-cookie').split(';')[0]
}

function modelReply(content) {
  return Response.json({ choices: [{ message: { content } }] })
}

async function data(response) {
  const body = await response.json()
  assert.equal(body.ok, true, JSON.stringify(body))
  return body.data
}

test('first message starts a session-owned conversation and follow-up includes both sides of the prior turn', async t => {
  const cookie = await sessionCookie()
  const model = t.mock.method(globalThis, 'fetch', async () => modelReply('那我们从蓝色说起。'))
  const first = await data(await handlers.POST(request({ requestId: 'first', content: '我想聊蓝色。' }, { cookie })))
  assert.ok(first.conversationId)
  assert.equal(first.userMessage.role, 'user')
  assert.equal(first.assistantMessage.role, 'assistant')
  assert.notEqual(first.userMessage.messageId, first.assistantMessage.messageId)
  assert.ok(Number.isFinite(Date.parse(first.assistantMessage.createdAt)))

  const second = await data(await handlers.POST(request({
    conversationId: first.conversationId, requestId: 'second', content: '那深一点的呢？',
  }, { cookie })))
  assert.equal(second.conversationId, first.conversationId)
  const sent = JSON.parse(model.mock.calls[1].arguments[1].body)
  assert.deepEqual(sent.messages.slice(1), [
    { role: 'user', content: '我想聊蓝色。' },
    { role: 'assistant', content: '那我们从蓝色说起。' },
    { role: 'user', content: '那深一点的呢？' },
  ])

  const restored = await data(await handlers.GET(request(null, { cookie, conversationId: first.conversationId })))
  assert.deepEqual(restored.messages, [first.userMessage, first.assistantMessage, second.userMessage, second.assistantMessage])
  const reopened = createStore(dbPath)
  try {
    assert.equal(reopened.listConversationTurns(cookie.split('=')[1], first.conversationId).length, 2)
  } finally {
    reopened.close()
  }
  const otherCookie = await sessionCookie()
  const foreignHistory = await handlers.GET(request(null, { cookie: otherCookie, conversationId: first.conversationId }))
  assert.equal(foreignHistory.status, 404)
  const foreignSend = await handlers.POST(request({
    requestId: 'foreign', conversationId: first.conversationId, content: '我能加入吗？',
  }, { cookie: otherCookie }))
  assert.equal(foreignSend.status, 404)
  assert.equal(model.mock.callCount(), 2)
})

test('retry returns the same message IDs and conflicting reuse returns 409', async t => {
  const cookie = await sessionCookie()
  const model = t.mock.method(globalThis, 'fetch', async () => modelReply('你好，我在。'))
  const input = { requestId: 'retry', content: '你好。' }
  const first = await data(await handlers.POST(request(input, { cookie })))
  assert.deepEqual(await data(await handlers.POST(request(input, { cookie }))), first)
  assert.equal((await handlers.POST(request({ ...input, content: '改个话题。' }, { cookie }))).status, 409)
  assert.equal(model.mock.callCount(), 1)
})

test('an upstream failure leaves no partial turn and the same request can be retried', async t => {
  const cookie = await sessionCookie()
  t.mock.method(globalThis, 'fetch', async () => modelReply('你好。'))
  const first = await data(await handlers.POST(request({ requestId: 'first', content: '你好。' }, { cookie })))
  globalThis.fetch.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }))
  const input = { conversationId: first.conversationId, requestId: 'after-failure', content: '还在吗？' }
  assert.equal((await handlers.POST(request(input, { cookie }))).status, 502)
  assert.equal((await data(await handlers.GET(request(null, { cookie, conversationId: first.conversationId })))).messages.length, 2)
  assert.equal((await data(await handlers.POST(request(input, { cookie })))).assistantMessage.content, '你好。')
})

test('concurrent follow-ups do not commit replies based on stale history', async t => {
  const cookie = await sessionCookie()
  const model = t.mock.method(globalThis, 'fetch', async () => modelReply('你好。'))
  const first = await data(await handlers.POST(request({ requestId: 'first', content: '你好。' }, { cookie })))
  const pending = []
  model.mock.mockImplementation(() => new Promise(resolve => pending.push(resolve)))
  const send = requestId => handlers.POST(request({ conversationId: first.conversationId, requestId, content: requestId }, { cookie }))
  const a = send('a')
  const b = send('b')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(pending.length, 2)
  pending[0](modelReply('先回复 A。'))
  assert.equal((await a).status, 200)
  pending[1](modelReply('这次基于旧上下文。'))
  assert.equal((await b).status, 409)
  const history = await data(await handlers.GET(request(null, { cookie, conversationId: first.conversationId })))
  assert.equal(history.messages.length, 4)
  assert.equal(history.messages.at(-1).content, '先回复 A。')
})
