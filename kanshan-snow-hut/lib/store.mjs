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

const notebookSchema = `
CREATE TABLE IF NOT EXISTS conversation_regenerations (
  session_id TEXT NOT NULL, request_id TEXT NOT NULL, conversation_id TEXT NOT NULL,
  turn_json TEXT NOT NULL, PRIMARY KEY(session_id, request_id)
);
CREATE TABLE IF NOT EXISTS notebook_items (
  session_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, document_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL, PRIMARY KEY(session_id, kind, id)
);
CREATE TABLE IF NOT EXISTS plan_draft_limits (
  session_id TEXT PRIMARY KEY, window_start INTEGER NOT NULL, hits INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS exploration_links (
  session_id TEXT NOT NULL, explore_id TEXT NOT NULL, practice_id TEXT, topic TEXT,
  PRIMARY KEY(session_id, explore_id)
);
`

function decodeConversationTurn(row) {
  if (!row) return null
  return {
    conversationId: row.conversation_id,
    requestId: row.request_id,
    startsConversation: row.starts_conversation === 1,
    userMessage: { ...JSON.parse(row.user_message_json), requestId: row.request_id },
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
    db.exec(schemaV1)
    if (version < 1) db.exec('PRAGMA user_version = 1;')
    if (version < 2) db.exec(schemaV2)
    if (version < 3) db.exec(schemaV3)
    db.exec(notebookSchema)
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

  const journalEntry = db.prepare('SELECT entry_json FROM journal_entries WHERE session_id = ? AND entry_id = ?')
  const findItem = db.prepare('SELECT document_json FROM notebook_items WHERE session_id = ? AND kind = ? AND id = ?')
  const writeItem = db.prepare(`INSERT INTO notebook_items VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(session_id, kind, id) DO UPDATE SET document_json = excluded.document_json, updated_at = excluded.updated_at`)
  const findRegeneration = db.prepare('SELECT turn_json FROM conversation_regenerations WHERE session_id = ? AND request_id = ?')
  const decode = (row, field) => row ? JSON.parse(row[field]) : null
  function transaction(callback) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = callback()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  return {
    path,
    close() { db.close() },
    createExploration({ id = `exp_${randomUUID()}`, sessionId, requestId, goal, originalAnswerUrl = null, practiceId = null, topic = null, now = Date.now() }) {
      db.exec('BEGIN IMMEDIATE')
      try {
        if (requestId) {
          const existing = findRequest.get(sessionId, requestId)
          if (existing) {
            const sameGoal = existing.goal_json === JSON.stringify(goal) && existing.original_answer_url === originalAnswerUrl
            const link = db.prepare('SELECT practice_id, topic FROM exploration_links WHERE session_id = ? AND explore_id = ?')
              .get(sessionId, existing.id)
            if (!sameGoal || (link?.practice_id ?? null) !== practiceId || (link?.topic ?? null) !== topic) throw attachCode(new Error('requestId 已用于不同目标。'), 'REQUEST_CONFLICT')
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
        if (practiceId || topic) db.prepare('INSERT INTO exploration_links VALUES (?, ?, ?, ?)').run(sessionId, id, practiceId, topic)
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
    claimNext({ now = Date.now(), leaseMs = 120_000, maxAttempts = 2, maxQueueAgeMs = 300_000, minimumDelayMs = 0 } = {}) {
      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare("UPDATE explorations SET status = 'error', error_message = '任务等待过久，请重新开始探索。', updated_at = ? WHERE status = 'exploring' AND lease_token IS NULL AND created_at < ?")
          .run(now, now - maxQueueAgeMs - minimumDelayMs)
        db.prepare("UPDATE explorations SET status = 'error', error_message = '探索服务中断次数过多，请重新开始。', lease_token = NULL, lease_until = NULL, updated_at = ? WHERE status = 'exploring' AND lease_until <= ? AND attempts >= ?")
          .run(now, now, maxAttempts)
        const row = db.prepare("SELECT * FROM explorations WHERE status = 'exploring' AND (? = 0 OR created_at <= ?) AND attempts < ? AND (lease_token IS NULL OR lease_until <= ?) ORDER BY created_at ASC LIMIT 1")
          .get(minimumDelayMs, now - minimumDelayMs, maxAttempts, now)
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
      return db.prepare('SELECT entry_id, entry_json FROM journal_entries WHERE session_id = ? ORDER BY created_at DESC, rowid DESC')
        .all(sessionId).map(row => ({ ...JSON.parse(row.entry_json), entryId: row.entry_id }))
    },
    updateJournalEntry(sessionId, id, patch) {
      return transaction(() => {
        const previous = decode(journalEntry.get(sessionId, id), 'entry_json')
        if (!previous) return null
        const entry = { ...previous, entryId: id, ...patch }
        db.prepare('UPDATE journal_entries SET entry_json = ? WHERE session_id = ? AND entry_id = ?')
          .run(JSON.stringify(entry), sessionId, id)
        return entry
      })
    },
    deleteJournalEntry(sessionId, id) {
      return Number(db.prepare('DELETE FROM journal_entries WHERE session_id = ? AND entry_id = ?').run(sessionId, id).changes) === 1
    },
    listConversations(sessionId, limit, offset) {
      return db.prepare(`WITH grouped AS (
        SELECT conversation_id, COUNT(*) AS turn_count, MIN(position) AS first_position, MAX(position) AS last_position
        FROM conversation_turns WHERE session_id = ? GROUP BY conversation_id
      ) SELECT grouped.conversation_id AS conversationId, turn_count AS turnCount,
        json_extract(first.user_message_json, '$.content') AS opening,
        json_extract(last.assistant_message_json, '$.conversationTopic.title') AS title,
        json_extract(last.assistant_message_json, '$.conversationTopic.summary') AS summary,
        json_extract(last.assistant_message_json, '$.createdAt') AS updatedAt
        FROM grouped JOIN conversation_turns first ON first.position = first_position
        JOIN conversation_turns last ON last.position = last_position
        ORDER BY updatedAt DESC, last_position DESC LIMIT ? OFFSET ?`).all(sessionId, limit, offset).map(row => ({
        conversationId: row.conversationId, turnCount: row.turnCount, updatedAt: row.updatedAt,
        title: row.title ?? row.opening.split(/\r?\n/u)[0].slice(0, 28),
        preview: row.summary ?? row.opening.slice(0, 120),
      }))
    },
    getRegeneration(sessionId, requestId) {
      return decode(findRegeneration.get(sessionId, requestId), 'turn_json')
    },
    replaceConversationReply(sessionId, requestId, turn, previousMessageId) {
      return transaction(() => {
        const existing = decode(findRegeneration.get(sessionId, requestId), 'turn_json')
        if (existing) {
          if (existing.conversationId !== turn.conversationId) throw attachCode(new Error('requestId 已用于另一段对话。'), 'REQUEST_CONFLICT')
          return existing
        }
        const latest = findRecentTurns.get(sessionId, turn.conversationId, 1)
        if (decodeConversationTurn(latest)?.assistantMessage.messageId !== previousMessageId) {
          throw attachCode(new Error('对话已有更新，请刷新后重试。'), 'CONVERSATION_CHANGED')
        }
        db.prepare('UPDATE conversation_turns SET assistant_message_json = ? WHERE position = ?')
          .run(JSON.stringify(turn.assistantMessage), latest.position)
        db.prepare('INSERT INTO conversation_regenerations VALUES (?, ?, ?, ?)')
          .run(sessionId, requestId, turn.conversationId, JSON.stringify(turn))
        return turn
      })
    },
    getNotebookItem(sessionId, kind, id) {
      return decode(findItem.get(sessionId, kind, id), 'document_json')
    },
    listNotebookItems(sessionId, kind) {
      return db.prepare('SELECT document_json FROM notebook_items WHERE session_id = ? AND kind = ? ORDER BY updated_at DESC, rowid DESC')
        .all(sessionId, kind).map(row => decode(row, 'document_json'))
    },
    changeNotebookItem(sessionId, kind, id, change) {
      return transaction(() => {
        const previous = decode(findItem.get(sessionId, kind, id), 'document_json')
        const result = change(previous)
        if (result === undefined) return null
        const { item, journal } = result
        if (item === null) db.prepare('DELETE FROM notebook_items WHERE session_id = ? AND kind = ? AND id = ?').run(sessionId, kind, id)
        else if (item !== previous) writeItem.run(sessionId, kind, id, JSON.stringify(item), Date.now())
        if (journal) db.prepare('INSERT INTO journal_entries VALUES (?, ?, NULL, ?, ?) ON CONFLICT(session_id, entry_id) DO NOTHING')
          .run(sessionId, journal.entryId, JSON.stringify(journal), Date.now())
        return result
      })
    },
    consumePlanDraft(sessionId, now) {
      return transaction(() => {
        const window = now - now % 60_000
        db.prepare('DELETE FROM plan_draft_limits WHERE window_start < ?').run(window)
        const row = db.prepare(`INSERT INTO plan_draft_limits VALUES (?, ?, 1)
          ON CONFLICT(session_id) DO UPDATE SET hits = hits + 1 RETURNING hits`).get(sessionId, window)
        return row.hits <= 8
      })
    },
    listExplorationLinks(sessionId) {
      return db.prepare('SELECT explore_id AS exploreId, practice_id AS practiceId, topic FROM exploration_links WHERE session_id = ?').all(sessionId)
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
