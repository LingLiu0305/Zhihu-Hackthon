import assert from 'node:assert/strict'
import test from 'node:test'
import { loadAnimation } from '../src/hig/animation.js'

test('concurrent plays and later replays share a single animation download', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('image'))
  const [first, second] = await Promise.all([
    loadAnimation('/greet.webp'),
    loadAnimation('/greet.webp'),
  ])
  assert.equal(first, second)
  assert.equal(await loadAnimation('/greet.webp'), first)
  assert.equal(fetch.mock.callCount(), 1)
})

test('a failed download can be retried on the next play', async t => {
  let available = false
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    available ? new Response('image') : new Response(null, { status: 503 })
  )
  await assert.rejects(loadAnimation('/walk.webp'), /看山动画加载失败/)
  available = true
  assert.equal(await (await loadAnimation('/walk.webp')).text(), 'image')
  assert.equal(fetch.mock.callCount(), 2)
})
