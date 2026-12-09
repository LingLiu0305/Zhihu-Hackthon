import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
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
test.before(async () => {
  handlers = await import('../app/api/conversation/route.ts').catch(error => {
    if (error.code === 'ERR_MODULE_NOT_FOUND' && error.url?.endsWith('/api/conversation/route.ts')) return null
    throw error
  })
})
test.after(() => rmSync(temp, { recursive: true, force: true }))

function request(body, { cookie, conversationId, accept } = {}) {
  const url = new URL('http://localhost/api/conversation')
  if (conversationId) url.searchParams.set('id', conversationId)
  return new Request(url, {
    method: body ? 'POST' : 'GET',
    headers: { ...(cookie ? { cookie } : {}), ...(accept ? { Accept: accept } : {}), 'Content-Type': 'application/json' },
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
  assert.equal(first.userMessage.requestId, 'first')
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
  assert.deepEqual(restored.messages.filter(message => message.role === 'user').map(message => message.requestId), ['first', 'second'])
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

test('history and regenerated replies use the same session and retry safely', async t => {
  const cookie = await sessionCookie()
  const ai = t.mock.method(globalThis, 'fetch', async () => modelReply('回复 ' + ai.mock.callCount()))
  const original = await data(await handlers.POST(request({ requestId: 'history-one', content: '如何安排阅读？' }, { cookie })))
  const histories = await import('../app/api/conversations/route.ts')
  const regenerate = await import('../app/api/conversation/regenerate/route.ts')
  assert.equal((await data(histories.GET(request(undefined, { cookie })))).conversations[0].conversationId, original.conversationId)
  assert.deepEqual((await data(histories.GET(request(undefined, { cookie: await sessionCookie() })))).conversations, [])
  const body = { conversationId: original.conversationId, requestId: 'regenerate-one' }
  const updated = await data(await regenerate.POST(request(body, { cookie })))
  assert.equal(updated.userMessage.messageId, original.userMessage.messageId)
  assert.notEqual(updated.assistantMessage.messageId, original.assistantMessage.messageId)
  assert.deepEqual(await data(await regenerate.POST(request(body, { cookie }))), updated)
  assert.equal(ai.mock.callCount(), 2)
  assert.equal((await data(handlers.GET(request(undefined, { cookie, conversationId: original.conversationId })))).messages[1].messageId, updated.assistantMessage.messageId)
})

test('streams provider deltas and persists only the authoritative complete reply', async t => {
  const cookie = await sessionCookie()
  const model = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(JSON.parse(options.body).stream, true)
    return new Response([
      'data: {"choices":[{"delta":{"content":"先读"}}]}',
      'data: {"choices":[{"delta":{"content":"两页。"}}]}',
      'data: [DONE]',
    ].join('\n\n'), { headers: { 'Content-Type': 'text/event-stream' } })
  })
  const input = { requestId: 'stream-case', content: '怎么开始读书？' }
  const headers = { cookie, Accept: 'text/event-stream', 'Content-Type': 'application/json' }
  const response = await handlers.POST(new Request('http://localhost/api/conversation', { method: 'POST', headers, body: JSON.stringify(input) }))
  const frames = (await response.text()).trim().split('\n\n').map(frame => JSON.parse(frame.split('\n')[1].slice(6)))
  assert.deepEqual(frames.filter(frame => frame.type === 'delta').map(frame => frame.delta), ['先读', '两页。'])
  assert.equal(frames.at(-1).type, 'done')
  assert.equal(frames.at(-1).assistantMessage.content, '先读两页。')
  assert.equal((await data(await handlers.POST(request(input, { cookie })))).assistantMessage.messageId, frames.at(-1).assistantMessage.messageId)
  assert.equal(model.mock.callCount(), 1)
})

test('plan draft validates stages and applies the session rate limit without a fake stage', async t => {
  const cookie = await sessionCookie()
  t.mock.method(Date, 'now', () => 1796702400000)
  const drafts = await import('../app/api/plan-draft/route.ts')
  const stages = [
    { name: '第一周', goal: '尝试', action: '每天读一页', period: '一周' },
    { name: '第二周', goal: '稳定', action: '每天读两页', period: '一周' },
  ]
  let valid = true
  const model = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    assert.equal(JSON.parse(messages[1].content).requiredFormat.stages.length, 2)
    assert.match(messages[0].content, /stages 必须包含/)
    return modelReply(JSON.stringify({
      title: '睡前阅读两周', goal: '保持睡前阅读', action: '先读一页', period: '两周', frequency: '睡前',
      ...(valid ? { stages } : {}),
    }))
  })
  const body = { mode: 'create', multiStage: true, messages: [{ role: 'user', content: '想睡前阅读' }] }
  assert.deepEqual((await data(await drafts.POST(request(body, { cookie })))).stages, stages)
  valid = false
  for (let index = 0; index < 7; index++) assert.equal((await drafts.POST(request(body, { cookie }))).status, 502)
  assert.equal((await drafts.POST(request(body, { cookie }))).status, 429)
  assert.equal(model.mock.callCount(), 8)
})

test('a single-step draft remains usable when the model omits scheduling fields', async t => {
  const cookie = await sessionCookie()
  const drafts = await import('../app/api/plan-draft/route.ts')
  const firstAction = '挑两个工业设计岗位，分别发一条简短的招聘进度询问。'
  t.mock.property(process, 'env', { ...process.env,
    KANSHAN_CARD_MODEL_API_KEY: 'structured-test', KANSHAN_CARD_MODEL_BASE_URL: 'https://model.example/v1',
    KANSHAN_CARD_MODEL_ID: 'test', KANSHAN_CARD_MODEL_JSON_SCHEMA: 'true',
  })
  t.mock.method(globalThis, 'fetch', async () => modelReply(JSON.stringify({
    title: '岗位跟进小尝试', goal: '减少投递后一直等待的不确定感',
  })))
  const response = await drafts.POST(request({
    mode: 'create', firstAction, messages: [{ role: 'user', content: '投了不少工业设计岗位，很多简历一直未查看。' }],
  }, { cookie }))
  const draft = await data(response)
  assert.equal(draft.action, firstAction)
  assert.equal(draft.period, '先试一次')
  assert.equal(draft.frequency, '尝试后记录')
})

test('a legacy chat can recover a draft missing core fields on the first response', async t => {
  const cookie = await sessionCookie()
  const drafts = await import('../app/api/plan-draft/route.ts')
  t.mock.property(process, 'env', { ...process.env,
    KANSHAN_CARD_MODEL_API_KEY: 'structured-test', KANSHAN_CARD_MODEL_BASE_URL: 'https://model.example/v1',
    KANSHAN_CARD_MODEL_ID: 'test', KANSHAN_CARD_MODEL_JSON_SCHEMA: 'true',
  })
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const body = JSON.parse(options.body)
    assert.equal(body.response_format.json_schema.name, 'kanshan_practice_plan')
    calls++
    if (calls === 1) return modelReply('{"title":"岗位进度跟进"}')
    assert.match(body.messages[0].content, /重新返回完整 JSON/)
    return modelReply(JSON.stringify({
      title: '岗位进度跟进', goal: '确认投递状态', action: '询问两个岗位的招聘进度',
      period: '本周', frequency: '收到回复后记录',
    }))
  })
  const draft = await data(await drafts.POST(request({
    mode: 'create', messages: [{ role: 'user', content: '想这周跟进两个还没回音的岗位。' }],
  }, { cookie })))
  assert.equal(calls, 2)
  assert.equal(draft.action, '询问两个岗位的招聘进度')
  assert.equal(draft.period, '本周')
  assert.equal(draft.frequency, '收到回复后记录')
})

test('practice, questions, and journal share a session and end atomically', async () => {
  const cookie = await sessionCookie()
  const foreign = await sessionCookie()
  const practices = await import('../app/api/practices/route.ts')
  const individual = await import('../app/api/practices/[id]/route.ts')
  const records = await import('../app/api/practices/[id]/records/route.ts')
  const adjust = await import('../app/api/practices/[id]/adjust/route.ts')
  const review = await import('../app/api/practices/[id]/review/route.ts')
  const questions = await import('../app/api/questions/route.ts')
  const questionRoute = await import('../app/api/questions/[id]/route.ts')
  const journal = await import('../app/api/journal/route.ts')
  const entryRoute = await import('../app/api/journal/[entryId]/route.ts')
  const req = (method, body, identity = cookie) => new Request('http://localhost/api/test', {
    method, headers: { cookie: identity }, body: body === undefined ? undefined : JSON.stringify(body),
  })
  const { practice } = await data(await practices.POST(req('POST', { title: '睡前阅读', goal: '养成习惯', action: '读两页' })))
  const context = { params: Promise.resolve({ id: practice.id }) }
  assert.equal((await individual.PATCH(req('PATCH', { status: 'active' }, foreign), context)).status, 404)
  assert.equal((await individual.PATCH(req('PATCH', { status: 'ended' }), context)).status, 409)
  await data(await individual.PATCH(req('PATCH', { status: 'active' }), context))
  const feedback = { id: 'first-trial', text: '实际读了一页' }
  const firstRecord = await data(await records.POST(req('POST', feedback), context))
  assert.deepEqual(await data(await records.POST(req('POST', feedback), context)), firstRecord)
  const { practice: changed } = await data(await adjust.POST(req('POST', { action: '读一页', reason: '晚上容易困' }), context))
  assert.equal(changed.versions[0].action, '读两页')
  assert.equal(changed.records.length, 1)
  const { question } = await data(await questions.POST(req('POST', { text: '怎么保持阅读？', linkedPracticeId: practice.id })))
  assert.equal((await data(await questionRoute.PATCH(req('PATCH', { status: 'archived' }), { params: Promise.resolve({ id: question.id }) }))).question.status, 'archived')
  const input = req('POST', { summary: '一页更易开始', attempted: '试过', result: '读了一页', next: '继续一页' })
  const retry = input.clone()
  const ended = await data(await review.POST(input, context))
  assert.equal(ended.practice.status, 'ended')
  assert.equal((await data(await review.POST(retry, context))).journalEntryId, ended.journalEntryId)
  const report = await data(await journal.GET(req('GET')))
  assert.equal(report.history.length, 1)
  assert.equal(report.history[0].practiceId, practice.id)
  const entry = { params: Promise.resolve({ entryId: ended.journalEntryId }) }
  assert.equal((await entryRoute.PATCH(req('PATCH', { privateNote: '只给自己看' }, foreign), entry)).status, 404)
  const edited = await data(await entryRoute.PATCH(req('PATCH', { summary: '用户修改的总结', privateNote: '只给自己看' }), entry))
  assert.equal(edited.entry.analysis, '用户修改的总结')
  assert.equal(edited.entry.privateNote, '只给自己看')
  assert.equal((await data(await entryRoute.DELETE(req('DELETE'), entry))).deleted, true)
  assert.deepEqual((await data(await journal.GET(req('GET')))).history, [])
})

test('suggested actions use dialogue evidence and do not attach unrelated feedback', async t => {
  const cookie = await sessionCookie()
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { messages } = JSON.parse(options.body)
    if (!messages[0].content.includes('识别当前一轮')) return modelReply('每天试一页即可。')
    return modelReply(JSON.stringify({ actions: [
      { type: 'save_question', text: '怎么开始睡前阅读？', evidence: '想睡前阅读' },
      { type: 'save_feedback', text: '读了一页', evidence: '想睡前阅读' },
      { type: 'create_plan' },
    ] }))
  })
  const input = { content: '我想睡前阅读', requestId: 'suggestions', includeSuggestedActions: true }
  const turn = await data(await handlers.POST(request(input, { cookie })))
  assert.deepEqual(turn.suggestedActions.map(action => action.type), ['save_question', 'create_plan'])
  assert.deepEqual((await data(await handlers.POST(request(input, { cookie })))).suggestedActions, turn.suggestedActions)
})

test('knowledge card preferences and source parsing retain session and source identity', async t => {
  const cookie = await sessionCookie()
  const owner = cookie.split('=')[1]
  const foreign = await sessionCookie()
  const { store } = await import('../lib/store-instance.mjs')
  const sources = await import('../app/api/zhihu/parse/route.ts')
  const experiences = await import('../app/api/experiences/route.ts')
  const experience = await import('../app/api/experiences/[cardId]/route.ts')
  const companion = await import('../app/api/companion/status/route.ts')
  const url = 'https://www.zhihu.com/question/22/answer/33'
  t.mock.method(globalThis, 'fetch', async () => Response.json({ Code: 0, Data: { Items: [
    { Title: '别的回答', Url: 'https://www.zhihu.com/answer/44', ContentText: '其他内容' },
    { Title: '阅读习惯', Url: url, ContentText: '从一页开始。' },
  ] } }))
  assert.deepEqual(await data(await sources.POST(request({ url }, { cookie }))), {
    url, title: '阅读习惯', author: null, summary: '从一页开始。',
  })
  assert.equal((await sources.POST(request({ url: 'https://www.zhihu.com/answer/999' }, { cookie }))).status, 404)
  const now = Date.now()
  const task = store.createExploration({ sessionId: owner, goal: { question: '阅读', intent: '开始' }, topic: '睡前阅读', now })
  assert.equal(store.claimNext({ now: now + 50, minimumDelayMs: 200 }), null)
  const claimed = store.claimNext({ now: now + 200, minimumDelayMs: 200 })
  assert.equal(claimed.id, task.record.id)
  store.finishExploration({ id: claimed.id, leaseToken: claimed.leaseToken, now: now + 220, cards: [
    { id: 'card1', title: '阅读习惯', summary: '每天一页', sourceUrl: url, demo: false },
  ] })
  const [card] = (await data(await experiences.GET(request(undefined, { cookie })))).cards
  assert.equal(card.topic, '睡前阅读')
  assert.match((await data(await companion.GET(request(undefined, { cookie })))).greetings[0], /1 条新经验/)
  assert.deepEqual((await data(await experiences.GET(request(undefined, { cookie: foreign })))).cards, [])
  const params = { params: Promise.resolve({ cardId: card.id }) }
  assert.equal((await experience.PATCH(request({ seen: true }, { cookie: foreign }), params)).status, 404)
  const updated = await data(await experience.PATCH(request({ seen: true, hidden: true }, { cookie }), params))
  assert.equal(updated.card.hidden, true)
  assert.equal((await data(await experiences.GET(request(undefined, { cookie })))).cards[0].seen, true)
})

test('knowledge replies search Zhihu before answering and only persist verified citations', async t => {
  const cookie = await sessionCookie()
  const order = []
  t.mock.property(process, 'env', { ...process.env,
    KANSHAN_CARD_MODEL_API_KEY: 'structured-test', KANSHAN_CARD_MODEL_BASE_URL: 'https://model.example/v1',
    KANSHAN_CARD_MODEL_ID: 'test', KANSHAN_CARD_MODEL_JSON_SCHEMA: 'true',
  })
  const referenceUrl = 'https://www.zhihu.com/question/12/answer/34'
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = new URL(url).pathname
    if (path.includes('zhihu_search')) {
      order.push('search')
      assert.equal(new URL(url).searchParams.get('Query'), '应届生 求职 投递 反馈少')
      return Response.json({ Code: 0, Data: { Items: [
        { Title: '怎么提高求职投递质量', Url: referenceUrl, ContentText: '记录目标岗位和每次投递后的反馈。' },
        { Title: '另一条答案', Url: 'https://www.zhihu.com/answer/56', ContentText: '试着准备作品集。' },
      ] } })
    }
    const body = JSON.parse(options.body)
    if (body.response_format?.json_schema.name === 'kanshan_chat_search') {
      order.push('plan')
      return modelReply('{"query":"应届生 求职 投递 反馈少"}')
    }
    order.push('answer')
    assert.equal(body.response_format.json_schema.name, 'kanshan_chat_with_sources')
    const input = JSON.parse(body.messages[1].content)
    assert.match(input.sources[0].excerpt, /记录目标岗位/)
    return modelReply(JSON.stringify({ answer: '先把最近五次投递记在一张表里，看哪些岗位更容易有回应。', citations: [
      { number: 1, quote: '记录目标岗位和每次投递后的反馈' },
      { number: 2, quote: '来源里没有这段话' },
    ] }))
  })
  const result = await data(await handlers.POST(request({
    requestId: 'knowledge-search', content: '我是应届生，最近求职投了好多简历都没有反馈', useZhihuKnowledge: true,
  }, { cookie })))
  assert.deepEqual(order, ['plan', 'search', 'answer'])
  assert.equal(result.assistantMessage.knowledgeStatus, 'used')
  assert.deepEqual(result.assistantMessage.sources.map(source => source.url), [referenceUrl])
  const restored = await data(handlers.GET(request(undefined, { cookie, conversationId: result.conversationId })))
  assert.deepEqual(restored.messages[1].sources, result.assistantMessage.sources)
})

test('experience discussion uses the original conversation and the selected source excerpt without adding a chat turn', async t => {
  const cookie = await sessionCookie()
  const sourceExcerpt = '招聘方先看作品集首页，建议把和岗位最相关的项目放在第一位。'
  const model = t.mock.method(globalThis, 'fetch', async () => modelReply('先把最相关的项目放到首页。'))
  const first = await data(await handlers.POST(request({
    requestId: 'experience-first', content: '我投了造型和 CMF 岗位，但是没有收到反馈。',
  }, { cookie })))
  const records = createStore(dbPath)
  let exploration
  try {
    exploration = records.createExploration({
      sessionId: cookie.split('=')[1],
      goal: { question: '工业设计求职', intent: '提高投递反馈' },
    }).record
    const task = records.claimNext()
    assert.equal(task.id, exploration.id)
    assert.ok(records.finishExploration({ id: task.id, leaseToken: task.leaseToken, cards: [
      { id: 'selected', title: '突出相关项目', summary: '先展示相关项目。', sourceExcerpt,
        sourceUrl: 'https://www.zhihu.com/question/12/answer/34', reason: '', condition: '', demo: false },
    ] }))
  } finally {
    records.close()
  }
  const { POST } = await import('../app/api/conversation/experience/route.ts')
  const payload = {
    conversationId: first.conversationId,
    experience: { id: 'selected', exploreId: exploration.id, title: '替换标题', summary: '替换摘要' },
    practice: { title: '简历调整', goal: '提高投递反馈', action: '整理简历' },
  }
  assert.equal((await data(await POST(request(payload, { cookie })))).basis, 'excerpt')
  const input = JSON.parse(JSON.parse(model.mock.calls.at(-1).arguments[1].body).messages[1].content)
  assert.equal(input.context[0].content, first.userMessage.content)
  assert.equal(input.experience.excerpt, sourceExcerpt)
  assert.equal(input.experience.title, '突出相关项目')
  const restored = await data(handlers.GET(request(undefined, { cookie, conversationId: first.conversationId })))
  assert.equal(restored.messages.length, 2)
  const legacy = await data(await POST(request({ ...payload, experience: { title: '旧卡片', summary: '摘要' } }, { cookie })))
  assert.equal(legacy.basis, 'summary')
  const foreign = await sessionCookie()
  assert.equal((await POST(request(payload, { cookie: foreign }))).status, 404)

  t.mock.property(process, 'env', { ...process.env,
    KANSHAN_CARD_MODEL_API_KEY: 'structured-test', KANSHAN_CARD_MODEL_BASE_URL: 'https://model.example/v1',
    KANSHAN_CARD_MODEL_ID: 'test', KANSHAN_CARD_MODEL_JSON_SCHEMA: 'true',
  })
  model.mock.mockImplementation(async (_url, options) => {
    const body = JSON.parse(options.body)
    assert.equal(body.response_format.json_schema.name, 'kanshan_experience_discussion')
    return modelReply(JSON.stringify({ content: '这条原文建议先展示最匹配岗位的项目。' }))
  })
  const grounded = await data(await POST(request(payload, { cookie })))
  assert.equal(grounded.basis, 'excerpt')
  assert.match(grounded.content, /匹配岗位/)
})

test('a share draft sends only practice evidence to the writing model', async t => {
  const cookie = await sessionCookie()
  const { POST } = await import('../app/api/share-draft/route.ts')
  t.mock.property(process, 'env', { ...process.env,
    KANSHAN_CARD_MODEL_API_KEY: 'structured-test', KANSHAN_CARD_MODEL_BASE_URL: 'https://model.example/v1',
    KANSHAN_CARD_MODEL_ID: 'test', KANSHAN_CARD_MODEL_JSON_SCHEMA: 'true',
  })
  const model = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const body = JSON.parse(options.body)
    assert.equal(body.response_format.json_schema.name, 'kanshan_share_draft')
    const evidence = JSON.parse(body.messages[1].content)
    assert.equal(evidence.actualAction, '留了十五分钟听歌。')
    assert.deepEqual(evidence.records, ['我感觉那晚刷手机的时间变短了。'])
    assert.doesNotMatch(body.messages[1].content, /仅自己可见|零点强制锁机/)
    return modelReply(JSON.stringify({ title: '晚间留一点自己的时间', body: '我先试了十五分钟，只留给自己听歌。\n\n那晚我感觉刷手机的时间比平常短。' }))
  })
  const payload = {
    topic: '晚间时间', actualAction: '留了十五分钟听歌。', records: ['我感觉那晚刷手机的时间变短了。'],
    privateNote: '仅自己可见', action: '零点强制锁机',
  }
  const draft = await data(await POST(request(payload, { cookie })))
  assert.match(draft.body, /只留给自己听歌/)
  assert.equal((await POST(request({ topic: '晚间时间' }, { cookie }))).status, 400)
  assert.equal(model.mock.callCount(), 1)
})

test('a vague follow-up keeps the conversation topic in the message and history list', async t => {
  const cookie = await sessionCookie()
  const topic = {
    title: '工业设计投递未被查看，该怎么跟进？',
    summary: '用户向造型和 CMF 岗位投递后看到不少简历未被查看，想了解该怎么跟进。',
  }
  t.mock.property(process, 'env', { ...process.env,
    KANSHAN_CARD_MODEL_API_KEY: 'structured-test', KANSHAN_CARD_MODEL_BASE_URL: 'https://model.example/v1',
    KANSHAN_CARD_MODEL_ID: 'test', KANSHAN_CARD_MODEL_JSON_SCHEMA: 'true',
  })
  const plannerInputs = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const body = JSON.parse(options.body)
    if (body.response_format?.json_schema.name === 'kanshan_chat_search') {
      plannerInputs.push(JSON.parse(body.messages[1].content))
      return modelReply(JSON.stringify({ query: null, topic: plannerInputs.length === 1 ? topic : null }))
    }
    return modelReply('我们先聊聊怎么跟进投递。')
  })
  const first = await data(await handlers.POST(request({
    requestId: 'topic-first', content: '我投了不少造型和 CMF 岗位，但是很多简历一直未查看。', useZhihuKnowledge: true,
  }, { cookie })))
  const conversationId = first.conversationId
  const followUp = await data(await handlers.POST(request({
    requestId: 'topic-followup', conversationId, content: '可以呀，你有什么建议？', useZhihuKnowledge: true,
  }, { cookie })))
  assert.deepEqual(plannerInputs[1].previousTopic, topic)
  assert.deepEqual(followUp.assistantMessage.conversationTopic, topic)
  const restored = await data(handlers.GET(request(undefined, { cookie, conversationId })))
  assert.deepEqual(restored.messages.at(-1).conversationTopic, topic)
  const { GET } = await import('../app/api/conversations/route.ts')
  const result = await data(GET(new Request('http://localhost/api/conversations', { headers: { cookie } })))
  assert.equal(result.conversations[0].title, topic.title)
  assert.equal(result.conversations[0].preview, topic.summary)
})

test('practice readiness follows the current conversation and survives a missing search result', async t => {
  const cookie = await sessionCookie()
  t.mock.property(process, 'env', { ...process.env,
    KANSHAN_CARD_MODEL_API_KEY: 'structured-test', KANSHAN_CARD_MODEL_BASE_URL: 'https://model.example/v1',
    KANSHAN_CARD_MODEL_ID: 'test', KANSHAN_CARD_MODEL_JSON_SCHEMA: 'true',
  })
  const question = '读书时，最常打断你的是什么？'
  const firstAction = '下次阅读前，先把消息提醒静音十分钟。'
  let planned = { kind: 'clarify', question }
  let query = '读书 专注'
  let latestPlanInput
  let prompt
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (new URL(url).pathname.includes('zhihu_search')) return Response.json({ Code: 0, Data: { Items: [] } })
    const body = JSON.parse(options.body)
    if (body.response_format?.json_schema.name === 'kanshan_chat_search') {
      latestPlanInput = JSON.parse(body.messages[1].content)
      return modelReply(JSON.stringify({ query, practice: planned }))
    }
    if (body.response_format?.json_schema.name === 'kanshan_practice_plan') {
      assert.equal(JSON.parse(body.messages[1].content).firstAction, firstAction)
      return modelReply(JSON.stringify({
        title: '静音阅读', goal: '阅读时更专心', action: firstAction, period: '试一次', frequency: '本次读完后',
      }))
    }
    prompt = body.messages[0].content
    return modelReply(planned.kind === 'clarify' ? question : firstAction)
  })
  let conversationId
  async function say(requestId, content) {
    const turn = await data(await handlers.POST(request({
      requestId, content, useZhihuKnowledge: true, ...(conversationId && { conversationId }),
    }, { cookie })))
    conversationId = turn.conversationId
    return turn.assistantMessage
  }
  assert.deepEqual((await say('practice-goal', '我想读书时更专心。')).practiceDecision, { kind: 'clarify', question })
  assert.ok(prompt.includes(question))

  planned = { kind: 'offer', goalEvidence: '读书时更专心', contextEvidence: '老被群消息打断', firstAction }
  const offer = await say('practice-obstacle', '读到一半老被群消息打断。')
  assert.equal(offer.knowledgeStatus, 'no_match')
  assert.deepEqual(offer.practiceDecision, { kind: 'offer', firstAction })
  assert.ok(prompt.includes(firstAction))
  const restored = await data(handlers.GET(request(undefined, { cookie, conversationId })))
  assert.deepEqual(restored.messages.at(-1).practiceDecision, offer.practiceDecision)
  const drafts = await import('../app/api/plan-draft/route.ts')
  const draft = await data(await drafts.POST(request({ mode: 'create', messages: restored.messages, firstAction }, { cookie })))
  assert.equal(draft.action, firstAction)

  assert.deepEqual((await say('practice-accept', '可以的')).practiceDecision, offer.practiceDecision)
  assert.deepEqual(latestPlanInput.previousDecision, offer.practiceDecision)
  planned = { ...planned, kind: 'draft', requestEvidence: '给今天聊的内容做一份计划' }
  query = null
  const explicit = await say('practice-explicit-draft', '你能帮我给今天聊的内容做一份计划吗')
  assert.deepEqual(explicit.practiceDecision, { kind: 'draft', firstAction })
  assert.equal(explicit.content, '我来把刚才聊的内容整理成一份实践草案。')
  assert.deepEqual((await say('practice-no-second-draft', '明白了，我平常读的是纸质书。')).practiceDecision, offer.practiceDecision)
  assert.equal((await say('practice-decline', '先不做计划，我只想聊聊。')).practiceDecision, undefined)
  planned = { ...planned, contextEvidence: '我每天都在地铁上读书' }
  assert.equal((await say('practice-invented-detail', '再聊聊读书吧。')).practiceDecision, undefined)
})

test('knowledge mode skips greetings and gives an honest plain reply when search is unavailable', async t => {
  const cookie = await sessionCookie()
  const order = []
  t.mock.property(process, 'env', { ...process.env,
    KANSHAN_CARD_MODEL_API_KEY: 'structured-test', KANSHAN_CARD_MODEL_BASE_URL: 'https://model.example/v1',
    KANSHAN_CARD_MODEL_ID: 'test', KANSHAN_CARD_MODEL_JSON_SCHEMA: 'true',
  })
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (new URL(url).pathname.includes('zhihu_search')) {
      order.push('search')
      return new Response(null, { status: 503 })
    }
    const body = JSON.parse(options.body)
    if (body.response_format?.json_schema.name === 'kanshan_chat_search') {
      order.push('plan')
      return modelReply('{"query":"求职 投递"}')
    }
    order.push('plain')
    return modelReply('可以先聊聊你主要在投哪类岗位。')
  })
  const hello = await data(await handlers.POST(request({
    requestId: 'knowledge-hello', content: '你好！', useZhihuKnowledge: true,
  }, { cookie })))
  assert.equal(hello.assistantMessage.knowledgeStatus, 'skipped')
  const result = await data(await handlers.POST(request({
    requestId: 'knowledge-unavailable', content: '我最近在投简历但没回应，该怎么调整？', useZhihuKnowledge: true,
  }, { cookie })))
  assert.deepEqual(order, ['plain', 'plan', 'search', 'plain'])
  assert.equal(result.assistantMessage.knowledgeStatus, 'unavailable')
  assert.equal(result.assistantMessage.sources, undefined)
})

test('429 stops all later calls and allows an explicit idempotent retry without saving a partial turn', async t => {
  const scenarios = [
    { stage: 'reference', order: ['reference'], retryAfter: '60', expectedWait: 60 },
    { stage: 'search', order: ['reference', 'search'] },
    { stage: 'grounded', order: ['reference', 'search', 'grounded'], date: true, accept: 'text/event-stream' },
    { stage: 'reference', order: ['reference'], structured: true },
    { stage: 'answer', order: ['answer'], retryAfter: 'tomorrow', accept: 'application/x-ndjson' },
    { stage: 'suggested_actions', order: ['answer', 'suggested_actions'], retryAfter: '0', expectedWait: 0 },
  ]
  for (const scenario of scenarios) {
    await t.test(JSON.stringify(scenario), async t => {
      t.mock.property(process, 'env', { ...process.env,
        KANSHAN_CARD_MODEL_API_KEY: scenario.structured ? 'structured-test' : '',
        KANSHAN_CARD_MODEL_BASE_URL: 'https://model.example/v1',
        KANSHAN_CARD_MODEL_ID: 'structured',
      })
      const cookie = await sessionCookie()
      const requestId = randomUUID()
      const content = '这是仅用于验证脱敏的用户正文'
      const order = []
      const warn = t.mock.method(console, 'warn', () => {})
      const retryDate = new Date(Date.now() + 180_000).toUTCString()
      let rateLimited = true
      t.mock.method(globalThis, 'fetch', async (url, options) => {
        const search = new URL(url).pathname.includes('zhihu_search')
        const prompt = search ? '' : JSON.parse(options.body).messages[0].content
        const stage = search ? 'search' : prompt.includes('独立判断知乎检索') ? 'reference'
          : prompt.includes('优先使用真正相关') ? 'grounded'
          : prompt.includes('识别当前一轮') ? 'suggested_actions' : 'answer'
        order.push(stage)
        if (rateLimited && stage === scenario.stage) {
          const retryAfter = scenario.date ? retryDate : scenario.retryAfter
          return Response.json({ error: { code: 'rate_limit_exceeded', message: content }, accessSecret: 'test-secret' }, {
            status: 429,
            headers: {
              'X-Request-Id': 'upstream-test-123',
              'Set-Cookie': 'secret-cookie=1',
              ...(retryAfter && { 'Retry-After': retryAfter }),
            },
          })
        }
        if (stage === 'reference') return modelReply('{"query":"求职 投递"}')
        if (stage === 'search') return Response.json({ Code: 0, Data: { Items: [
          { Title: '求职做法', Url: 'https://www.zhihu.com/question/12/answer/34', ContentText: '记录目标岗位和反馈。' },
        ] } })
        if (stage === 'grounded') return modelReply('{"citations":[{"number":1,"quote":"记录目标岗位"}],"answer":"可以先记录目标岗位。"}')
        if (stage === 'suggested_actions') return modelReply('{"actions":[]}')
        return modelReply('可以先记录目标岗位。')
      })
      const input = { requestId, content, useZhihuKnowledge: scenario.order.includes('reference'), includeSuggestedActions: true }
      const response = await handlers.POST(request(input, { cookie, accept: scenario.accept }))
      let envelope
      if (scenario.accept) {
        assert.equal(response.status, 200)
        const body = await response.text()
        const final = JSON.parse(body.trim().split('\n').at(-1).replace(/^data: /, ''))
        assert.equal(final.type, scenario.accept === 'text/event-stream' ? 'error' : 'final')
        assert.equal(final.status, 429)
        envelope = final.envelope
      } else {
        assert.equal(response.status, 429)
        assert.equal(response.headers.get('Retry-After'), scenario.expectedWait === undefined ? null : String(scenario.expectedWait))
        envelope = await response.json()
      }
      assert.deepEqual(order, scenario.order)
      assert.equal(envelope.ok, false)
      assert.equal(envelope.data, null)
      assert.equal(envelope.error.code, 'RATE_LIMITED')
      if (scenario.date) {
        assert.ok(envelope.error.retryAfterSeconds >= 178 && envelope.error.retryAfterSeconds <= 180)
      } else {
        assert.equal(envelope.error.retryAfterSeconds, scenario.expectedWait)
      }
      assert.equal(warn.mock.callCount(), 1)
      const [, log] = warn.mock.calls[0].arguments
      assert.deepEqual(log, {
        requestId, stage: scenario.stage, upstreamStatus: 429,
        upstreamCode: 'rate_limit_exceeded', upstreamRequestId: 'upstream-test-123',
        ...(scenario.date ? { retryAfter: retryDate } : scenario.expectedWait !== undefined ? { retryAfter: scenario.retryAfter } : {}),
      })
      assert.doesNotMatch(JSON.stringify(envelope), /upstream-test|test-secret|secret-cookie|仅用于验证/)
      const store = createStore(dbPath)
      try {
        assert.equal(store.getConversationTurn(cookie.split('=')[1], requestId), null)
      } finally {
        store.close()
      }
      rateLimited = false
      const turn = await data(await handlers.POST(request(input, { cookie })))
      const calls = order.length
      assert.deepEqual(await data(await handlers.POST(request(input, { cookie }))), turn)
      assert.equal(order.length, calls)
    })
  }
})

test('grounded replies emit verified prose before the final save', async t => {
  const cookie = await sessionCookie()
  t.mock.property(process, 'env', { ...process.env,
    KANSHAN_CARD_MODEL_API_KEY: 'structured-test', KANSHAN_CARD_MODEL_BASE_URL: 'https://model.example/v1',
    KANSHAN_CARD_MODEL_ID: 'test', KANSHAN_CARD_MODEL_JSON_SCHEMA: 'true',
  })
  const url = 'https://www.zhihu.com/question/12/answer/34'
  let finish
  const encode = new TextEncoder()
  const encodeDelta = content => encode.encode('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n')
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    if (new URL(input).pathname.includes('zhihu_search')) return Response.json({ Code: 0, Data: { Items: [
      { Title: '求职投递做法', Url: url, ContentText: '记录目标岗位和每次投递后的反馈。' },
    ] } })
    const body = JSON.parse(options.body)
    if (body.response_format?.json_schema.name === 'kanshan_chat_search') return modelReply('{"query":"求职 投递"}')
    assert.equal(body.stream, true)
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encodeDelta('{"citations":[{"number":1,"quote":"记录目标岗位和每次投递后的反馈"}],"answer":"先把'))
        finish = () => {
          controller.enqueue(encodeDelta('最近的投递记下来。"}'))
          controller.enqueue(encode.encode('data: [DONE]\n\n'))
          controller.close()
        }
      },
    }), { headers: { 'Content-Type': 'text/event-stream' } })
  })
  const response = await handlers.POST(new Request('http://localhost/api/conversation', {
    method: 'POST', headers: { cookie, Accept: 'application/x-ndjson', 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId: 'grounded-stream', useZhihuKnowledge: true, content: '投了好多简历都没回应' }),
  }))
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  const frames = []
  try {
    while (!frames.some(frame => frame.type === 'preview')) {
      const { done, value } = await reader.read()
      assert.equal(done, false)
      frames.push(...value.trim().split('\n').map(JSON.parse))
    }
    assert.deepEqual(frames.map(frame => frame.stage ?? frame.text), ['searching', 'writing', '先把'])
    const { store } = await import('../lib/store-instance.mjs')
    assert.equal(store.getConversationTurn(cookie.split('=')[1], 'grounded-stream'), null)
    finish()
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      frames.push(...chunk.value.trim().split('\n').map(JSON.parse))
    }
    assert.equal(frames.at(-1).type, 'final')
    const saved = frames.at(-1).envelope.data.assistantMessage
    assert.equal(saved.content, '先把最近的投递记下来。')
    assert.equal(saved.sources[0].url, url)
  } finally {
    await reader.cancel()
  }
})
