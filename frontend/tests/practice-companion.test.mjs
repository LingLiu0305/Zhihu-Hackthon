import assert from 'node:assert/strict'
import { test } from 'node:test'
import { practiceCompanion } from '../src/practiceCompanion.js'

test('starting a practice points to its saved first action and recording', () => {
  const prompt = practiceCompanion({ status: 'active', action: '先读两页' })
  assert.equal(prompt.action, 'record')
  assert.equal(prompt.detail, '先读两页')
})

test('saved feedback takes priority over the first action, even when paused', () => {
  const prompt = practiceCompanion({ status: 'paused', action: '先读两页', feedback: '只读了一页就走神' })
  assert.equal(prompt.action, 'review')
  assert.equal(prompt.detail, '只读了一页就走神')
})

test('ready and ended practices do not ask for new feedback', () => {
  assert.equal(practiceCompanion({ status: 'ready' }), null)
  assert.equal(practiceCompanion({ status: 'ended', feedback: '试过了' }), null)
  assert.equal(practiceCompanion({ status: 'paused' }), null)
})
