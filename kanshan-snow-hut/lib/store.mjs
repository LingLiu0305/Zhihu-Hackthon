import { randomUUID } from 'node:crypto'
import { chmodSync, mkdirSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const schemaV1 = `
CREATE TABLE IF NOT EXISTS explorations (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  request_id TEXT,
  goal_json TEXT NOT NULL,
  original_answer_url TEXT,
  status TEXT NOT NULL CHECK (status IN ('exploring', 'returned', 'error')),
  cards_json TEXT NOT NULL DEFAULT '{"user":[],"fox":[]}',
  cards_found INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_token TEXT,
  lease_until INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(session_id, request_id)
);
CREATE INDEX IF NOT EXISTS explorations_queue_idx
  ON explorations(status, created_at, lease_until);
CREATE TABLE IF NOT EXISTS journal_entries (
  session_id TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  explore_id TEXT,
  entry_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(session_id, entry_id)
);
`

const schemaV2 = `
ALTER TABLE explorations ADD COLUMN card_mode TEXT;
PRAGMA user_version = 2;
`

const schemaV3 = `
CREATE TABLE IF NOT EXISTS conversation_turns (
  position INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  starts_conversation INTEGER NOT NULL,
  user_message_json TEXT NOT NULL,
  assistant_message_json TEXT NOT NULL,
  UNIQUE(session_id, request_id)
);
CREATE INDEX IF NOT EXISTS conversation_turns_history_idx
  ON conversation_turns(session_id, conversation_id, position);
PRAGMA user_version = 3;
`

function decodeConversationTurn(row) {
  if (!row) return null
  return {
    conversationId: row.conversation_id,
    requestId: row.request_id,
    startsConversation: row.starts_conversation === 1,
    userMessage: JSON.parse(row.user_message_json),
    assistantMessage: JSON.parse(row.assistant_message_json),
  }
}

function decodeExploration(row) {
  if (!row) return null
  return {
    id: row.id,
    sessionId: row.session_id,
    requestId: row.request_id,
    goal: JSON.parse(row.goal_json),
    originalAnswerUrl: row.original_answer_url,
    status: row.status,
    cards: JSON.parse(row.cards_json),
    cardsFound: row.cards_found,
    cardMode: row.card_mode ?? null,
    message: row.error_message ?? undefined,
    attempts: row.attempts,
    leaseToken: row.lease_token ?? undefined,
    leaseUntil: row.lease_until ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function attachCode(error, code) {
  error.code = code
  return error
}

export function defaultDatabasePath(env = process.env) {
  const configured = env.KANSHAN_DB_PATH?.trim()
  if (configured && !isAbsolute(configured)) {
    throw new Error('KANSHAN_DB_PATH 必须是绝对路径。')
  }
  return configured || resolve(process.cwd(), 'data/kanshan.sqlite')
}

export function createStore(databasePath = defaultDatabasePath()) {
  const path = resolve(/* turbopackIgnore: true */ databasePath)
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path)
  chmodSync(path, 0o600)
  db.exec('PRAGMA busy_timeout = 2500; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  db.exec('BEGIN IMMEDIATE')
  try {
    const version = db.prepare('PRAGMA user_version').get().user_version
    if (version < 1) db.exec(`${schemaV1} PRAGMA user_version = 1;`)
    if (version < 2) db.exec(schemaV2)
    if (version < 3) db.exec(schemaV3)
    db.exec('COMMIT')
  } catch (error) {
    try { db.exec('ROLLBACK') } catch {}
    db.close()
    throw error
  }

  const findExploration = db.prepare('SELECT * FROM explorations WHERE session_id = ? AND id = ?')
  const findRequest = db.prepare('SELECT * FROM explorations WHERE session_id = ? AND request_id = ?')
  const findTurn = db.prepare('SELECT * FROM conversation_turns WHERE session_id = ? AND request_id = ?')
  const findRecentTurns = db.prepare(`SELECT * FROM conversation_turns
    WHERE session_id = ? AND conversation_id = ? ORDER BY position DESC LIMIT ?`)

  return {
    path,
    close() { db.close() },
    createExploration({ id = `exp_${randomUUID()}`, sessionId, requestId, goal, originalAnswerUrl = null, now = Date.now() }) {
      db.exec('BEGIN IMMEDIATE')
      try {
        if (requestId) {
          const existing = findRequest.get(sessionId, requestId)
          if (existing) {
            const sameGoal = existing.goal_json === JSON.stringify(goal) && existing.original_answer_url === originalAnswerUrl
            if (!sameGoal) throw attachCode(new Error('requestId 已用于不同目标。'), 'REQUEST_CONFLICT')
            db.exec('COMMIT')
            return { created: false, record: decodeExploration(existing) }
          }
        }
        const active = db.prepare("SELECT COUNT(*) AS count FROM explorations WHERE session_id = ? AND status = 'exploring'").get(sessionId).count
        if (active >= 3) throw attachCode(new Error('当前会话已有 3 个未完成的探索。'), 'RATE_LIMITED')
        db.prepare(`INSERT INTO explorations
          (id, session_id, request_id, goal_json, original_answer_url, status, cards_json, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 'exploring', '{"user":[],"fox":[]}', ?, ?)`)
          .run(id, sessionId, requestId ?? null, JSON.stringify(goal), originalAnswerUrl, now, now)
        db.exec('COMMIT')
        return { created: true, record: decodeExploration(findExploration.get(sessionId, id)) }
      } catch (error) {
        try { db.exec('ROLLBACK') } catch {}
        throw error
      }
    },
    getExploration(sessionId, id) {
      return decodeExploration(findExploration.get(sessionId, id))
    },
    getExplorationById(id) {
      return decodeExploration(db.prepare('SELECT * FROM explorations WHERE id = ?').get(id))
    },
    listExplorations(sessionId) {
      return db.prepare('SELECT * FROM explorations WHERE session_id = ? ORDER BY created_at DESC').all(sessionId).map(decodeExploration)
    },
    claimNext({ now = Date.now(), leaseMs = 120_000, maxAttempts = 2, maxQueueAgeMs = 300_000 } = {}) {
      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare("UPDATE explorations SET status = 'error', error_message = '任务等待过久，请重新开始探索。', updated_at = ? WHERE status = 'exploring' AND lease_token IS NULL AND created_at < ?")
          .run(now, now - maxQueueAgeMs)
        db.prepare("UPDATE explorations SET status = 'error', error_message = '探索服务中断次数过多，请重新开始。', lease_token = NULL, lease_until = NULL, updated_at = ? WHERE status = 'exploring' AND lease_until <= ? AND attempts >= ?")
          .run(now, now, maxAttempts)
        const row = db.prepare("SELECT * FROM explorations WHERE status = 'exploring' AND attempts < ? AND (lease_token IS NULL OR lease_until <= ?) ORDER BY created_at ASC LIMIT 1")
          .get(maxAttempts, now)
        if (!row) { db.exec('COMMIT'); return null }
        const token = randomUUID()
        db.prepare("UPDATE explorations SET attempts = attempts + 1, lease_token = ?, lease_until = ?, updated_at = ? WHERE id = ? AND status = 'exploring' AND (lease_token IS NULL OR lease_until <= ?)")
          .run(token, now + leaseMs, now, row.id, now)
        const claimed = db.prepare('SELECT * FROM explorations WHERE id = ?').get(row.id)
        db.exec('COMMIT')
        return { ...decodeExploration(claimed), leaseToken: token }
      } catch (error) {
        try { db.exec('ROLLBACK') } catch {}
        throw error
      }
    },
    finishExploration({ id, leaseToken, cards, cardMode = null, now = Date.now() }) {
      const cardsFound = cards.filter(card => !card.demo && card.sourceUrl).length
      const result = db.prepare("UPDATE explorations SET status = 'returned', cards_json = ?, cards_found = ?, card_mode = ?, error_message = NULL, lease_token = NULL, lease_until = NULL, updated_at = ? WHERE id = ? AND status = 'exploring' AND lease_token = ? AND lease_until > ?")
        .run(JSON.stringify({ user: [], fox: cards }), cardsFound, cardMode, now, id, leaseToken, now)
      return Number(result.changes) === 1
    },
    failExploration({ id, leaseToken, message, now = Date.now() }) {
      const result = db.prepare("UPDATE explorations SET status = 'error', error_message = ?, lease_token = NULL, lease_until = NULL, updated_at = ? WHERE id = ? AND status = 'exploring' AND lease_token = ? AND lease_until > ?")
        .run(message, now, id, leaseToken, now)
      return Number(result.changes) === 1
    },
    addJournalEntry({ sessionId, entryId = randomUUID(), exploreId = null, entry, now = Date.now() }) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const entryJson = JSON.stringify(entry)
        const existing = db.prepare('SELECT entry_json, explore_id FROM journal_entries WHERE session_id = ? AND entry_id = ?')
          .get(sessionId, entryId)
        if (existing) {
          if (existing.entry_json !== entryJson || existing.explore_id !== exploreId) {
            throw attachCode(new Error('entryId 已用于不同手账内容。'), 'REQUEST_CONFLICT')
          }
          db.exec('COMMIT')
          return { entryId, entry: JSON.parse(existing.entry_json), created: false }
        }
        db.prepare('INSERT INTO journal_entries(session_id, entry_id, explore_id, entry_json, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(sessionId, entryId, exploreId, entryJson, now)
        db.exec('COMMIT')
        return { entryId, entry, created: true }
      } catch (error) {
        try { db.exec('ROLLBACK') } catch {}
        throw error
      }
    },
    listJournal(sessionId) {
      return db.prepare('SELECT entry_json FROM journal_entries WHERE session_id = ? ORDER BY created_at DESC, rowid DESC')
        .all(sessionId).map(row => JSON.parse(row.entry_json))
    },
    getConversationTurn(sessionId, requestId) {
      return decodeConversationTurn(findTurn.get(sessionId, requestId))
    },
    listConversationTurns(sessionId, conversationId, limit = -1) {
      return findRecentTurns.all(sessionId, conversationId, limit).reverse().map(decodeConversationTurn)
    },
    appendConversationTurn({ sessionId, previousMessageId, turn }) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const existing = decodeConversationTurn(findTurn.get(sessionId, turn.requestId))
        if (existing) {
          db.exec('COMMIT')
          return existing
        }
        const latest = decodeConversationTurn(findRecentTurns.get(sessionId, turn.conversationId, 1))
        if ((latest?.assistantMessage.messageId ?? null) !== previousMessageId) {
          throw attachCode(new Error('对话已有新的回复，请刷新对话后重试。'), 'CONVERSATION_CHANGED')
        }
        db.prepare(`INSERT INTO conversation_turns
          (session_id, conversation_id, request_id, starts_conversation, user_message_json, assistant_message_json)
          VALUES (?, ?, ?, ?, ?, ?)`)
          .run(sessionId, turn.conversationId, turn.requestId, Number(turn.startsConversation),
            JSON.stringify(turn.userMessage), JSON.stringify(turn.assistantMessage))
        db.exec('COMMIT')
        return turn
      } catch (error) {
        try { db.exec('ROLLBACK') } catch {}
        throw error
      }
    },
  }
}
