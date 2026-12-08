import assert from 'node:assert/strict'
import test from 'node:test'
import { readConversationStream } from '../src/services/conversationStream.js'

const bytes = text => new TextEncoder().encode(text)
const body = (...parts) => new ReadableStream({
  start(controller) {
    for (const part of parts) controller.enqueue(part)
    controller.close()
  },
})

test('decodes split text and reports stages before the final receipt', async () => {
  const data = bytes('{"type":"stage","stage":"searching"}\n{"type":"preview","text":"你好吗"}\n{"type":"final","status":200,"envelope":{"ok":true}}')
  const split = bytes('{"type":"stage","stage":"searching"}\n{"type":"preview","text":"').length + 1
  const events = []
  const final = await readConversationStream(body(data.slice(0, split), data.slice(split)), frame => events.push(frame))
  assert.deepEqual(events, [{ type: 'stage', stage: 'searching' }, { type: 'preview', text: '你好吗' }])
  assert.equal(final.status, 200)
})

test('an incomplete reply is rejected even when a preview already arrived', async () => {
  const events = []
  await assert.rejects(readConversationStream(body(bytes('{"type":"preview","text":"未完成"}\n')), frame => events.push(frame)), /回复中断/)
  assert.equal(events[0].text, '未完成')
})
