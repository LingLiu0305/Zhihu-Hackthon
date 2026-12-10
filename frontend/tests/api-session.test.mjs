import test from 'node:test'
import assert from 'node:assert/strict'
import { request } from '../src/services/api.js'

test('concurrent requests wait for one anonymous session before reaching the API', async (t) => {
  const calls = []
  let completeSession
  const session = new Promise(resolve => { completeSession = resolve })
  const success = () => Response.json({ ok: true, data: {} })
  t.mock.method(globalThis, 'fetch', async (path) => {
    calls.push(path)
    return path === '/api/conversation' ? session : success()
  })

  const journal = request('/api/journal')
  const question = request('/api/questions')
  const initialCalls = [...calls]
  completeSession(success())
  await Promise.all([journal, question])
  assert.deepEqual(initialCalls, ['/api/conversation'])
  assert.deepEqual(calls, ['/api/conversation', '/api/journal', '/api/questions'])
})
