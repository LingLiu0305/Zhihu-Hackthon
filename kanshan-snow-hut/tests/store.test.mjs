import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { createStore } from '../lib/store.mjs'

const temp = mkdtempSync(join(tmpdir(), 'kanshan-store-test-'))
test.after(() => rmSync(temp, { recursive: true, force: true }))

test('reloading the store module picks up new methods while keeping the SQLite data', async t => {
  t.mock.property(process, 'env', { ...process.env, KANSHAN_DB_PATH: join(temp, 'reload.sqlite') })
  const { store: before } = await import('../lib/store-instance.mjs')
  const beforeMethod = before.consumePlanDraft
  before.createExploration({ id: 'exp-reload', sessionId: 'session-a', requestId: 'req-1', goal: { question: 'q', intent: 'i' } })

  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === './store.mjs' && context.parentURL?.endsWith('store-instance.mjs?reload')) {
        return nextResolve('./store.mjs?reload', context)
      }
      return nextResolve(specifier, context)
    },
  })
  try {
    const { store: after } = await import('../lib/store-instance.mjs?reload')
    assert.notEqual(after.consumePlanDraft, beforeMethod)
    assert.equal(after.getExploration('session-a', 'exp-reload').goal.question, 'q')
    assert.equal(after.consumePlanDraft('session-a', Date.now()), true)
    after.close()
  } finally {
    hook.deregister()
    before.close()
  }
})

test('exploration and journal survive closing and reopening SQLite', () => {
  const path = join(temp, 'persist.sqlite')
  let store = createStore(path)
  store.createExploration({ id: 'exp-1', sessionId: 'session-a', requestId: 'req-1', goal: { question: 'q', intent: 'i' } })
  store.addJournalEntry({ sessionId: 'session-a', entryId: 'entry-1', entry: { goal: 'q', tried: 't', analysis: 'a', next: 'n', time: 'time' } })
  store.close()

  store = createStore(path)
  assert.equal(store.getExploration('session-a', 'exp-1').goal.question, 'q')
  assert.equal(store.listJournal('session-a').length, 1)
  store.close()
})

test('isolates exploration and journal records by anonymous session', () => {
  const store = createStore(join(temp, 'sessions.sqlite'))
  store.createExploration({ id: 'exp-a', sessionId: 'session-a', requestId: 'req-a', goal: { question: 'a', intent: 'i' } })
  store.addJournalEntry({ sessionId: 'session-a', entryId: 'entry-a', entry: { goal: 'a', tried: 't', analysis: 'a', next: 'n', time: 'time' } })
  assert.equal(store.getExploration('session-b', 'exp-a'), null)
  assert.deepEqual(store.listJournal('session-b'), [])
  store.close()
})

test('journal retries with the same entry ID are idempotent and conflicting content is rejected', () => {
  const store = createStore(join(temp, 'journal-idempotency.sqlite'))
  const entry = { goal: 'q', tried: 't', analysis: 'a', next: 'n', time: 'time', references: [] }
  assert.equal(store.addJournalEntry({ sessionId: 'session-a', entryId: 'entry-1', entry }).created, true)
  assert.deepEqual(store.addJournalEntry({ sessionId: 'session-a', entryId: 'entry-1', entry }), {
    entryId: 'entry-1', entry, created: false,
  })
  assert.throws(() => store.addJournalEntry({
    sessionId: 'session-a', entryId: 'entry-1', entry: { ...entry, next: 'different' },
  }), { code: 'REQUEST_CONFLICT' })
  assert.equal(store.listJournal('session-a').length, 1)
  store.close()
})

test('deduplicates a request ID within a session and rejects conflicting goals', () => {
  const store = createStore(join(temp, 'idempotency.sqlite'))
  const first = store.createExploration({ id: 'exp-a', sessionId: 'session-a', requestId: 'req-a', goal: { question: 'a', intent: 'i' } })
  const replay = store.createExploration({ id: 'exp-b', sessionId: 'session-a', requestId: 'req-a', goal: { question: 'a', intent: 'i' } })
  assert.equal(replay.created, false)
  assert.equal(replay.record.id, first.record.id)
  assert.throws(() => store.createExploration({ id: 'exp-c', sessionId: 'session-a', requestId: 'req-a', goal: { question: 'different', intent: 'i' } }), { code: 'REQUEST_CONFLICT' })
  assert.equal(store.createExploration({ id: 'exp-other', sessionId: 'session-b', requestId: 'req-a', goal: { question: 'b', intent: 'i' } }).created, true)
  store.close()
})

test('persists the card source mode through a database reopen', () => {
  const path = join(temp, 'card-mode.sqlite')
  let store = createStore(path)
  store.createExploration({ id: 'exp-mode', sessionId: 'session-a', requestId: 'req-mode', goal: { question: 'q', intent: 'i' }, now: 1_000 })
  const claimed = store.claimNext({ now: 1_000 })
  assert.equal(store.finishExploration({
    id: 'exp-mode', leaseToken: claimed.leaseToken, cards: [], cardMode: 'search_excerpt', now: 1_100,
  }), true)
  store.close()

  store = createStore(path)
  assert.equal(store.getExploration('session-a', 'exp-mode').cardMode, 'search_excerpt')
  store.close()
})

test('migrates an existing version 1 exploration database without losing rows', () => {
  const path = join(temp, 'version-1.sqlite')
  const legacy = new DatabaseSync(path)
  legacy.exec(`
    CREATE TABLE explorations (
      id TEXT PRIMARY KEY, session_id TEXT NOT NULL, request_id TEXT, goal_json TEXT NOT NULL,
      original_answer_url TEXT, status TEXT NOT NULL, cards_json TEXT NOT NULL,
      cards_found INTEGER NOT NULL, error_message TEXT, attempts INTEGER NOT NULL,
      lease_token TEXT, lease_until INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      UNIQUE(session_id, request_id)
    );
    INSERT INTO explorations VALUES (
      'exp-legacy', 'session-a', 'req-legacy', '{"question":"旧目标","intent":"旧意图"}',
      NULL, 'returned', '{"user":[],"fox":[]}', 0, NULL, 1, NULL, NULL, 1, 2
    );
    PRAGMA user_version = 1;
  `)
  legacy.close()

  const store = createStore(path)
  assert.equal(store.getExploration('session-a', 'exp-legacy').goal.question, '旧目标')
  assert.equal(store.getExploration('session-a', 'exp-legacy').cardMode, null)
  store.close()
})

test('upgrades the main v4 practice schema without losing a native practice or skipping Agent tables', () => {
  const path = join(temp, 'main-v4.sqlite')
  const seed = createStore(path)
  const document = {
    id: 'existing-main-practice', title: '旧主线实践', action: '先写一段', status: 'ready',
    records: [], versions: [],
  }
  seed.savePractice('session-a', document, 0)
  seed.close()

  const old = new DatabaseSync(path)
  old.exec(`
    DROP TABLE conversation_practices;
    DROP TABLE agent_pending_turns;
    DROP TABLE agent_summaries;
    DROP TABLE agent_memories;
    DROP TABLE agent_memory_epochs;
    PRAGMA user_version = 4;
  `)
  old.close()

  const migrated = createStore(path)
  try {
    assert.deepEqual(migrated.listPractices('session-a'), [{ ...document, revision: 1 }])
    assert.deepEqual(migrated.listAgentMemories('session-a'), [])
    assert.deepEqual(migrated.listConversationPractices('session-a'), [])
  } finally {
    migrated.close()
  }
})
