import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createStore } from '../lib/store.mjs'

const ready = { id: 'practice-1', title: '阅读', action: '读两段', status: 'ready', records: [], versions: [] }

test('practice persists across processes and retries while stale writes and other sessions are isolated', t => {
  const directory = mkdtempSync(join(tmpdir(), 'kanshan-practice-'))
  const path = join(directory, 'db.sqlite')
  let store = createStore(path)
  t.after(() => {
    store.close()
    rmSync(directory, { recursive: true, force: true })
  })

  const created = store.savePractice('a', ready, 0)
  assert.equal(created.revision, 1)
  assert.deepEqual(store.savePractice('a', ready, 0), created)
  assert.throws(() => store.savePractice('a', { ...ready, title: '不同标题' }, 0), { code: 'REQUEST_CONFLICT' })
  const active = { ...ready, status: 'active', startedAt: '2026-12-06T00:00:00.000Z' }
  assert.equal(store.savePractice('a', active, 1).revision, 2)
  assert.throws(() => store.savePractice('a', ready, 1), { code: 'REQUEST_CONFLICT' })
  assert.throws(() => store.savePractice('b', active, 1), { code: 'PRACTICE_NOT_FOUND' })
  assert.throws(() => store.deletePractice('a', ready.id, 2), { code: 'PRACTICE_STATE_CONFLICT' })
  store.close()
  store = createStore(path)
  assert.deepEqual(store.listPractices('a'), [{ ...active, revision: 2 }])
  assert.deepEqual(store.listPractices('b'), [])
})

test('ready practice deletion is replayable and undo requires the deletion revision', t => {
  const directory = mkdtempSync(join(tmpdir(), 'kanshan-practice-delete-'))
  const store = createStore(join(directory, 'db.sqlite'))
  t.after(() => {
    store.close()
    rmSync(directory, { recursive: true, force: true })
  })

  store.savePractice('a', ready, 0)
  assert.equal(store.deletePractice('a', ready.id, 1), 2)
  assert.equal(store.deletePractice('a', ready.id, 1), 2)
  assert.deepEqual(store.listPractices('a'), [])
  assert.throws(() => store.savePractice('a', ready, 0), { code: 'REQUEST_CONFLICT' })
  assert.equal(store.savePractice('a', ready, 2).revision, 3)
  assert.throws(() => store.deletePractice('a', ready.id, 1), { code: 'REQUEST_CONFLICT' })
})
