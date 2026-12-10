import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeSpeechDraft, speechErrorMessage, speechInputSupported, speechRecognitionConstructor } from '../src/services/speechInput.js'

test('识别能力检测：无 API 时不可用，兼容 webkit 前缀', () => {
  assert.equal(speechRecognitionConstructor({}), null)
  assert.equal(speechInputSupported({}), false)
  class Recognition {}
  assert.equal(speechRecognitionConstructor({ webkitSpeechRecognition: Recognition }), Recognition)
  assert.equal(speechRecognitionConstructor({ SpeechRecognition: Recognition, webkitSpeechRecognition: Recognition }), Recognition)
  assert.equal(speechInputSupported({ SpeechRecognition: Recognition }), true)
})

test('识别结果合并：保留原草稿，中文不加空格，英文补空格', () => {
  assert.equal(mergeSpeechDraft('', '读书', ''), '读书')
  assert.equal(mergeSpeechDraft('我想', '半小时', ''), '我想半小时')
  assert.equal(mergeSpeechDraft('我想', '', '读书'), '我想读书')
  assert.equal(mergeSpeechDraft('我想', '读', '书'), '我想读书')
  assert.equal(mergeSpeechDraft('我想。', '读书', ''), '我想。读书')
  assert.equal(mergeSpeechDraft('I want', 'to read', ''), 'I want to read')
  assert.equal(mergeSpeechDraft('I want ', 'to read', ''), 'I want to read')
})

test('识别结果合并：以起始草稿重算，interim 反复刷新不重复追加', () => {
  const base = '我想'
  assert.equal(mergeSpeechDraft(base, '', '读'), '我想读')
  assert.equal(mergeSpeechDraft(base, '', '读书'), '我想读书')
  assert.equal(mergeSpeechDraft(base, '读书', '半小时'), '我想读书半小时')
  assert.equal(mergeSpeechDraft(base, '读书半小时', ''), '我想读书半小时')
})

test('识别结果为空或草稿异常时原样保留，不写入空内容', () => {
  assert.equal(mergeSpeechDraft('我想', '', ''), '我想')
  assert.equal(mergeSpeechDraft('我想', null, null), '我想')
  assert.equal(mergeSpeechDraft(null, '读书', ''), '读书')
  assert.equal(mergeSpeechDraft(undefined, '', ''), '')
})

test('错误码映射：主动取消不报错，其余给出可操作提示', () => {
  assert.equal(speechErrorMessage('aborted'), '')
  assert.match(speechErrorMessage('not-allowed'), /权限/)
  assert.match(speechErrorMessage('service-not-allowed'), /权限/)
  assert.match(speechErrorMessage('no-speech'), /没有听到/)
  assert.match(speechErrorMessage('network'), /网络/)
  assert.match(speechErrorMessage('audio-capture'), /麦克风/)
  assert.match(speechErrorMessage('unknown-code'), /重试/)
})
