import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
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
process.env.KANSHAN_CARD_MODEL_API_KEY = 'test-model-key'
process.env.KANSHAN_CARD_MODEL_BASE_URL = 'https://agent-model.example/v1'
process.env.KANSHAN_CARD_MODEL_ID = 'test-model'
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

test('Agent looks up external knowledge and persists only citations from the search response', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const cookie = await sessionCookie()
  const sourceUrl = 'https://www.zhihu.com/question/42/answer/81'
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).includes('zhihu_search')) {
      assert.equal(new URL(url).searchParams.get('Query'), '学习 主动回忆')
      return Response.json({ Code: 0, Data: { Items: [
        { Title: '主动回忆的经验', Url: sourceUrl, ContentText: '闭卷回忆，再核对原文。' },
      ] } })
    }
    const { messages } = JSON.parse(options.body)
    if (messages[0].content.includes('提取长期记忆')) return modelReply('{"memories":[]}')
    if (messages[0].content.includes('检索决策')) {
      return modelReply(JSON.stringify({ query: '学习 主动回忆', memories: [] }))
    }
    assert.match(JSON.stringify(messages), /闭卷回忆/)
    return modelReply(JSON.stringify({ answer: '可以先试闭卷回忆。', sourceNumbers: [1, 99] }))
  })

  const reply = await data(await handlers.POST(request({ requestId: 'agent-source', content: '如何提高学习效率？' }, { cookie })))
  assert.deepEqual(reply.assistantMessage.sources.map(source => source.url), [sourceUrl])
  assert.equal(reply.assistantMessage.content, "可以先试闭卷回忆。")
  const restored = await data(await handlers.GET(request(null, { cookie, conversationId: reply.conversationId })))
  assert.deepEqual(restored.messages[1].sources, reply.assistantMessage.sources)
})

test('Agent persists user-stated memory and reuses it across conversations with the same cookie', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const a = await sessionCookie()
  const b = await sessionCookie()
  const evidence = '25分钟对我来说太长了'
  const plans = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    const input = JSON.parse(messages[1].content)
    if (messages[0].content.includes('检索决策')) {
      plans.push(input)
      return modelReply(JSON.stringify({ query: null, memoryNumbers: input.content.startsWith('要考试') ? [1] : [] }))
    }
    if (messages[0].content.includes('提取长期记忆')) {
      return modelReply(JSON.stringify({
        memories: input.content.includes(evidence) ? [
          { type: 'feedback', topic: '学习效率', key: '专注时长', evidence },
          { type: 'preference', topic: '运动', key: '偏好', evidence: '我喜欢游泳' },
        ] : [],
      }))
    }
    if (input.content.startsWith('要考试') && input.memories.length) {
      return modelReply(JSON.stringify({ answer: '可以先试一段短于25分钟的复习。', sourceNumbers: [] }))
    }
    return modelReply(JSON.stringify({ answer: '我们可以试一个小步骤。', sourceNumbers: [] }))
  })

  const first = await data(await handlers.POST(request({ requestId: 'memory', content: `我试过番茄工作法，${evidence}。` }, { cookie: a })))
  const reopened = createStore(dbPath)
  try {
    const memories = reopened.listAgentMemories(a.split('=')[1])
    assert.equal(memories.length, 1)
    assert.equal(memories[0].content, evidence)
    assert.equal(memories[0].sourceMessageId, first.userMessage.messageId)
  } finally {
    reopened.close()
  }
  for (const cookie of [a, b]) {
    const fresh = await data(await handlers.POST(request({ requestId: 'exam', content: '要考试了，帮我做个复习计划。' }, { cookie })))
    assert.notEqual(fresh.conversationId, first.conversationId)
    assert.equal(fresh.assistantMessage.content.includes('短于25分钟'), cookie === a)
  }
  assert.deepEqual(plans.at(-1).memories, [])
})

test('Agent rolls older turns into a summary while preserving the complete conversation', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const cookie = await sessionCookie()
  let summaryCalls = 0
  let lastInput
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    const input = JSON.parse(messages[1].content)
    if (messages[0].content.includes('提取长期记忆')) return modelReply('{"memories":[]}')
    if (messages[0].content.includes('滚动摘要')) {
      summaryCalls++
      assert.equal(input.messages.length, 8)
      return modelReply(JSON.stringify({
        goal: '准备蓝色手账', discussed: '', attempts: '', feedback: '', openQuestions: '', nextSteps: '',
      }))
    }
    if (messages[0].content.includes('检索决策')) {
      return modelReply(JSON.stringify({ query: null, memoryNumbers: [], memories: [] }))
    }
    lastInput = input
    return modelReply(JSON.stringify({ answer: '收到。', sourceNumbers: [] }))
  })
  let conversationId
  for (let index = 1; index <= 9; index++) {
    const turn = await data(await handlers.POST(request({
      requestId: `summary-${index}`, content: `第 ${index} 轮，蓝色手账。`, conversationId,
    }, { cookie })))
    conversationId = turn.conversationId
  }
  assert.equal(summaryCalls, 1)
  assert.equal(lastInput.summary.goal, '准备蓝色手账')
  assert.equal(lastInput.context.length, 10)
  assert.equal((await data(await handlers.GET(request(null, { cookie, conversationId })))).messages.length, 18)
})

test('Agent retains successful replies when search or memory writes fail', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const cookie = await sessionCookie()
  const warn = t.mock.method(console, 'warn', () => {})
  t.mock.method(routeStore, 'saveAgentMemories', () => { throw new Error('sqlite unavailable') })
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).includes('zhihu_search')) return new Response(null, { status: 503 })
    const { messages } = JSON.parse(options.body)
    if (messages[0].content.includes('提取长期记忆')) return modelReply('{"memories":[]}')
    if (messages[0].content.includes('检索决策')) {
      return modelReply(JSON.stringify({ query: '复习计划', memories: [] }))
    }
    return modelReply(JSON.stringify({ answer: '一般可先做自测。https://www.zhihu.com/question/999', sourceNumbers: [1] }))
  })
  const turn = await data(await handlers.POST(request({ requestId: 'degraded', content: '怎么复习？' }, { cookie })))
  assert.deepEqual(turn.assistantMessage.sources, [])
  assert.match(turn.assistantMessage.content, /检索暂时不可用/)
  assert.doesNotMatch(turn.assistantMessage.content, /zhihu\.com/)
  assert.equal(warn.mock.callCount(), 1)
  assert.equal((await data(await handlers.GET(request(null, { cookie, conversationId: turn.conversationId })))).messages.length, 2)
})

test('Agent allows scoped correction and clearing of long-term memories', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const cookie = await sessionCookie()
  const other = await sessionCookie()
  const memoryRoute = await import('../app/api/conversation/memory/route.ts')
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    const input = JSON.parse(messages[1].content)
    if (messages[0].content.includes('检索决策')) return modelReply('{"query":null,"memoryNumbers":[]}')
    if (messages[0].content.includes('提取长期记忆')) {
      return modelReply(JSON.stringify({ memories: [
        { type: 'feedback', topic: '学习', key: '专注', evidence: input.content,
          ...(input.content.includes('30分钟') && input.memories.length ? { replacesNumber: 1 } : {}) },
      ] }))
    }
    return modelReply(JSON.stringify({ answer: '收到。', sourceNumbers: [] }))
  })
  for (const [requestId, content] of [
    ['old', '番茄工作法25分钟对我太长。'],
    ['new', '我现在可以专注30分钟了。'],
    ['repeat', '我现在可以专注30分钟了。'],
  ]) await data(await handlers.POST(request({ requestId, content }, { cookie })))
  const req = (method, value) => new Request('http://localhost/api/conversation/memory', {
    method, headers: { cookie: value },
  })
  const list = await data(memoryRoute.GET(req('GET', cookie)))
  assert.equal(list.memories.length, 1)
  assert.equal(list.memories[0].content, '我现在可以专注30分钟了。')
  assert.equal((await data(memoryRoute.DELETE(req('DELETE', other)))).deleted, 0)
  assert.equal((await data(memoryRoute.DELETE(req('DELETE', cookie)))).deleted, 1)
  assert.deepEqual((await data(memoryRoute.GET(req('GET', cookie)))).memories, [])
})

test('Agent model timeout keeps a retryable pending user message without exposing a partial turn', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const cookie = await sessionCookie()
  const model = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    if (messages[0].content.includes('检索决策')) return modelReply('{"query":null,"memoryNumbers":[]}')
    if (messages[0].content.includes('提取长期记忆')) return modelReply('{"memories":[]}')
    return modelReply('{"answer":"现在可以继续聊。","sourceNumbers":[]}')
  })
  const first = await data(await handlers.POST(request({ requestId: 'seed', content: '你好' }, { cookie })))
  const body = { requestId: 'timeout', conversationId: first.conversationId, content: '我们继续聊。' }
  model.mock.mockImplementationOnce(async () => { throw new DOMException('timed out', 'TimeoutError') })
  const timedOut = await handlers.POST(request(body, { cookie }))
  assert.equal(timedOut.status, 504)
  assert.equal((await timedOut.json()).error.code, 'RETRIEVE_FAILED')
  const historyRequest = () => request(null, { cookie, conversationId: first.conversationId })
  assert.equal((await data(await handlers.GET(historyRequest()))).messages.length, 2)
  assert.equal((await handlers.POST(request({ ...body, content: '不同内容' }, { cookie }))).status, 409)
  const retried = await data(await handlers.POST(request(body, { cookie })))
  assert.equal((await data(await handlers.GET(historyRequest()))).messages.at(-1).messageId, retried.assistantMessage.messageId)
})

test('Agent diagnostics require an explicit header and are excluded in production', async t => {
  const oldMode = process.env.NODE_ENV
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => {
    delete process.env.KANSHAN_AGENT_ENABLED
    if (oldMode === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = oldMode
  })
  const cookie = await sessionCookie()
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    if (messages[0].content.includes('检索决策')) return modelReply('{"query":null,"memoryNumbers":[]}')
    return modelReply('{"answer":"你好。","sourceNumbers":[]}')
  })
  for (const mode of ['development', 'production']) {
    process.env.NODE_ENV = mode
    const req = request({ requestId: mode, content: '你好' }, { cookie })
    req.headers.set('X-Kanshan-Agent-Debug', '1')
    const result = await data(await handlers.POST(req))
    if (mode === 'production') assert.equal(result.debug, undefined)
    else {
      assert.equal(result.debug.retrieval, 'skipped')
      assert.equal(result.debug.memoryUpdateFailed, false)
      assert.notEqual(result.debug.userLabel, cookie.split('=')[1])
    }
  }
})

test('Agent returns and restores a compact plan card and includes its steps in follow-up context', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const cookie = await sessionCookie()
  const plan = {
    title: '考前复习计划', timing: '每天 40 分钟', followUp: '你考哪门科目？',
    sections: [
      { title: '每日安排', steps: [{ label: '闭卷回忆', detail: '先写出三个知识点。' }, { label: '核对', detail: '标出遗漏和错题。' }] },
    ],
  }
  let answerContext
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    if (messages[0].content.includes('检索决策')) return modelReply('{"query":null,"memoryNumbers":[]}')
    if (messages[0].content.includes('提取长期记忆')) return modelReply('{"memories":[]}')
    answerContext = JSON.parse(messages[1].content).context
    return modelReply(JSON.stringify({ answer: '从这套节奏开始。', sourceNumbers: [], plan }))
  })
  const first = await data(await handlers.POST(request({ requestId: 'card', content: '排一个复习计划。' }, { cookie })))
  assert.deepEqual(first.assistantMessage.plan, plan)
  assert.equal(first.assistantMessage.content, '从这套节奏开始。')
  const restored = await data(await handlers.GET(request(null, { cookie, conversationId: first.conversationId })))
  assert.deepEqual(restored.messages[1].plan, plan)
  await data(await handlers.POST(request({ requestId: 'card-details', content: '第二步怎么做？', conversationId: first.conversationId }, { cookie })))
  assert.match(answerContext.at(-1).content, /标出遗漏和错题/)
})

test('starting a practice from a saved chat plan is idempotent and scoped to its owner', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const cookie = await sessionCookie()
  const other = await sessionCookie()
  const routes = await import('../app/api/conversation/practice/route.ts')
  const plan = { title: '复习错题', timing: '每天20分钟', followUp: '', sections: [
    { title: '每天', steps: [{ label: '回忆', detail: '先复述昨天的三个知识点。' }] },
  ] }
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    if (messages[0].content.includes('检索决策')) return modelReply('{"query":null,"memoryNumbers":[]}')
    if (messages[0].content.includes('提取长期记忆')) return modelReply('{"memories":[]}')
    return modelReply(JSON.stringify({ answer: '可以开始了。', sourceNumbers: [], plan }))
  })
  const turn = await data(await handlers.POST(request({ requestId: 'practice-plan', content: '帮我列一个复习计划。' }, { cookie })))
  const body = { conversationId: turn.conversationId, messageId: turn.assistantMessage.messageId, firstAction: '闭卷写出两个知识点。', title: '客户端标题' }
  const req = (method, identity, value, query = '') => new Request('http://localhost/api/conversation/practice' + query, {
    method, headers: { cookie: identity, 'Content-Type': 'application/json' }, body: value && JSON.stringify(value),
  })
  assert.equal((await routes.POST(req('POST', other, body))).status, 404)
  const started = await data(await routes.POST(req('POST', cookie, body)))
  assert.equal(started.practice.title, plan.title)
  assert.equal(started.practice.firstAction, body.firstAction)
  assert.equal((await data(await routes.POST(req('POST', cookie, body)))).practice.id, started.practice.id)
  assert.equal((await data(routes.GET(req('GET', cookie)))).practices.length, 1)
  assert.deepEqual((await data(routes.GET(req('GET', other)))).practices, [])
  const query = `?id=${started.practice.id}`
  assert.equal(routes.GET(req('GET', other, null, query)).status, 404)
  const feedback = { id: started.practice.id, feedback: '顺利写出了两条。' }
  assert.equal((await routes.PATCH(req('PATCH', other, feedback))).status, 404)
  await data(await routes.PATCH(req('PATCH', cookie, feedback)))
  assert.equal((await data(routes.GET(req('GET', cookie, null, query)))).practice.feedback, feedback.feedback)
  const reopened = createStore(dbPath)
  try {
    assert.equal(reopened.getConversationPractice(cookie.split('=')[1], started.practice.id).feedback, feedback.feedback)
  } finally { reopened.close() }
})

test('practice feedback is reviewed, confirmed into a single private journal entry, and protected from stale edits', async t => {
  const cookie = await sessionCookie()
  const foreign = await sessionCookie()
  const sessionId = cookie.split('=')[1]
  const practiceRoutes = await import('../app/api/conversation/practice/route.ts')
  const reviews = await import('../app/api/conversation/practice/review/route.ts')
  const journal = await import('../app/api/journal/route.ts')
  const conversationId = 'conv_practice_review'
  const messageId = 'review-message'
  routeStore.appendConversationTurn({ sessionId, previousMessageId: null, turn: {
    conversationId, requestId: 'review-seed', startsConversation: true,
    userMessage: { messageId: 'review-user', role: 'user', content: '我想复习。' },
    assistantMessage: { messageId, role: 'assistant', content: '先试闭卷回忆。' },
  } })
  const make = (path, method, value, identity = cookie) => new Request('http://localhost/api/' + path, {
    method, headers: { cookie: identity, 'Content-Type': 'application/json' },
    body: value && JSON.stringify(value),
  })
  const requestPractice = (method, body) => make('conversation/practice', method, body)
  const reviewRequest = (method, body, identity) => make('conversation/practice/review', method, body, identity)
  const { practice } = await data(await practiceRoutes.POST(requestPractice('POST', {
    conversationId, messageId, title: '闭卷复习', firstAction: '默写三个要点。',
  })))
  const { id } = practice
  const model = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    assert.match(messages[1].content, /只记住两个要点/)
    assert.match(messages[1].content, /默写三个要点/)
    return modelReply('{"analysis":"闭卷回忆找到了遗漏。","next":"补写遗漏的一个要点。"}')
  })
  assert.equal((await reviews.POST(reviewRequest('POST', { id }))).status, 409)
  await data(await practiceRoutes.PATCH(requestPractice('PATCH', { id, feedback: '只记住两个要点。' })))
  assert.equal((await reviews.POST(reviewRequest('POST', { id }, foreign))).status, 404)
  const reviewed = await data(await reviews.POST(reviewRequest('POST', { id })))
  assert.equal(reviewed.practice.review.next, '补写遗漏的一个要点。')
  assert.deepEqual((await data(await reviews.POST(reviewRequest('POST', { id })))).practice.review, reviewed.practice.review)
  assert.equal(model.mock.callCount(), 1)
  assert.deepEqual((await data(await journal.GET(make('journal', 'GET')))).history, [])
  const edits = { id, feedbackRevision: reviewed.practice.feedbackRevision, analysis: '已经找到没记住的部分。', next: '明天重写遗漏的要点。' }
  assert.equal((await reviews.PUT(reviewRequest('PUT', edits, foreign))).status, 404)
  const first = await data(await reviews.PUT(reviewRequest('PUT', edits)))
  const duplicate = await data(await reviews.PUT(reviewRequest('PUT', edits)))
  assert.deepEqual(first.entry, duplicate.entry)
  const { history } = await data(await journal.GET(make('journal', 'GET')))
  assert.equal(history.length, 1)
  assert.equal(history[0].next, edits.next)
  assert.equal(history[0].tried, '只记住两个要点。')
  assert.equal(history[0].practiceId, id)
  assert.deepEqual((await data(await journal.GET(make('journal', 'GET', null, foreign)))).history, [])
  await data(await practiceRoutes.PATCH(requestPractice('PATCH', { id, feedback: '第二次三个都写对了。' })))
  assert.equal((await reviews.PUT(reviewRequest('PUT', edits))).status, 409)
  assert.equal((await data(await journal.GET(make('journal', 'GET')))).history[0].tried, '只记住两个要点。')
})

test('practice exploration reuses the worker queue and persists only used knowledge card sources', async t => {
  const cookie = await sessionCookie()
  const other = await sessionCookie()
  const sessionId = cookie.split('=')[1]
  const practices = await import('../app/api/conversation/practice/route.ts')
  const exploration = await import('../app/api/conversation/practice/explore/route.ts')
  const reviews = await import('../app/api/conversation/practice/review/route.ts')
  const journal = await import('../app/api/journal/route.ts')
  const conversationId = 'conv_exploration_practice'
  const messageId = 'exploration-practice-message'
  routeStore.appendConversationTurn({ sessionId, previousMessageId: null, turn: {
    conversationId, requestId: 'exploration-practice-seed', startsConversation: true,
    userMessage: { messageId: 'exploration-practice-user', role: 'user', content: '想试试主动回忆。' },
    assistantMessage: { messageId, role: 'assistant', content: '先闭卷写要点。' },
  } })
  const make = (path, method, value, identity = cookie) => new Request('http://localhost/api/' + path, {
    method, headers: { cookie: identity, 'Content-Type': 'application/json' }, body: value && JSON.stringify(value),
  })
  const prefix = 'conversation/practice'
  const { practice } = await data(await practices.POST(make(prefix, 'POST', {
    conversationId, messageId, title: '主动回忆', firstAction: '默写三个要点。',
  })))
  const { id } = practice
  await data(await practices.PATCH(make(prefix, 'PATCH', { id, feedback: '我只记住了两个要点。' })))
  const explore = (method, body, identity) => make(prefix + '/explore', method, { id, ...body }, identity)
  assert.equal((await exploration.POST(explore('POST', { topic: '主动回忆 复习' }, other))).status, 404)
  const started = await data(await exploration.POST(explore('POST', { topic: '主动回忆 复习' })))
  const repeated = await data(await exploration.POST(explore('POST', { topic: '主动回忆 复习' })))
  assert.equal(repeated.practice.exploreId, started.practice.exploreId)
  const exploreId = started.practice.exploreId
  const queued = routeStore.getExploration(sessionId, exploreId)
  assert.equal(queued.status, 'exploring')
  assert.equal(queued.goal.question, '主动回忆 复习')
  assert.doesNotMatch(JSON.stringify(queued.goal), /只记住|默写三个/)

  const cards = [
    { id: 'used', title: '主动回忆练习', summary: '先闭卷回忆，再核对遗漏。', condition: '有笔记', reason: '便于自检', sourceUrl: 'https://www.zhihu.com/question/42/answer/81', demo: false },
    { id: 'unused', title: '间隔安排', summary: '间隔两天再复习。', condition: '', reason: '', sourceUrl: 'https://zhuanlan.zhihu.com/p/456', demo: false },
  ]
  const leased = routeStore.claimNext()
  assert.equal(leased.id, exploreId)
  assert.equal(routeStore.finishExploration({ id: exploreId, leaseToken: leased.leaseToken, cards, cardMode: 'model' }), true)
  assert.equal((await exploration.PUT(explore('PUT', { exploreId, selectedCardIds: ['outside'] }))).status, 400)
  const unrelated = routeStore.createExploration({ sessionId, goal: { question: '别的目标', intent: '独立探索' } }).record
  assert.equal((await exploration.PUT(explore('PUT', { exploreId: unrelated.id, selectedCardIds: [] }))).status, 400)
  const picked = await data(await exploration.PUT(explore('PUT', { exploreId, selectedCardIds: ['used', 'unused'] })))
  assert.deepEqual(new Set(picked.practice.selectedCardIds), new Set(['used', 'unused']))

  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    assert.match(messages[1].content, /核对遗漏/)
    return modelReply('{"analysis":"回忆找出了一个遗漏。","next":"先复述，再用笔记核对。","usedCardIds":["used","outside"]}')
  })
  const review = await data(await reviews.POST(make(prefix + '/review', 'POST', { id })))
  assert.deepEqual(review.practice.review.sources.map(source => source.url), [cards[0].sourceUrl])
  const { entry } = await data(await reviews.PUT(make(prefix + '/review', 'PUT', {
    id, feedbackRevision: review.practice.feedbackRevision, analysis: '已找到一个遗漏。', next: '用笔记核对。',
    sources: [{ title: '伪造来源', url: 'https://www.zhihu.com/question/999' }],
  })))
  assert.deepEqual(entry.sources, review.practice.review.sources)
  assert.deepEqual((await data(await journal.GET(make('journal', 'GET')))).history[0].sources, entry.sources)
  const cleared = await data(await exploration.PUT(explore('PUT', { exploreId, selectedCardIds: [] })))
  assert.equal(cleared.practice.review, null)
  assert.notEqual(cleared.practice.feedbackRevision, review.practice.feedbackRevision)
})

test('a confirmed journal starts one linked round, keeps the previous snapshot and supplies it to review', async t => {
  const cookie = await sessionCookie()
  const foreign = await sessionCookie()
  const sessionId = cookie.split('=')[1]
  const routes = await import('../app/api/conversation/practice/route.ts')
  const reviews = await import('../app/api/conversation/practice/review/route.ts')
  const journal = await import('../app/api/journal/route.ts')
  const conversationId = 'conv_followup'
  const messageId = 'followup-assistant'
  routeStore.appendConversationTurn({ sessionId, previousMessageId: null, turn: {
    conversationId, requestId: 'followup-seed', startsConversation: true,
    userMessage: { messageId: 'followup-user', role: 'user', content: '想整理书桌。' },
    assistantMessage: { messageId, role: 'assistant', content: '先收起三件不常用物品。' },
  } })
  const make = (path, method, body, identity = cookie) => new Request('http://localhost/api/' + path, {
    method, headers: { cookie: identity, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
  })
  const path = 'conversation/practice'
  const { practice: first } = await data(await routes.POST(make(path, 'POST', {
    conversationId, messageId, title: '整理书桌', firstAction: '收走三件不常用物品。',
  })))
  const body = { previousPracticeId: first.id, firstAction: '给三件常用物品各留一个固定位置。' }
  assert.equal((await routes.POST(make(path, 'POST', body))).status, 409)
  const previous = routeStore.saveConversationPracticeFeedback(sessionId, first.id, '桌面更空了，但找笔仍要翻抽屉。')
  const previousReview = { analysis: '腾出了桌面，常用物品仍不易找到。', next: '给常用物品指定位置。' }
  routeStore.saveConversationPracticeReview(sessionId, first.id, previous.feedbackRevision, previousReview)
  routeStore.saveConversationPracticeJournal(sessionId, first.id, previous.feedbackRevision, previousReview)
  assert.equal((await routes.POST(make(path, 'POST', body, foreign))).status, 404)

  const { practice: next } = await data(await routes.POST(make(path, 'POST', body)))
  assert.equal(next.round, 2)
  assert.equal(next.previousPracticeId, first.id)
  assert.equal(next.title, first.title)
  assert.equal(next.messageId, first.messageId)
  assert.equal(next.previous.tried, previous.feedback)
  assert.equal(next.previous.next, previousReview.next)
  assert.equal(next.feedback, '')
  assert.equal((await data(await routes.POST(make(path, 'POST', body)))).practice.id, next.id)
  assert.equal((await data(await routes.POST(make(path, 'POST', {
    conversationId, messageId, firstAction: '旧卡片。',
  })))).practice.id, first.id)

  routeStore.saveConversationPracticeFeedback(sessionId, first.id, '第二天重新观察了旧记录。')
  routeStore.saveConversationPracticeFeedback(sessionId, next.id, '现在一伸手就能拿到笔。')
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    const payload = JSON.parse(messages[1].content)
    assert.equal(payload.previous.tried, previous.feedback)
    assert.equal(payload.feedback, '现在一伸手就能拿到笔。')
    return modelReply('{"analysis":"上一轮找笔需要翻抽屉，这一轮把笔放在了伸手可及的位置。","next":"再观察用完后是否会放回。","usedCardIds":[]}')
  })
  const { practice: reviewed } = await data(await reviews.POST(make(path + '/review', 'POST', { id: next.id })))
  const saved = await data(await reviews.PUT(make(path + '/review', 'PUT', { id: next.id,
    feedbackRevision: reviewed.feedbackRevision, ...reviewed.review,
  })))
  assert.equal(saved.entry.round, 2)
  const { history } = await data(await journal.GET(make('journal', 'GET')))
  assert.equal(history.length, 2)
  assert.equal(history.find(entry => entry.practiceId === first.id).tried, previous.feedback)
})

test('the main practice API and chat practice share an ID, actions, and an append-only feedback timeline', async () => {
  const cookie = await sessionCookie()
  const sessionId = cookie.split('=')[1]
  const native = await import('../app/api/practices/route.ts')
  const agent = await import('../app/api/conversation/practice/route.ts')
  const conversationId = 'conv_unified_practice'
  const messageId = 'unified-assistant'
  routeStore.appendConversationTurn({ sessionId, previousMessageId: null, turn: {
    conversationId, requestId: 'unified-seed', startsConversation: true,
    userMessage: { messageId: 'unified-user', role: 'user', content: '帮我整理书桌。' },
    assistantMessage: { messageId, role: 'assistant', content: '先找常用物品。' },
  } })
  const req = (path, method, body) => new Request('http://localhost/api/' + path, {
    method, headers: { cookie, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
  })
  const path = 'conversation/practice'
  const { practice } = await data(await agent.POST(req(path, 'POST', {
    conversationId, messageId, title: '整理书桌', firstAction: '先找常用物品。',
  })))
  const { practices } = await data(await native.GET(req('practices', 'GET')))
  assert.equal(practices.length, 1)
  const [shared] = practices
  assert.equal(shared.id, practice.id)
  assert.equal(shared.action, practice.firstAction)
  assert.equal(shared.agentLinked, true)
  const time = new Date().toISOString()
  await data(await native.PUT(req('practices', 'PUT', {
    revision: shared.revision,
    practice: { ...shared, records: [{ id: 'from-snowhouse', text: '新版雪屋保存的第一条反馈', version: 1, time }] },
  })))
  const afterNative = await data(await agent.GET(req(path + '?id=' + practice.id, 'GET')))
  assert.equal(afterNative.practice.feedback, '新版雪屋保存的第一条反馈')
  await data(await agent.PATCH(req(path, 'PATCH', { id: practice.id, feedback: 'Agent 补记的一条反馈' })))
  const latest = (await data(await native.GET(req('practices', 'GET')))).practices[0]
  assert.deepEqual(latest.records.map(record => record.text), ['新版雪屋保存的第一条反馈', 'Agent 补记的一条反馈'])
})

test('E01/E09 initial habit request cannot persist an unapproved model plan', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const cookie = await sessionCookie()
  const plan = { title: '早睡计划', timing: '', followUp: '', sections: [
    { title: '行动', steps: [{ label: '关屏', detail: '十一点关屏。' }] },
  ] }
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    if (messages[0].content.includes('检索决策')) return modelReply('{"query":null,"memoryNumbers":[]}')
    if (messages[0].content.includes('提取长期记忆')) return modelReply('{"memories":[]}')
    return modelReply(JSON.stringify({ answer: '我给你做了一份计划。', sourceNumbers: [], action: 'generate_plan', facts: [], plan }))
  })
  const turn = await data(await handlers.POST(request({ requestId: 'harness-unapproved', content: '我想戒掉熬夜' }, { cookie })))
  assert.equal(turn.assistantMessage.plan, undefined)
  const restored = await data(await handlers.GET(request(null, { cookie, conversationId: turn.conversationId })))
  assert.equal(restored.harness.phase, 'DISCOVERY')
  assert.equal(restored.harness.version, null)
  assert.equal(restored.messages[1].plan, undefined)
  const practice = await import('../app/api/conversation/practice/route.ts')
  const start = new Request('http://localhost/api/conversation/practice', {
    method: 'POST', headers: { cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ conversationId: turn.conversationId, messageId: turn.assistantMessage.messageId, firstAction: '十一点关屏。' }),
  })
  assert.equal((await practice.POST(start)).status, 404)
  assert.deepEqual(routeStore.listConversationPractices(cookie.split('=')[1]), [])
})

test('E02–E08/E11/E12 proposal, revision, confirmation, restart, and practice are scoped and durable', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const cookie = await sessionCookie()
  const other = await sessionCookie()
  const practice = await import('../app/api/conversation/practice/route.ts')
  const base = { title: '三晚阅读', timing: '三晚', followUp: '', sections: [
    { title: '今晚', steps: [
      { label: '选书', detail: '先把书放在枕边。' },
      { label: '阅读', detail: '读两页。' },
      { label: '收尾', detail: '把书放回床头。' },
    ] },
  ] }
  const changed = structuredClone(base)
  changed.title = '模型擅自改标题'
  changed.sections[0].steps[0].detail = '模型擅自改第一步'
  changed.sections[0].steps[1].detail = '只读一页，不计时。'

  const cases = [
    { input: '帮我做一个三晚阅读计划', action: 'generate_plan', plan: base, phase: 'PLAN_REVIEW', track: 'direct' },
    { input: '我想晚上读书', action: 'ask_question', facts: [{ kind: 'goal', quote: '想晚上读书' }], phase: 'DISCOVERY' },
    { input: '晚上只有十分钟，我愿意先读两页', action: 'propose_plan', facts: [{ kind: 'constraint', quote: '只有十分钟' }, { kind: 'firstStep', quote: '我愿意先读两页' }], phase: 'PROPOSAL' },
    { input: '不用了，先聊聊', action: 'reply', phase: 'DISCOVERY' },
    { input: '我想晚上读书，但只有十分钟，我愿意先读一页', action: 'propose_plan', facts: [
      { kind: 'goal', quote: '想晚上读书' }, { kind: 'constraint', quote: '只有十分钟' }, { kind: 'firstStep', quote: '我愿意先读一页' },
    ], phase: 'PROPOSAL' },
    { input: '一起制定', action: 'generate_plan', plan: base, phase: 'PLAN_REVIEW' },
    { input: '我想一起改改这份计划', action: 'ask_question', phase: 'PLAN_REVIEW' },
    { input: '把第二步改成只读一页，不计时', action: 'revise_plan', plan: changed, phase: 'PLAN_REVIEW' },
  ]
  let example
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    if (messages[0].content.includes('检索决策')) return modelReply('{"query":null,"memoryNumbers":[]}')
    if (messages[0].content.includes('提取长期记忆')) return modelReply('{"memories":[]}')
    const context = JSON.parse(messages[1].content)
    assert.equal(context.content, example.input)
    assert.ok(context.allowedActions.includes(example.action))
    return modelReply(JSON.stringify({
      answer: '测试模型回应', sourceNumbers: [], facts: example.facts || [],
      action: example.action, plan: example.plan ?? null,
    }))
  })

  let conversationId
  let v1
  let v2
  for (const [i, item] of cases.entries()) {
    example = item
    const result = await data(await handlers.POST(request({
      requestId: 'harness-sequence-' + i, conversationId, content: item.input,
    }, { cookie })))
    assert.equal(result.harness.phase, item.phase)
    assert.equal(Boolean(result.assistantMessage.plan), Boolean(item.plan))
    if (item.track === 'direct') continue
    conversationId = result.conversationId
    if (item.plan === base) v1 = result.assistantMessage.planVersion
    if (item.input.includes('想一起改改')) assert.deepEqual(result.harness.version, v1)
    if (item.plan === changed) {
      v2 = result.assistantMessage.planVersion
      const rendered = result.assistantMessage.plan
      assert.equal(rendered.title, base.title)
      assert.deepEqual(rendered.sections[0].steps, [
        base.sections[0].steps[0], changed.sections[0].steps[1], base.sections[0].steps[2],
      ])
    }
    if (item.input.includes('不用了')) assert.equal(result.harness.facts.constraint.quote, '只有十分钟')
  }
  assert.equal(v1.number, 1)
  assert.equal(v2.number, 2)
  assert.equal(v2.planId, v1.planId)
  assert.equal(v2.parentVersionId, v1.versionId)

  const version = { conversationId, versionId: v2.versionId }
  const make = (value, identity = cookie) => new Request('http://localhost/api/conversation/practice', {
    method: 'POST', headers: { cookie: identity, 'Content-Type': 'application/json' }, body: JSON.stringify(value),
  })
  const confirm = { ...version, action: 'confirm_plan' }
  const start = { ...version, firstAction: '只读一页，不计时。' }
  assert.equal((await practice.POST(make(confirm, other))).status, 404)
  assert.equal((await practice.POST(make({ ...confirm, versionId: v1.versionId }))).status, 409)
  assert.equal((await practice.POST(make(start))).status, 409)
  const confirmed = await data(await practice.POST(make(confirm)))
  assert.equal(confirmed.harness.confirmedVersionId, v2.versionId)
  assert.equal(confirmed.harness.exploration, undefined)
  assert.equal(routeStore.listConversationPractices(cookie.split('=')[1]).length, 0)
  const check = new DatabaseSync(dbPath, { readOnly: true })
  try {
    assert.equal(check.prepare('SELECT count(*) AS count FROM explorations WHERE session_id = ?')
      .get(cookie.split('=')[1]).count, 0)
  } finally { check.close() }
  assert.equal((await data(await practice.POST(make(confirm)))).harness.exploration, undefined)
  const reopened = createStore(dbPath)
  try {
    const sessionId = cookie.split('=')[1]
    assert.equal(reopened.getHarness(sessionId, conversationId).confirmedVersionId, v2.versionId)
    assert.deepEqual(reopened.getPlanVersion(sessionId, conversationId, v1.versionId).plan, base)
  } finally { reopened.close() }
  const restored = await data(handlers.GET(request(null, { cookie, conversationId })))
  assert.equal(restored.harness.phase, 'PLAN_REVIEW')
  assert.equal(restored.harness.confirmedVersionId, v2.versionId)
  assert.equal(restored.harness.exploration, undefined)
  assert.equal((await practice.POST(make(start, other))).status, 404)
  const [first, retry] = await Promise.all([practice.POST(make(start)).then(data), practice.POST(make(start)).then(data)])
  assert.equal(first.practice.id, retry.practice.id)
  assert.equal(first.practice.planVersion.versionId, v2.versionId)
  const practicing = (await data(handlers.GET(request(null, { cookie, conversationId })))).harness
  const automatic = practicing.exploration
  assert.equal(automatic.versionId, v2.versionId)
  assert.equal(first.practice.exploreId, automatic.exploreId)
  assert.equal(retry.practice.exploreId, automatic.exploreId)
  assert.equal(routeStore.getExploration(cookie.split('=')[1], automatic.exploreId).status, 'exploring')
  assert.equal(routeStore.getExploration(other.split('=')[1], automatic.exploreId), null)
  assert.equal(first.practice.plan.sections[0].steps[1].detail, changed.sections[0].steps[1].detail)
  assert.equal((await data(handlers.GET(request(null, { cookie, conversationId })))).harness.phase, 'PRACTICING')
})

test('E10 invalid structured action is retryable and cannot change an existing conversation', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const cookie = await sessionCookie()
  let invalid = false
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    if (messages[0].content.includes('检索决策')) return modelReply('{"query":null,"memoryNumbers":[]}')
    if (messages[0].content.includes('提取长期记忆')) return modelReply('{"memories":[]}')
    return modelReply(JSON.stringify({ answer: '测试回复', action: invalid ? 'start_practice' : 'reply', facts: [], sourceNumbers: [], plan: null }))
  })
  const first = await data(await handlers.POST(request({ requestId: 'invalid-seed', content: '我想再聊聊' }, { cookie })))
  const next = { conversationId: first.conversationId, requestId: 'invalid-action', content: '继续聊刚才说的事情' }
  invalid = true
  assert.equal((await handlers.POST(request(next, { cookie }))).status, 502)
  const history = await data(handlers.GET(request(null, { cookie, conversationId: first.conversationId })))
  assert.deepEqual(history.harness, first.harness)
  assert.equal(history.messages.length, 2)
  invalid = false
  assert.equal((await data(await handlers.POST(request(next, { cookie })))).harness.revision, first.harness.revision + 1)
})

test('a native practice closes through AI review on the same shared record', async t => {
  const cookie = await sessionCookie()
  const foreign = await sessionCookie()
  const owner = cookie.split('=')[1]
  const id = 'native-ai-review'
  const timestamp = new Date().toISOString()
  const base = { id, title: '晚上阅读', action: '只读一页', versions: [] }
  routeStore.savePractice(owner, { ...base, status: 'ready', records: [] }, 0)
  routeStore.savePractice(owner, {
    ...base, status: 'active', startedAt: timestamp,
    records: [{ id: 'read-note', text: '第一晚读了一页，第二晚太累。', time: timestamp, version: 1 }],
  }, 1)
  const practice = await import('../app/api/conversation/practice/route.ts')
  const review = await import('../app/api/conversation/practice/review/route.ts')
  const req = (body, method = 'POST', identity = cookie) => new Request('http://localhost/api/conversation/practice', {
    method, headers: { cookie: identity, 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...body }),
  })
  assert.equal((await practice.POST(req({ action: 'prepare_review' }, 'POST', foreign))).status, 404)
  const prepared = await data(await practice.POST(req({ action: 'prepare_review' })))
  assert.equal(prepared.practice.id, id)
  assert.equal(prepared.practice.feedback, '第一晚读了一页，第二晚太累。')
  assert.equal((await data(await practice.POST(req({ action: 'prepare_review' })))).practice.id, id)
  t.mock.method(globalThis, 'fetch', async () => modelReply('{"analysis":"你试过一页，第二晚比较累。","next":"累的时候试读半页。","usedCardIds":[]}'))
  const drafted = await data(await review.POST(req({})))
  const draft = { analysis: drafted.practice.review.analysis, next: drafted.practice.review.next, feedbackRevision: drafted.practice.feedbackRevision, finish: true }
  const saved = await data(await review.PUT(req(draft, 'PUT')))
  assert.equal(saved.practice.status, 'ended')
  assert.equal(saved.entry.practiceId, id)
  const [shared] = routeStore.listPractices(owner)
  assert.equal(shared.id, id)
  assert.equal(shared.status, 'ended')
  assert.equal(shared.agentJournalSaved, true)
  assert.deepEqual((await data(await review.PUT(req(draft, 'PUT')))).entry, saved.entry)
})

test('the defer-plan button commits DISCOVERY even when the model is unavailable', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const cookie = await sessionCookie()
  let unavailable = false
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    if (unavailable) throw new DOMException('upstream deadline', 'TimeoutError')
    const { messages } = JSON.parse(options.body)
    if (messages[0].content.includes('检索决策')) return modelReply('{"query":null,"memoryNumbers":[]}')
    if (messages[0].content.includes('提取长期记忆')) return modelReply('{"memories":[]}')
    return modelReply(JSON.stringify({ answer: '要一起做个计划吗？', sourceNumbers: [], action: 'propose_plan', plan: null,
      facts: [{ kind: 'goal', quote: '想早点睡' }, { kind: 'constraint', quote: '晚上只有十分钟空闲' }, { kind: 'firstStep', quote: '我愿意先提前十分钟睡' }] }))
  })
  const proposal = await data(await handlers.POST(request({ requestId: 'defer-seed', content: '我想早点睡，晚上只有十分钟空闲。我愿意先提前十分钟睡。' }, { cookie })))
  assert.equal(proposal.harness.phase, 'PROPOSAL')
  const count = fetch.mock.callCount()
  unavailable = true
  const defer = { requestId: 'defer-fast-path', conversationId: proposal.conversationId, content: '先聊聊' }
  const declined = await data(await handlers.POST(request(defer, { cookie })))
  assert.equal(declined.harness.phase, 'DISCOVERY')
  assert.equal(declined.assistantMessage.plan, undefined)
  assert.equal(fetch.mock.callCount(), count)
  assert.deepEqual(await data(await handlers.POST(request(defer, { cookie }))), declined)
})

test('four-turn sleep acceptance sequence waits for an accepted adjustment before inviting', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const cookie = await sessionCookie()
  const turns = [
    ['我最近总是熬夜，想改变一下。', 'ask_question', '你通常是因为什么事熬夜的？', [{ kind: 'goal', quote: '我最近总是熬夜，想改变一下' }]],
    ['基本凌晨两点才睡，主要是刷手机，感觉晚上才有自己的时间。', 'propose_plan', '要不要做计划？', [{ kind: 'constraint', quote: '感觉晚上才有自己的时间' }, { kind: 'firstStep', quote: '基本凌晨两点才睡' }]],
    ['我之前试过强制自己11点睡觉，但是坚持不下来。', 'ask_question', '一下提前三小时确实难。你觉得先提前多少比较能接受？', [{ kind: 'failedAttempt', quote: '试过强制自己11点睡觉，但是坚持不下来' }]],
    ['我觉得每天提前半小时睡觉应该可以接受。', 'reply', '可以从凌晨一点半开始，留一点自己的时间。', [{ kind: 'firstStep', quote: '每天提前半小时睡觉应该可以接受' }]],
  ]
  let turn
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    if (messages[0].content.includes('检索决策')) return modelReply('{"query":null,"memoryNumbers":[]}')
    if (messages[0].content.includes('提取长期记忆')) return modelReply('{"memories":[]}')
    return modelReply(JSON.stringify({ answer: turn[2], action: turn[1], facts: turn[3], sourceNumbers: [], plan: null }))
  })
  let conversationId
  for (const [index, value] of turns.entries()) {
    turn = value
    const result = await data(await handlers.POST(request({ requestId: 'sleep-accept-' + index, conversationId, content: turn[0] }, { cookie })))
    conversationId = result.conversationId
    assert.equal(result.harness.phase, index === 3 ? 'PROPOSAL' : 'DISCOVERY')
    assert.equal(result.assistantMessage.plan, undefined)
    if (index === 1) assert.match(result.assistantMessage.content, /接受|调整幅度/)
    if (index >= 2) assert.match(result.harness.facts.failedAttempt.quote, /11点/)
    if (index === 3) assert.match(result.assistantMessage.content, /一起.*计划/)
  }
})

test('a concrete terse commitment is different from habit history or ordinary chat', async () => {
  const { decideTurn, initialHarness } = await import('../lib/agent-harness.ts')
  const examples = [
    { latest: '每天读两页就好。', evidence: '每天读两页就好', goal: '想恢复阅读习惯', constraint: '下班后只空十分钟', expected: 'PROPOSAL' },
    { latest: '二十分钟以内。', evidence: '二十分钟以内', goal: '想稳定复习', constraint: '晚上有家务', expected: 'PROPOSAL' },
    { latest: '我不愿意一下子跑五公里。', evidence: '我不愿意一下子跑五公里', goal: '想多运动', constraint: '工作忙', expected: 'DISCOVERY' },
    { latest: '平时走两公里。', evidence: '平时走两公里', goal: '想多运动', constraint: '工作忙', expected: 'DISCOVERY' },
    { latest: '今天听见一首歌很喜欢。', evidence: null, goal: null, constraint: null, expected: 'DISCOVERY' },
  ]
  for (const { latest, evidence, goal, constraint, expected } of examples) {
    const facts = goal ? { goal: {quote: goal, messageId: 'goal'}, constraint: {quote: constraint, messageId: 'constraint'} } : {}
    const result = decideTurn({ state: { ...initialHarness, facts }, content: latest, userMessageId: 'latest',
      versionId: 'next', action: 'reply', suggestedFacts: evidence ? [{ kind: 'firstStep', quote: evidence }] : [] })
    assert.equal(result.state.phase, expected, latest)
    assert.equal(result.plan, undefined, latest)
  }
})

test('discovery compares tentative options, then acknowledges a short selection without creating a plan', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const cookie = await sessionCookie()
  let modelOutput
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    if (messages[0].content.includes('检索决策')) return modelReply('{"query":null,"memoryNumbers":[]}')
    if (messages[0].content.includes('提取长期记忆')) return modelReply('{"memories":[]}')
    if (messages[0].content.includes('滚动摘要')) return modelReply('{"summary":"想少刷手机","openItems":[]}')
    return modelReply(JSON.stringify({ sourceNumbers: [], plan: null, ...modelOutput }))
  })
  let conversationId
  async function send(requestId, content, output) {
    modelOutput = output
    const result = await data(await handlers.POST(request({ requestId, conversationId, content }, { cookie })))
    conversationId = result.conversationId
    return result
  }
  await send('choice-goal', '我想睡前少刷手机。', {
    action: 'ask_question', answer: '是什么让你舍不得放下手机？',
    facts: [{ kind: 'goal', quote: '想睡前少刷手机' }],
  })
  const clarification = '半小时更容易起步，也能留些放松时间。你更想先试半小时，还是一小时？'
  const situation = await send('choice-constraint', '晚上才有自己的时间。', {
    action: 'ask_question', answer: '你觉得从多大的调整开始，会比较容易接受？',
    facts: [{ kind: 'constraint', quote: '晚上才有自己的时间' }],
  })
  const options = await send('choice-options', '一个小时？或者半个小时？', {
    action: 'propose_plan', answer: '要不要一起做计划？', discoveryReply: clarification,
    facts: [{ kind: 'firstStep', quote: '半个小时' }],
  })
  assert.equal(options.harness.phase, 'DISCOVERY')
  assert.equal(options.harness.facts.firstStep, undefined)
  assert.equal(options.assistantMessage.content, clarification)
  assert.notEqual(options.assistantMessage.content, situation.assistantMessage.content)
  const choice = await send('choice-selected', '我觉得半个小时吧', {
    action: 'propose_plan', answer: '那就先少刷半小时，留着你的放松时间。要不要一起定个小计划？',
    facts: [],
  })
  assert.equal(choice.harness.phase, 'PROPOSAL')
  assert.equal(choice.harness.facts.firstStep.quote, choice.userMessage.content)
  assert.equal(choice.assistantMessage.plan, undefined)
  assert.match(choice.assistantMessage.content, /少刷半小时.*定个小计划/)
})

test('short quantities only establish a first step when answering a relevant question', async () => {
  const { decideTurn, initialHarness } = await import('../lib/agent-harness.ts')
  const state = { ...initialHarness, facts: {
    goal: { quote: '恢复阅读', messageId: 'goal' }, constraint: { quote: '工作日很忙', messageId: 'constraint' },
  } }
  for (const [previousReply, content, expected] of [
    ['你愿意先从每天几页开始？', '两页吧', 'PROPOSAL'],
    ['你想先少刷多久？', '半个小时', 'PROPOSAL'],
    ['你觉得先试半小时怎么样？', '我觉得半个小时吧', 'PROPOSAL'],
    ['先试着每天少刷十分钟，你觉得这个幅度怎么样？', '十分钟吧', 'PROPOSAL'],
    ['你以前每天看多少页？', '两页吧', 'DISCOVERY'],
    ['你愿意先从每天几页开始？', '两页？还是三页？', 'DISCOVERY'],
    ['你愿意先从每天几页开始？', '两页也做不到', 'DISCOVERY'],
  ]) {
    const decision = decideTurn({ state, previousReply, content, userMessageId: 'latest',
      versionId: 'next', action: 'reply', suggestedFacts: [] })
    assert.equal(decision.state.phase, expected, content)
    assert.equal(decision.plan, undefined)
  }
})

test('streaming sends model prose before the authoritative conversation receipt', async t => {
  process.env.KANSHAN_AGENT_ENABLED = 'true'
  t.after(() => delete process.env.KANSHAN_AGENT_ENABLED)
  const cookie = await sessionCookie()
  let finishModel
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const input = JSON.parse(options.body)
    if (input.messages[0].content.includes('检索决策')) return modelReply('{"query":null,"memoryNumbers":[]}')
    if (input.messages[0].content.includes('提取长期记忆')) return modelReply('{"memories":[]}')
    assert.equal(input.stream, true)
    const encoder = new TextEncoder()
    return new Response(new ReadableStream({start(stream) {
      const send = content => stream.enqueue(encoder.encode('data: ' + JSON.stringify({choices:[{delta:{content}}]})+'\n\n'))
      send('{"action":"reply","facts":[],"plan":null,"sourceNumbers":[],"answer":"可以慢慢聊。')
      finishModel = () => { send('你想从哪里说起？"}'); stream.enqueue(encoder.encode('data: [DONE]\n\n')); stream.close() }
    }}), {headers:{'Content-Type':'text/event-stream'}})
  })
  const input = request({requestId:'stream-sequence',content:'我们聊聊。'}, {cookie})
  input.headers.set('Accept', 'application/x-ndjson')
  const result = await handlers.POST(input)
  assert.match(result.headers.get('content-type'), /ndjson/)
  const reader = result.body.getReader()
  try {
    const first = JSON.parse(new TextDecoder().decode((await reader.read()).value))
    assert.deepEqual(first, {type:'preview',text:'可以慢慢聊。'})
    finishModel()
    finishModel = undefined
    let tail = ''
    for (;;) { const {done,value} = await reader.read(); if (done) break; tail += new TextDecoder().decode(value) }
    const receipt = tail.trim().split('\n').map(JSON.parse).at(-1)
    assert.equal(receipt.type,'final')
    assert.equal(receipt.envelope.data.assistantMessage.content,'可以慢慢聊。你想从哪里说起？')
  } finally { finishModel?.(); await reader.cancel() }
})
