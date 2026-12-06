import assert from 'node:assert/strict'
import test from 'node:test'
import {
  REMINDER_INDEX_KEY, readNotifiedExplorations, markNotified,
  reminderDecision, returnReminderText,
} from '../src/wireframe/returnReminder.js'

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: key => map.has(key) ? map.get(key) : null,
    setItem: (key, value) => { map.set(key, value) },
    raw: map,
  }
}

const base = { exploreId: 'exp_1', returnAt: 10_000, status: 'returned', now: 10_000 }

test('已提醒列表：缺省、损坏与非数组输入都安全降级', () => {
  assert.deepEqual(readNotifiedExplorations(memoryStorage()), [])
  assert.deepEqual(readNotifiedExplorations(memoryStorage({ [REMINDER_INDEX_KEY]: '{bad json' })), [])
  assert.deepEqual(readNotifiedExplorations(memoryStorage({ [REMINDER_INDEX_KEY]: '{"a":1}' })), [])
  assert.deepEqual(readNotifiedExplorations(memoryStorage({ [REMINDER_INDEX_KEY]: '["a", 3, "", "b"]' })), ['a', 'b'])
})

test('markNotified 去重、限量并写回存储；存储异常不抛错', () => {
  const storage = memoryStorage()
  const first = markNotified('exp_1', storage)
  assert.deepEqual(first, ['exp_1'])
  assert.deepEqual(JSON.parse(storage.raw.get(REMINDER_INDEX_KEY)), ['exp_1'])
  assert.deepEqual(markNotified('exp_1', storage, first), ['exp_1'])
  assert.deepEqual(markNotified('', storage, first), ['exp_1'])
  const many = markNotified('last', { getItem: () => null, setItem: () => { throw new Error('quota') } },
    Array.from({ length: 60 }, (_, index) => `exp_${index}`))
  assert.equal(many.length, 50)
  assert.equal(many.at(-1), 'last')
})

test('调度决策：缺任务、后台未完成、已提醒都不触发', () => {
  assert.deepEqual(reminderDecision({ ...base, exploreId: '' }), { action: 'none' })
  assert.deepEqual(reminderDecision({ ...base, returnAt: null }), { action: 'none' })
  assert.deepEqual(reminderDecision({ ...base, status: 'exploring' }), { action: 'none' })
  assert.deepEqual(reminderDecision({ ...base, status: 'error' }), { action: 'none' })
  assert.deepEqual(reminderDecision({ ...base, notified: ['exp_1'] }), { action: 'done' })
})

test('调度决策：未到时间等待且给出准确延迟，到点只提醒一次', () => {
  assert.deepEqual(reminderDecision({ ...base, now: 7_000 }), { action: 'wait', delayMs: 3_000 })
  assert.deepEqual(reminderDecision(base), { action: 'notify' })
  assert.deepEqual(reminderDecision({ ...base, now: 99_000 }), { action: 'notify' })
})

test('提醒文案区分有无收获与跨刷新补发', () => {
  assert.match(returnReminderText({ cardsFound: 3 }), /3 条经验/)
  assert.match(returnReminderText({ cardsFound: 0 }), /看看这轮的采风结果/)
  assert.match(returnReminderText({ cardsFound: 1, delayed: true }), /你不在的时候/)
  assert.doesNotMatch(returnReminderText({ cardsFound: 1 }), /你不在的时候/)
})
