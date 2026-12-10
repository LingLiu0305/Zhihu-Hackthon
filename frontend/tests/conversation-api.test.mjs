import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeConversationPlan } from '../src/services/conversationPlan.js'
import { getConversation, postConversation } from '../src/services/conversation.js'

test('empty non-JSON conversation response keeps a concise retryable error', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response('', {
    status: 500,
    headers: { 'content-type': 'text/plain' },
  })
  try {
    await assert.rejects(getConversation(null), error => {
      assert.equal(error.code, 'INVALID_RESPONSE')
      assert.equal(error.status, 500)
      assert.equal(error.message, '聊天服务暂时无法读取数据，请确认服务运行后重试。')
      assert.equal(error.message.includes('Unexpected end of JSON input'), false)
      return true
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('restored and newly received sources stay separate from the reply body', async t => {
  const source = {
    sourceId: 'src_1',
    title: '高效复习',
    url: 'https://www.zhihu.com/question/42/answer/81?utm_source=fixture',
  }
  const userMessage = { messageId: 'u', role: 'user', content: '怎么复习？', createdAt: '2026-12-06' }
  const assistantMessage = {
    messageId: 'a', role: 'assistant', createdAt: '2026-12-06',
    content: `先回顾错题。\n\n${source.title}：${source.url}`,
    sources: [source],
  }
  t.mock.method(globalThis, 'fetch', async (_url, options) => Response.json({
    ok: true,
    data: options.method === 'POST'
      ? { conversationId: 'c', userMessage, assistantMessage: { ...assistantMessage, content: '先回顾错题。' } }
      : { conversationId: 'c', messages: [userMessage, assistantMessage] },
  }))
  const restored = await getConversation('c')
  const sent = await postConversation({ requestId: 'r', content: userMessage.content, conversationId: 'c' })
  assert.equal(restored.messages[1].content, '先回顾错题。')
  assert.deepEqual(restored.messages, [userMessage, sent.assistantMessage])
  assert.deepEqual(sent.assistantMessage.sources, [source])
})

test('restoring a text-only study plan extracts schedules while keeping surrounding conversation', async t => {
  const message = {
    messageId: 'a', role: 'assistant', createdAt: '2026-12-06',
    content: '先从短时专注开始。\n\n**每天的复习模板（约 40 分钟）**\n1. 第 1 轮：闭卷回忆。\n2. 第 2 轮：复习错题。\n\n**考前怎么推进**\n- 考前一周：重点练真题。\n- 考前一天：回看易错点。\n\n你考哪门科目？可以再细化每天的安排。',
  }
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    ok: true, data: { conversationId: 'c', messages: [message] },
  }))
  const { messages: [reply] } = await getConversation('c')
  assert.equal(reply.plan.title, '复习计划')
  assert.equal(reply.plan.timing, '约 40 分钟')
  assert.deepEqual(reply.plan.sections[1].steps[0], { label: '考前一周', detail: '重点练真题。' })
  assert.equal(reply.content, '先从短时专注开始。')
  assert.equal(reply.plan.followUp, '你考哪门科目？可以再细化每天的安排。')
})

test('a harness text reply cannot be converted to an unapproved plan card', async () => {
  const text = '**习惯计划**\n1. 先放下手机\n2. 关灯'
  const converted = normalizeConversationPlan({ role: 'assistant', content: text, harnessAction: 'reply' })
  assert.equal(converted.plan, undefined)
  assert.equal(converted.content, text)
})

test('a fragmented reply stream previews the text and returns the final authoritative message', async t => {
  const encoder = new TextEncoder()
  const preview = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(options.headers.Accept, 'application/x-ndjson')
    const data = {
      conversationId: 'stream-test', userMessage: { role: 'user' },
      assistantMessage: { role: 'assistant', content: '第一句。第二句。' },
    }
    const bytes = encoder.encode(JSON.stringify({ type:'preview', text:'第一句。' }) + '\n' +
      JSON.stringify({ type:'final', status:200, envelope:{ ok:true, data } }) + '\n')
    return new Response(new ReadableStream({ start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    } }), { headers: { 'content-type': 'application/x-ndjson' } })
  })
  const result = await postConversation({ requestId:'stream-test', content:'你好', onPreview:text => preview.push(text) })
  assert.deepEqual(preview, ['第一句。'])
  assert.equal(result.assistantMessage.content, '第一句。第二句。')
})
