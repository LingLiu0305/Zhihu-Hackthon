import assert from 'node:assert/strict'
import test from 'node:test'
import {
  currentReturnPacing, hasReturnedToSnowhouse, practiceExplorationStatus,
  practiceReturnAt, practiceReturnLabel, returnedExplorationNote, returnPacingNotice,
} from '../src/wireframe/practiceExploration.js'

const HOUR = 60 * 60 * 1000
const MINUTE = 60 * 1000
const start = Date.parse('2026-12-06T10:00:00.000Z')
const normal = currentReturnPacing('', false)
const task = { id: 'exp_practice', practiceId: 'prac_reading', title: '读书', startedAt: start }
const card = { id: 'card', title: '真实经验', sourceUrl: 'https://www.zhihu.com/question/42' }
const returned = (extra = {}) => ({
  status: 'returned', createdAt: start, cardMode: 'model', cardsFound: 1,
  cards: { fox: [card, { id: 'demo', demo: true, sourceUrl: card.sourceUrl }] },
  ...extra,
})

test('未开始实践时没有采风状态，不提前出门', () => {
  assert.equal(practiceExplorationStatus(null, returned(), start, normal), null)
})

test('后台仍在检索：看山保持出门，卡片不出现', () => {
  const status = practiceExplorationStatus(task, { status: 'exploring', createdAt: start }, start + 1000, normal)
  assert.equal(status.fox, 'exploring')
  assert.equal(status.searchComplete, false)
  assert.deepEqual(status.cards, [])
})

test('HTTP 任务很快返回仍按 1–4 小时叙事：归来前隐藏收获，到点才交付', () => {
  const returnAt = practiceReturnAt(task.practiceId, start, task.id, normal)
  assert.ok(returnAt >= start + HOUR && returnAt <= start + 4 * HOUR)
  const before = practiceExplorationStatus(task, returned(), returnAt - 1, normal)
  assert.equal(before.fox, 'exploring')
  assert.equal(before.searchComplete, true)
  assert.deepEqual(before.cards, [])
  assert.ok(before.returnInMs > 0)
  const after = practiceExplorationStatus(task, returned(), returnAt, normal)
  assert.equal(after.fox, 'returned')
  assert.equal(after.returnInMs, 0)
  assert.deepEqual(after.cards, [card])
})

test('归来时间跨刷新/换页稳定：同一锚点与 exploreId 恒定，换 exploreId 才变化', () => {
  const a = practiceReturnAt('prac_reading', start, 'exp_practice', normal)
  assert.equal(a, practiceReturnAt('prac_reading', start, 'exp_practice', normal))
  assert.equal(a, practiceReturnAt('prac_reading', new Date(start).toISOString(), 'exp_practice', normal))
  assert.notEqual(a, practiceReturnAt('prac_reading', start, 'exp_other', normal))
  assert.notEqual(a, practiceReturnAt('other_practice', start, 'exp_practice', normal))
})

test('零结果也按同样叙事时间归来，不伪造卡片', () => {
  const returnAt = practiceReturnAt(task.practiceId, start, task.id, normal)
  const empty = { status: 'returned', createdAt: start, cardsFound: 0, cards: { fox: [] } }
  assert.equal(practiceExplorationStatus(task, empty, returnAt - 1, normal).fox, 'exploring')
  const done = practiceExplorationStatus(task, empty, returnAt, normal)
  assert.equal(done.fox, 'returned')
  assert.deepEqual(done.cards, [])
})

test('失败与不可用状态保留错误信息，可重试且不伪造卡片', () => {
  const failed = practiceExplorationStatus(task, { status: 'error', message: '知乎暂时不可用' }, start + HOUR, normal)
  assert.equal(failed.fox, 'error')
  assert.equal(failed.retrievalError, '知乎暂时不可用')
  assert.deepEqual(failed.cards, [])
  assert.equal(practiceExplorationStatus(task, { status: 'unavailable', message: '网络中断' }, start, normal).fox, 'error')
})

test('归来后卡片只交付一次：过滤演示卡与无来源卡', () => {
  const returnAt = practiceReturnAt(task.practiceId, start, task.id, normal)
  const status = practiceExplorationStatus(task, returned(), returnAt, normal)
  assert.equal(status.cards.length, 1)
  assert.equal(status.cards[0].id, 'card')
  assert.equal(hasReturnedToSnowhouse(returned(), returnAt, returnAt), true)
  assert.equal(hasReturnedToSnowhouse(returned(), returnAt, returnAt - 1), false)
  assert.equal(hasReturnedToSnowhouse({ status: 'exploring' }, returnAt, returnAt), false)
})

test('时间锚点缺失或非法时不无限期卡住', () => {
  const noAnchor = { id: 'exp', practiceId: 'prac' }
  assert.equal(practiceReturnAt(noAnchor.practiceId, null, noAnchor.id, normal), null)
  assert.equal(practiceReturnAt(noAnchor.practiceId, 'not-a-date', noAnchor.id, normal), null)
  const withoutAnchor = { status: 'returned', cardsFound: 1, cards: { fox: [card] } }
  const status = practiceExplorationStatus(noAnchor, withoutAnchor, start, normal)
  assert.equal(status.returnAt, null)
  assert.equal(status.fox, 'returned')
  assert.equal(practiceReturnLabel(NaN), '即将回来')
})

test('正式默认节奏恒为 1–4 小时；加速仅在开发环境显式开启', () => {
  assert.deepEqual(normal, { mode: 'normal', minMs: HOUR, maxMs: 4 * HOUR })
  assert.deepEqual(currentReturnPacing('?devTools=1&returnPacing=now', false), normal)
  assert.deepEqual(currentReturnPacing('?returnPacing=now', true), normal)
  assert.deepEqual(currentReturnPacing('?devTools=1', true), normal)
  assert.equal(currentReturnPacing('?devTools=1&returnPacing=fast', true).mode, 'fast')
  assert.equal(currentReturnPacing('?devTools=1&returnPacing=now', true).mode, 'now')
})

test('开发加速压缩归来时间但不改变正式默认值，且页面有明示标记', () => {
  const fast = currentReturnPacing('?devTools=1&returnPacing=fast', true)
  const now = currentReturnPacing('?devTools=1&returnPacing=now', true)
  const fastAt = practiceReturnAt('p', start, 'e', fast)
  assert.ok(fastAt >= start + MINUTE && fastAt <= start + 4 * MINUTE)
  assert.equal(practiceReturnAt('p', start, 'e', now), start)
  assert.equal(practiceExplorationStatus(task, returned(), start, now).fox, 'returned')
  const normalAt = practiceReturnAt('p', start, 'e', normal)
  assert.ok(normalAt >= start + HOUR && normalAt <= start + 4 * HOUR)
  assert.equal(returnPacingNotice(normal), '')
  assert.match(returnPacingNotice(fast), /开发加速/)
  assert.match(returnPacingNotice(now), /验收/)
})

test('归来倒计时文案与便签文案', () => {
  assert.equal(practiceReturnLabel(0), '即将回来')
  assert.equal(practiceReturnLabel(-1), '即将回来')
  assert.equal(practiceReturnLabel(30 * MINUTE), '30 分钟')
  assert.equal(practiceReturnLabel(90 * MINUTE), '1 小时 30 分钟')
  assert.equal(practiceReturnLabel(2 * HOUR), '2 小时')
  assert.equal(returnedExplorationNote(3, 3).title, '看山带回新收获')
  assert.deepEqual(returnedExplorationNote(3, 0), {
    title: '看山采风回来了', text: '本次带回 3 条经验，可以在看山的背包回看。',
  })
  assert.deepEqual(returnedExplorationNote(0, 0), {
    title: '看山采风回来了', text: '本次没有找到合适的知乎经验。',
  })
})


test('missing retrieval count is unknown rather than a fabricated zero result', () => {
  assert.match(returnedExplorationNote(null, 0).text, /暂无数量/)
  assert.doesNotMatch(returnedExplorationNote(null, 0).text, /没有找到/)
  assert.match(returnedExplorationNote(0, 0).text, /没有找到/)
})
