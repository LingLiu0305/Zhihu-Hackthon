import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { coreAssets, characterPlacement, devToolsEnabled } from '../src/coreAssets.js'

test('official character images share the animation foot baseline and visible height', () => {
  for (const id of ['idle', 'depart', 'returned']) {
    const asset = coreAssets[id], p = characterPlacement(asset)
    assert.equal(p.hit.top + p.hit.height, 1392)
    assert.equal(p.hit.height, 389.25)
    assert.ok(Math.abs(p.image.width / p.image.height - asset.size[0] / asset.size[1]) < 1e-8)
    assert.ok(Math.abs(p.image.top + (asset.bounds[1] + asset.bounds[3]) * p.scale - p.hit.height) < 1e-8)
  }
  assert.equal(coreAssets.idle.originalName, '3 看山待机状态静态.png')
})
test('all delivered assets are registered; only used assets have copied originals', () => {
  assert.equal(Object.keys(coreAssets).length, 17)
  for (const asset of Object.values(coreAssets).filter(a => a.src)) {
    const png = readFileSync(new URL('../public' + asset.src, import.meta.url))
    assert.equal(png.readUInt32BE(16), asset.size[0])
    assert.equal(png.readUInt32BE(20), asset.size[1])
    assert.ok(asset.transparentPixels > 0)
  }
  assert.equal(coreAssets['wave-still'].src, null)
  assert.equal(coreAssets['paper-plane'].src, null)
  assert.equal(devToolsEnabled, false)
})
