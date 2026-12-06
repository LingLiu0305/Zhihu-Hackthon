import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const base = process.argv[2] ?? 'http://127.0.0.1:8787'
const url = new URL('/api/practices', base)

async function send(session, method, payload, status = 200) {
  const response = await fetch(url, {
    method,
    headers: {
      ...(session.cookie && { Cookie: session.cookie }),
      ...(payload && { 'Content-Type': 'application/json' }),
    },
    body: payload && JSON.stringify(payload),
  })
  session.cookie ||= response.headers.get('set-cookie')?.split(';')[0]
  const body = await response.json()
  assert.equal(response.status, status, JSON.stringify(body))
  assert.equal(body.ok, status < 400)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  return body.ok ? body.data : body.error
}

const a = {}
const b = {}
assert.deepEqual((await send(a, 'GET')).practices, [])
assert.deepEqual((await send(b, 'GET')).practices, [])
assert.ok(a.cookie && b.cookie && a.cookie !== b.cookie)

const id = randomUUID()
const now = new Date().toISOString()
const ready = { id, title: '调整阅读节奏', action: '读两段后休息', status: 'ready', records: [], versions: [],
  source: { id: 'answer-456', title: '阅读经验', url: 'https://www.zhihu.com/question/123/answer/456' } }
const put = (practice, revision, status) => send(a, 'PUT', { practice, revision }, status)
assert.equal((await put({ ...ready, title: '' }, 0, 400)).code, 'BAD_REQUEST')
assert.equal((await put(ready, 0)).practice.revision, 1)
assert.equal((await put(ready, 0)).practice.revision, 1)
const edited = { ...ready, title: '试试短段落阅读' }
assert.equal((await put(edited, 1)).practice.revision, 2)
assert.equal((await send(b, 'PUT', { practice: edited, revision: 2 }, 404)).code, 'PRACTICE_NOT_FOUND')
assert.equal((await send(b, 'DELETE', { id, revision: 2 }, 404)).code, 'PRACTICE_NOT_FOUND')
assert.equal((await send(a, 'DELETE', { id, revision: 2 })).revision, 3)
assert.equal((await send(a, 'DELETE', { id, revision: 2 })).revision, 3)
assert.deepEqual((await send(a, 'GET')).practices, [])
assert.equal((await put(edited, 3)).practice.revision, 4)

const active = { ...edited, status: 'active', startedAt: now }
assert.equal((await put(active, 4)).practice.revision, 5)
assert.equal((await put({ ...active, frequency: '每天' }, 4, 409)).code, 'REQUEST_CONFLICT')
assert.equal((await send(a, 'DELETE', { id, revision: 5 }, 409)).code, 'PRACTICE_STATE_CONFLICT')
const withRecord = { ...active, records: [{ id: randomUUID(), text: '两段后休息，读得更稳', time: now, version: 1 }] }
assert.equal((await put(withRecord, 5)).practice.revision, 6)
assert.equal((await put(withRecord, 5)).practice.records.length, 1)
const paused = { ...withRecord, status: 'paused', action: '读四段后休息',
  versions: [{ version: 1, from: active.action, to: '读四段后休息', reason: '两段读完仍能集中', time: now }] }
assert.equal((await put({ ...withRecord, status: 'paused' }, 6)).practice.revision, 7)
assert.equal((await put(paused, 7)).practice.revision, 8)
const resumed = { ...paused, status: 'active', resumedAt: now }
assert.equal((await put(resumed, 8)).practice.revision, 9)
assert.equal((await put({ ...resumed, status: 'ended' }, 9, 400)).code, 'BAD_REQUEST')
const ended = { ...resumed, status: 'ended', endedAt: now,
  review: { attempted: '尝试过', result: '有一点帮助', next: '以后可以再试', summary: '短段落有效' } }
const { practice } = await put(ended, 9)
assert.equal(practice.revision, 10)
assert.deepEqual((await send({ cookie: a.cookie }, 'GET')).practices, [practice])
assert.deepEqual((await send(b, 'GET')).practices, [])
console.log('实践 HTTP 联调通过：创建、重试、编辑、删除与撤销、开始、反馈、搁置、改案、恢复、结束、重读和会话隔离。')
