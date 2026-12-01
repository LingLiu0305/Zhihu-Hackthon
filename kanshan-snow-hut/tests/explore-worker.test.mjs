import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { createStore } from '../lib/store.mjs'
import { acceptExplore } from '../lib/explore-queue.mjs'
import { requestCardModelJson } from '../lib/card-model.ts'
import { processNextExplore, searchAndCurate } from '../worker/explore.mjs'

const temp = mkdtempSync(join(tmpdir(), 'kanshan-worker-test-'))
test.after(() => rmSync(temp, { recursive: true, force: true }))

const goal = { question: '熬夜', intent: '减少睡前刷屏', originalAnswerUrl: null }

test('explore request returns an ID without waiting for external search', async () => {
  const store = createStore(join(temp, 'fast.sqlite'))
  let searchStarted = false
  const response = await acceptExplore(new Request('http://local/api/explore', {
    method: 'POST', body: JSON.stringify({ goal, requestId: 'r-fast' }),
  }), 'session-a', store)
  assert.equal(response.status, 200)
  const accepted = await response.json()
  assert.equal(accepted.data.exploreId.startsWith('exp_'), true)
  assert.equal(searchStarted, false)
  assert.equal(store.listExplorations('session-a')[0].status, 'exploring')
  const replay = await acceptExplore(new Request('http://local/api/explore', {
    method: 'POST', body: JSON.stringify({ goal, requestId: 'r-fast' }),
  }), 'session-a', store)
  assert.equal((await replay.json()).data.exploreId, accepted.data.exploreId)
  assert.equal(store.listExplorations('session-a').length, 1)
  const conflict = await acceptExplore(new Request('http://local/api/explore', {
    method: 'POST', body: JSON.stringify({ goal: { ...goal, question: '另一个目标' }, requestId: 'r-fast' }),
  }), 'session-a', store)
  assert.equal(conflict.status, 409)
  const otherSession = await acceptExplore(new Request('http://local/api/explore', {
    method: 'POST', body: JSON.stringify({ goal, requestId: 'r-fast' }),
  }), 'session-b', store)
  assert.notEqual((await otherSession.json()).data.exploreId, accepted.data.exploreId)
  store.close()
})

test('a worker writes returned results to the shared SQLite store', async () => {
  const store = createStore(join(temp, 'worker.sqlite'))
  const { record } = store.createExploration({ id: 'exp-worker', sessionId: 'session-a', requestId: 'r-worker', goal })
  const completed = await processNextExplore(store, {
    now: 1_000,
    clock: () => 1_000,
    leaseMs: 120_000,
    search: async () => [{ id: 'f1', title: '卡片', summary: '摘要', condition: '适用', reason: '原因', sourceUrl: 'https://www.zhihu.com/answer/1', demo: false }],
  })
  assert.equal(completed, true)
  assert.equal(store.getExploration('session-a', record.id).status, 'returned')
  assert.equal(store.getExploration('session-a', record.id).cardsFound, 1)
  store.close()
})

test('searchAndCurate returns model cards with this-round sources', async () => {
  const candidates = [{ sourceId: 'src-a', title: '睡前收尾', excerpt: '设备放卧室外充电。', url: 'https://www.zhihu.com/answer/44' }]
  const result = await searchAndCurate(goal, {
    searchCandidates: async () => candidates,
    requestJson: async () => ({ cards: [{ sourceId: 'src-a', title: '设备离开卧室', summary: '睡前把设备放在卧室外。', condition: '睡前容易刷屏时', reason: '减少继续使用设备的机会。' }] }),
  })
  assert.equal(result.cardMode, 'model')
  assert.equal(result.cards[0].sourceUrl, candidates[0].url)
})

test('external card model success is wired into validated model cards', async () => {
  const candidates = [{ sourceId: 'src-external', title: '睡前设备管理', excerpt: '睡前设备充电。', url: 'https://www.zhihu.com/answer/45' }]
  const result = await searchAndCurate(goal, {
    searchCandidates: async () => candidates,
    requestJson: messages => requestCardModelJson(messages, {
      env: {
        KANSHAN_CARD_MODEL_API_KEY: 'test-key',
        KANSHAN_CARD_MODEL_BASE_URL: 'https://model.example/v1',
        KANSHAN_CARD_MODEL_ID: 'test-model',
      },
      fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ cards: [{
        sourceId: 'src-external', title: '设备离开卧室', summary: '睡前把设备放到卧室外充电。', condition: '睡前容易刷屏时', reason: '减少床边设备带来的干扰。',
      }] }) } }] }), { status: 200 }),
    }),
  })
  assert.equal(result.cardMode, 'model')
  assert.equal(result.cards[0].sourceUrl, candidates[0].url)
  assert.equal(result.cards[0].demo, false)
})

test('external card model request failure produces the existing excerpt fallback', async () => {
  const candidates = [{ sourceId: 'src-external-fail', title: '睡前设备管理', excerpt: '睡前设备充电。', url: 'https://www.zhihu.com/answer/46' }]
  const result = await searchAndCurate(goal, {
    searchCandidates: async () => candidates,
    requestJson: messages => requestCardModelJson(messages, {
      env: {
        KANSHAN_CARD_MODEL_API_KEY: 'test-key',
        KANSHAN_CARD_MODEL_BASE_URL: 'https://model.example/v1',
        KANSHAN_CARD_MODEL_ID: 'test-model',
      },
      fetchImpl: async () => new Response('{}', { status: 503 }),
    }),
  })
  assert.equal(result.cardMode, 'search_excerpt')
  assert.equal(result.cards[0].sourceUrl, candidates[0].url)
  assert.match(result.cards[0].reason, /搜索摘要/)
})

test('searchAndCurate falls back to honest search excerpt cards after model failure', async () => {
  const candidates = [{ sourceId: 'src-a', title: '睡前收尾', excerpt: '设备放卧室外充电。', url: 'https://www.zhihu.com/answer/44' }]
  const result = await searchAndCurate(goal, {
    searchCandidates: async () => candidates,
    requestJson: async () => { throw Object.assign(new Error('知乎直答暂不可用'), { code: 'RETRIEVE_FAILED' }) },
  })
  assert.equal(result.cardMode, 'search_excerpt')
  assert.equal(result.cards[0].sourceUrl, candidates[0].url)
  assert.equal(result.cards[0].condition, '原文未说明')
})

test('searchAndCurate falls back when the model references an unknown source ID', async () => {
  const candidates = [{ sourceId: 'src-a', title: '睡前收尾', excerpt: '设备放卧室外充电。', url: 'https://www.zhihu.com/answer/44' }]
  const result = await searchAndCurate(goal, {
    searchCandidates: async () => candidates,
    requestJson: async () => ({ cards: [{ sourceId: 'src-other-round', title: '卡片', summary: '摘要', condition: '原文未说明', reason: '原因' }] }),
  })
  assert.equal(result.cardMode, 'search_excerpt')
  assert.equal(result.cards[0].sourceUrl, candidates[0].url)
})

test('searchAndCurate does not hide unexpected programming errors as source fallback', async () => {
  const candidates = [{ sourceId: 'src-a', title: '睡前收尾', excerpt: '设备放卧室外充电。', url: 'https://www.zhihu.com/answer/44' }]
  await assert.rejects(() => searchAndCurate(goal, {
    searchCandidates: async () => candidates,
    requestJson: async () => { throw new Error('unexpected bug') },
  }), /unexpected bug/)
})

test('searchAndCurate leaves successful zero-result searches empty', async () => {
  let called = false
  const result = await searchAndCurate(goal, {
    searchCandidates: async () => [],
    requestJson: async () => { called = true; return { cards: [] } },
  })
  assert.deepEqual(result, { cards: [], cardMode: null })
  assert.equal(called, false)
})

test('a worker persists cardMode with exploration results', async () => {
  const store = createStore(join(temp, 'worker-mode.sqlite'))
  store.createExploration({ id: 'exp-worker-mode', sessionId: 'session-a', requestId: 'r-worker-mode', goal, now: 1_000 })
  await processNextExplore(store, {
    now: 1_000,
    clock: () => 1_100,
    search: async () => ({ cards: [], cardMode: 'search_excerpt' }),
  })
  assert.equal(store.getExploration('session-a', 'exp-worker-mode').cardMode, 'search_excerpt')
  store.close()
})

test('a killed worker can be replaced by a new process and stale lease writes are rejected', async () => {
  const dbPath = join(temp, 'crash-recovery.sqlite')
  let store = createStore(dbPath)
  store.createExploration({ id: 'exp-recover', sessionId: 'session-a', requestId: 'r-recover', goal, now: 1_000 })
  store.close()

  const fixture = fileURLToPath(new URL('./fixtures/worker-process.mjs', import.meta.url))
  const killedWorker = spawn(process.execPath, ['--experimental-strip-types', fixture, dbPath, 'hold'], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((resolve, reject) => {
    let output = ''
    const timeout = setTimeout(() => reject(new Error(`worker did not claim task: ${output}`)), 5_000)
    killedWorker.stdout.on('data', chunk => {
      output += chunk
      if (output.includes('LEASED')) { clearTimeout(timeout); resolve() }
    })
    killedWorker.once('error', error => { clearTimeout(timeout); reject(error) })
  })
  const inspector = createStore(dbPath)
  const staleLeaseToken = inspector.getExplorationById('exp-recover').leaseToken
  inspector.close()
  killedWorker.kill('SIGKILL')
  await new Promise(resolve => killedWorker.once('close', resolve))

  await new Promise(resolve => setTimeout(resolve, 100))
  const restartedWorker = spawn(process.execPath, ['--experimental-strip-types', fixture, dbPath, 'finish'], { stdio: ['ignore', 'pipe', 'inherit'] })
  let output = ''
  for await (const chunk of restartedWorker.stdout) output += chunk
  const exitCode = await new Promise(resolve => restartedWorker.once('close', resolve))
  assert.equal(exitCode, 0)
  assert.match(output, /FINISHED/)

  store = createStore(dbPath)
  const record = store.getExploration('session-a', 'exp-recover')
  assert.equal(record.status, 'returned')
  assert.equal(record.attempts, 2)
  assert.equal(store.finishExploration({
    id: 'exp-recover',
    leaseToken: staleLeaseToken,
    cards: [{ id: 'stale', title: '旧结果', summary: '旧', condition: '', reason: '', sourceUrl: 'https://www.zhihu.com/answer/2', demo: false }],
    now: 1_200,
  }), false)
  assert.equal(store.getExploration('session-a', 'exp-recover').cards.fox[0].id, 'f-recovered')
  store.close()
})
