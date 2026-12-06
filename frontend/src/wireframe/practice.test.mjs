import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adoptAdjustment, appendRecord, createPractice, finishPractice, prepareJournal, publicPost, shouldShowCare } from './practice.js'
import { persistLocal } from './storage.js'

test('two practices keep separate drafts, records and versions through completion', () => {
  const first = createPractice({ id: 'draft-a', title: '阅读', action: '读完一段再休息', period: '一周', frequency: '每天' }, 'practice-a')
  const second = createPractice({ id: 'draft-b', title: '早睡', action: '收好平板', period: '两周', frequency: '每周' }, 'practice-b')
  assert.equal(first.status, 'ready')
  assert.equal(second.status, 'ready')
  first.status = 'active'
  first.records.push({ id: 'record-a', text: '今天读了一段', time: '2026-12-01T00:00:00.000Z', version: 1 })
  first.versions.push({ from: first.action, to: '只读两页', reason: '容易疲惫' })
  first.action = '只读两页'
  assert.deepEqual(second.records, [])
  assert.deepEqual(second.versions, [])
  const ended = finishPractice(first, { attempted: '尝试过', result: '暂时无法判断', next: '以后可以再试', summary: '试过一次' })
  assert.equal(ended.status, 'ended')
  assert.equal(ended.journalStatus, 'not_created')
  assert.equal(second.status, 'ready')
  assert.equal(ended.records[0].text, '今天读了一段')
})

test('practice flow restores after storage, deduplicates records, and keeps paused adjustment paused', () => {
  const values = new Map()
  const storage = { setItem: (key, value) => values.set(key, value) }
  const draft = { id: 'draft', title: '阅读', action: '读完一章', period: '一周', frequency: '每天', source: { demo: true } }
  let practice = createPractice(draft, 'practice')
  assert.equal(practice.status, 'ready')
  practice = { ...practice, status: 'active', startedAt: '2026-12-01T00:00:00.000Z', recordDraft: '读一章太累' }
  const record = { id: 'record', text: practice.recordDraft, version: 1, time: '2026-12-02T00:00:00.000Z' }
  practice = appendRecord(practice, record)
  assert.equal(appendRecord(practice, record).records.length, 1)
  practice = { ...practice, status: 'paused' }
  assert.equal(adoptAdjustment(practice, '', '累').action, practice.action)
  practice = adoptAdjustment(practice, '只读两页', '降低负担')
  assert.equal(practice.status, 'paused')
  assert.equal(practice.versions[0].from, '读完一章')
  practice = finishPractice(practice, { attempted: '尝试过', result: '暂时无法判断', next: '以后可以再试', summary: '先缩小范围' })
  assert.equal(practice.status, 'ended')
  assert.equal(practice.journalStatus, 'not_created')
  practice = prepareJournal(practice)
  practice = { ...practice, privateNote: '私人感受', copiedPost: publicPost(practice) }
  persistLocal(storage, 'test-practice', practice)
  const restored = JSON.parse(values.get('test-practice'))
  assert.equal(restored.journalStatus, 'ready')
  assert.equal(restored.records[0].text, record.text)
  assert.equal(restored.copiedPost.includes('私人感受'), false)
  const copied = restored.copiedPost
  restored.privateNote = '后来修改'
  assert.equal(restored.copiedPost, copied)
})

test('failed storage does not commit a cleared feedback draft or ended practice', () => {
  const storage = { setItem: () => { throw new Error('quota') } }
  const practice = { ...createPractice({ id: 'draft', title: '阅读', action: '两页' }, 'practice'), status: 'active', recordDraft: '不能丢的反馈' }
  const next = { ...appendRecord(practice, { id: 'record', text: practice.recordDraft }), recordDraft: '' }
  assert.throws(() => persistLocal(storage, 'test-practice', next), /quota/)
  assert.equal(practice.recordDraft, '不能丢的反馈')
  assert.equal(practice.records.length, 0)
  assert.equal(practice.status, 'active')
})

test('care follows the configured frequency and does not run while paused', () => {
  const now = Date.parse('2026-12-05T00:00:00.000Z')
  const practice = { status: 'active', frequency: '每2天', startedAt: '2026-12-03T00:00:00.000Z', records: [] }
  assert.equal(shouldShowCare(practice, now), true)
  assert.equal(shouldShowCare({ ...practice, frequency: '每周' }, now), false)
  assert.equal(shouldShowCare({ ...practice, status: 'paused' }, now), false)
  assert.equal(shouldShowCare({ ...practice, careDeferredUntil: now + 1000 }, now), false)
  assert.equal(shouldShowCare({ ...practice, frequency: '每次阅读后' }, now), false)
})

test('private journal note stays out of public copy by default', () => {
  const practice = {
    title: '阅读', action: '只读两页', review: { summary: '有一点帮助', next: '继续尝试' },
    source: { url: 'https://www.zhihu.com/question/1/answer/2' }, privateNote: '不想公开的感受',
  }
  assert.equal(publicPost(practice).includes(practice.privateNote), false)
  assert.equal(publicPost(practice, true).includes(practice.privateNote), true)
  assert.equal(publicPost(practice).includes(practice.source.url), true)
})
