import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { transform } from 'esbuild'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
const path = new URL('../src/components/PracticeNavigationActions.jsx', import.meta.url)
const { code } = await transform(await readFile(path, 'utf8'), { loader: 'jsx', jsx: 'automatic', format: 'cjs' })
const module = { exports: {} }
new Function('module', 'exports', 'require', code)(module, module.exports, createRequire(path))
const Actions = module.exports.default

test('practice navigation exposes review and pause, paused exposes review and resume, ended has no actions', () => {
  const active = renderToStaticMarkup(createElement(Actions, { status: 'active' }))
  assert.match(active, /aria-label="完成并复盘"/)
  assert.match(active, /aria-label="暂停实践"/)
  assert.equal((active.match(/<button/g) || []).length, 2)
  assert.match(active, /width="24" height="24"/)
  const paused = renderToStaticMarkup(createElement(Actions, { status: 'paused' }))
  assert.match(paused, /aria-label="恢复实践"/)
  assert.doesNotMatch(paused, /aria-label="暂停实践"/)
  assert.equal(renderToStaticMarkup(createElement(Actions, { status: 'ended' })), '')
  assert.equal(renderToStaticMarkup(createElement(Actions, { status: 'ready' })), '')
})

test('review delegates to existing flow and saving disables both commands', () => {
  let reviews = 0, pauses = 0
  const element = Actions({ status: 'active', onReview: () => reviews++, onPause: () => pauses++ })
  element.props.children[0].props.onClick()
  assert.equal(reviews, 1)
  assert.equal(pauses, 0)
  const disabled = renderToStaticMarkup(createElement(Actions, { status: 'active', disabled: true }))
  assert.equal((disabled.match(/disabled=""/g) || []).length, 2)
})
