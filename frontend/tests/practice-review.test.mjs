import assert from 'node:assert/strict'
import test from 'node:test'
import { buildPublicShareDraft, getPracticeReviewSummary, getPublicShareEvidence } from '../src/hig/practiceStore.js'

test('a summary follows the recorded action and observation instead of the plan', () => {
  const practice = {
    title: '晚间时间',
    goal: '早点休息',
    action: '按计划在零点关闭所有屏幕',
    versions: [{ action: '按旧计划提前半小时关灯' }],
    records: [{ text: '周一留了 15 分钟给自己。' }, { text: '感觉熬夜时间比之前少了。' }],
    review: { actualAction: '试了两晚，每晚留 15 分钟听歌。', attempted: '尝试过', result: '有一点帮助', next: '值得留着，以后再用' },
  }
  const summary = getPracticeReviewSummary(practice)
  assert.match(summary, /试了两晚，每晚留 15 分钟听歌/)
  assert.match(summary, /周一留了 15 分钟/)
  assert.match(summary, /感觉熬夜时间比之前少了/)
  assert.match(summary, /有一点帮助/)
  assert.doesNotMatch(summary, /关闭所有屏幕|提前半小时关灯/)
  const share = getPublicShareEvidence({ ...practice, privateNote: '只保留在手帐里的感想' })
  assert.equal(share.actualAction, practice.review.actualAction)
  assert.deepEqual(share.records, practice.records.map(record => record.text))
  assert.doesNotMatch(JSON.stringify(share), /关闭所有屏幕|提前半小时关灯|只保留在手帐/)
})

test('an original template can be rewritten while a manually edited post stays intact', () => {
  const practice = {
    title: '晚间时间', goal: '早点休息', action: '按计划在零点关闭屏幕',
    records: [{ text: '我试着在晚间留出一刻钟听歌。' }],
    review: { summary: '我的回顾。', result: '有一点帮助', next: '值得留着，以后再用' },
  }
  const oldBody = [
    '目标：早点休息', '实际做法：按计划在零点关闭屏幕', '实践回顾：我的回顾。',
    '后续想法：有一点帮助，值得留着，以后再用。这是一次个人真实尝试，还不能判断长期效果。',
  ].join('\n\n')
  const old = buildPublicShareDraft({ ...practice, shareDraft: { title: '晚间时间：我的一次真实实践尝试', body: oldBody } })
  assert.equal(old.shouldGenerate, true)
  assert.equal(old.body, '')
  const edited = buildPublicShareDraft({ ...practice, shareDraft: { title: '我自己的标题', body: oldBody + '\n我加的一点想法。' } })
  assert.equal(edited.shouldGenerate, false)
  assert.equal(edited.title, '我自己的标题')
  assert.match(edited.body, /我加的一点想法/)
  assert.equal(buildPublicShareDraft({ ...practice, records: [] }).shouldGenerate, false)
})

test('old generated summaries can be refreshed without changing a manually edited summary', () => {
  const practice = {
    action: '按计划在零点关闭所有屏幕',
    records: [{ text: '感觉熬夜时间比之前少了。' }],
    review: { summary: '本次尝试了「按计划在零点关闭所有屏幕」。\n感觉熬夜时间比之前少了。' },
  }
  assert.doesNotMatch(getPracticeReviewSummary(practice), /关闭所有屏幕/)
  assert.match(getPracticeReviewSummary(practice), /感觉熬夜时间比之前少了/)
  assert.equal(getPracticeReviewSummary(practice, { summary: '我自己编辑的回顾。' }), '我自己编辑的回顾。')
})

test('a review expresses when no attempt or concrete action is recorded', () => {
  const practice = { action: '一个尚未验证的安排', records: [] }
  assert.match(getPracticeReviewSummary(practice, { attempted: '还没尝试' }), /还没尝试/)
  const summary = getPracticeReviewSummary(practice, { attempted: '尝试过' })
  assert.match(summary, /具体做法还没记录/)
  assert.doesNotMatch(summary, /尚未验证的安排/)
})
