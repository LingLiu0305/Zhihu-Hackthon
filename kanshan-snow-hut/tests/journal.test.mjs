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

const temp = mkdtempSync(join(tmpdir(), 'kanshan-journal-route-test-'))
const dbPath = join(temp, 'journal.sqlite')
process.env.KANSHAN_DB_PATH = dbPath
const sessionA = '11111111-1111-4111-8111-111111111111'
const sessionB = '22222222-2222-4222-8222-222222222222'
const store = createStore(dbPath)
let handlers

test.before(async () => {
  handlers = await import('../app/api/journal/route.ts')
  seedExplore({ id: 'exp-journal-a', sessionId: sessionA, originalAnswerUrl: 'https://www.zhihu.com/answer/101', cardId: 'card-a', sourceUrl: 'https://www.zhihu.com/answer/201' })
  seedExplore({ id: 'exp-journal-b', sessionId: sessionA, originalAnswerUrl: 'https://www.zhihu.com/answer/102', cardId: 'card-b', sourceUrl: 'https://www.zhihu.com/answer/202' })
  seedExplore({ id: 'exp-session-b', sessionId: sessionB, originalAnswerUrl: 'https://www.zhihu.com/answer/301', cardId: 'card-session-b', sourceUrl: 'https://www.zhihu.com/answer/401' })
})

test.after(() => {
  store.close()
  rmSync(temp, { recursive: true, force: true })
})

function request(body, cookie = sessionA) {
  return new Request('http://localhost/api/journal', {
    method: body ? 'POST' : 'GET',
    headers: { cookie: `kanshan_session=${cookie}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
}

function seedExplore({ id, sessionId, originalAnswerUrl, cardId, sourceUrl }) {
  store.createExploration({
    id,
    sessionId,
    requestId: `request-${id}`,
    goal: { question: '尝试早起', intent: '找到适合自己的方法', originalAnswerUrl },
    originalAnswerUrl,
  })
  const task = store.claimNext()
  assert.equal(task.id, id)
  assert.equal(store.finishExploration({
    id,
    leaseToken: task.leaseToken,
    cards: [{ id: cardId, title: `卡片 ${cardId}`, summary: '摘要', condition: '条件', reason: '理由', sourceUrl, demo: false }],
    cardMode: 'model',
  }), true)
}

function entry() {
  return { goal: '尝试早起', tried: '设置闹钟', analysis: '逐步提前', next: '今晚提前十分钟', time: '2026-12-01T00:00:00.000Z' }
}

test('journal route returns the original saved entry for duplicate entryId submissions', async () => {
  const payload = { entryId: 'entry-retry', exploreId: 'exp-journal-a', usedCardIds: ['card-a'], entry: entry() }
  const first = await handlers.POST(request(payload))
  const replay = await handlers.POST(request(payload))
  assert.equal(first.status, 200)
  assert.deepEqual((await replay.json()).data, (await first.json()).data)
  assert.equal((await (await handlers.GET(request())).json()).data.history.length, 1)
})

test('journal route rejects a card ID belonging to another exploration round', async () => {
  const response = await handlers.POST(request({
    entryId: 'entry-invalid-card', exploreId: 'exp-journal-a', usedCardIds: ['card-b'], entry: entry(),
  }))
  assert.equal(response.status, 400)
  assert.equal((await response.json()).error.code, 'CARD_NOT_IN_EXPLORE')
})

test('journal route snapshots original answer and selected card source', async () => {
  const response = await handlers.POST(request({
    entryId: 'entry-snapshot', exploreId: 'exp-journal-a', usedCardIds: ['card-a'], entry: entry(),
  }))
  assert.equal(response.status, 200)
  const saved = (await response.json()).data.entry
  assert.equal(saved.originalAnswerUrl, 'https://www.zhihu.com/answer/101')
  assert.deepEqual(saved.references, [{ id: 'card-a', title: '卡片 card-a', sourceUrl: 'https://www.zhihu.com/answer/201' }])
  assert.equal((await (await handlers.GET(request())).json()).data.history[0].references[0].sourceUrl, 'https://www.zhihu.com/answer/201')
})

test('journal route isolates saved entries and exploration sources by session', async () => {
  const foreignExplore = await handlers.POST(request({
    entryId: 'entry-foreign', exploreId: 'exp-session-b', usedCardIds: ['card-session-b'], entry: entry(),
  }, sessionA))
  assert.equal(foreignExplore.status, 400)
  const ownSave = await handlers.POST(request({ entryId: 'entry-own', entry: entry() }, sessionA))
  assert.equal(ownSave.status, 200)
  assert.equal((await (await handlers.GET(request(undefined, sessionB))).json()).data.history.length, 0)
  assert.equal((await (await handlers.GET(request(undefined, sessionA))).json()).data.history.length, 3)
})
