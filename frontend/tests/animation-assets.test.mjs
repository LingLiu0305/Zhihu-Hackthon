import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { animationAssets, animationPlacement } from '../src/animationAssets.js'

const root = new URL('../public/assets/kanshan-animation-v1/', import.meta.url)
for (const [id, asset] of Object.entries(animationAssets)) {
  test(`${id}: playback preserves canvas, every frame delay and alpha, and loops once`, () => {
    const report = JSON.parse(readFileSync(new URL('inspection.json', root))).find(row => row.id === id)
    const bytes = readFileSync(new URL(id + '.webp', root))
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP')
    const durations = []
    let loop, width, height, alpha
    for (let offset = 12; offset + 8 <= bytes.length;) {
      const type = bytes.toString('ascii', offset, offset + 4)
      const length = bytes.readUInt32LE(offset + 4)
      const payload = offset + 8
      if (type === 'VP8X') {
        alpha = Boolean(bytes[payload] & 16)
        width = 1 + bytes.readUIntLE(payload + 4, 3)
        height = 1 + bytes.readUIntLE(payload + 7, 3)
      }
      if (type === 'ANIM') loop = bytes.readUInt16LE(payload + 4)
      if (type === 'ANMF') durations.push(bytes.readUIntLE(payload + 12, 3))
      offset = payload + length + (length % 2)
    }
    assert.deepEqual([width, height], [640, 640])
    assert.equal(alpha, true)
    assert.equal(loop, 1)
    assert.equal(durations.length, report.pages)
    assert.deepEqual(durations, report.frameDelaysMs)
    assert.equal(durations.reduce((a, b) => a + b, 0), asset.durationMs)
    assert.equal(asset.durationMs, report.durationMs)
    assert.ok(bytes.length < statSync(new URL('originals/' + id + '.gif', root)).size)
    const still = readFileSync(new URL(id + '-first.png', root))
    assert.deepEqual([still.readUInt32BE(16), still.readUInt32BE(20)], [640, 640])
    // Foot baseline stays aligned with the seated art's original bottom, 1392.
    assert.ok(Math.abs(animationPlacement.top + animationPlacement.footY * animationPlacement.size / 640 - 1392) < 2)
  })
}
