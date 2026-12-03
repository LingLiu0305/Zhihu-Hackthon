import test from 'node:test'
import assert from 'node:assert/strict'
import { getConversation } from '../src/services/conversation.js'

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
