import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeZhihuAnswerUrl } from '../lib/zhihu-url.mjs'

test('normalizes a supported HTTPS Zhihu answer URL and removes query and fragment', () => {
  assert.equal(
    normalizeZhihuAnswerUrl('https://www.zhihu.com/question/123/answer/456?share=1#comments'),
    'https://www.zhihu.com/question/123/answer/456',
  )
})

test('accepts a direct Zhihu answer URL', () => {
  assert.equal(normalizeZhihuAnswerUrl('https://www.zhihu.com/answer/456'), 'https://www.zhihu.com/answer/456')
})

test('rejects non-answer, short-link, and non-HTTPS URLs', () => {
  assert.equal(normalizeZhihuAnswerUrl('https://www.zhihu.com/question/123'), false)
  assert.equal(normalizeZhihuAnswerUrl('https://zhihu.com/answer/456'), false)
  assert.equal(normalizeZhihuAnswerUrl('http://www.zhihu.com/answer/456'), false)
  assert.equal(normalizeZhihuAnswerUrl('https://zhuanlan.zhihu.com/p/123'), false)
})

test('treats a blank URL as absent', () => {
  assert.equal(normalizeZhihuAnswerUrl('  '), null)
})
