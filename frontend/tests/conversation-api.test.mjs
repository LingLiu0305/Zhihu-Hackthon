import test from 'node:test'
import assert from 'node:assert/strict'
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
