import test from 'node:test'
import assert from 'node:assert/strict'
import { discussionContext } from '../src/wireframe/discussionContext.js'

test('讨论背景只拼实践字段，无来源时不带经验内容', () => {
  const item = { title: '早睡', action: '晚上十点关机', records: [{ text: '昨晚十二点才睡' }] }
  const context = discussionContext(item, null)
  assert.match(context, /当前实践：早睡/)
  assert.match(context, /当前做法：晚上十点关机/)
  assert.match(context, /最近反馈：昨晚十二点才睡/)
  assert.doesNotMatch(context, /原文内容|经验摘要|讨论来源/)
})

test('讨论背景把经验摘要与原文内容一并带出', () => {
  const source = {
    title: '换个角度看睡眠', summary: '把睡眠看作新一天的开始。', content: '（这是知乎回答的完整原文……）',
  }
  const context = discussionContext(null, source)
  assert.match(context, /讨论来源：换个角度看睡眠/)
  assert.match(context, /经验摘要：把睡眠看作新一天的开始。/)
  assert.match(context, /原文内容：（这是知乎回答的完整原文……）/)
})

test('经验侧附带推荐理由、适用条件、作者、链接等字段', () => {
  const source = {
    title: '换个角度看睡眠', summary: '把睡眠看作新一天的开始。',
    content: '原文', reason: '减少补偿心理', condition: '觉得一天糟糕时', author: '某答主',
    note: '备注', userExcerpt: '用户片段', url: 'https://www.zhihu.com/question/1/answer/2',
  }
  const context = discussionContext(null, source)
  for (const key of ['原文内容：原文', '推荐理由：减少补偿心理', '适用条件：觉得一天糟糕时', '作者：某答主', '摘要备注：备注', '用户提供、未核验的片段：用户片段', '原文链接：https://www.zhihu.com/question/1/answer/2']) {
    assert.match(context, new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  }
})

test('实践与经验都有时两者都拼进上下文', () => {
  const item = { title: '早睡', action: '关机', records: [] }
  const source = { title: '换个角度看睡眠', summary: '把睡眠看作新一天的开始。' }
  const context = discussionContext(item, source)
  assert.match(context, /当前实践：早睡/)
  assert.match(context, /讨论来源：换个角度看睡眠/)
  // 实践在前、来源在后
  assert.ok(context.indexOf('当前实践') < context.indexOf('讨论来源'))
})

test('空输入返回空串', () => {
  assert.equal(discussionContext(null, null), '')
  assert.equal(discussionContext(undefined, undefined), '')
  assert.equal(discussionContext({ records: [] }, {}), '')
})

test('空字段不会留下空标签', () => {
  const source = { title: '只有标题' }
  const context = discussionContext(null, source)
  assert.equal(context, '讨论来源：只有标题')
})
