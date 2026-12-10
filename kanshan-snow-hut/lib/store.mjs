import { randomUUID } from 'node:crypto'
import { chmodSync, mkdirSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'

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

const schemaV4 = `
CREATE TABLE agent_summaries (
  session_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  through_position INTEGER NOT NULL,
  summary_json TEXT NOT NULL,
  PRIMARY KEY(session_id, conversation_id)
);
CREATE TABLE agent_memories (
  session_id TEXT NOT NULL,
  id TEXT NOT NULL,
  memory_key TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('goal', 'preference', 'constraint', 'experience', 'feedback')),
  topic TEXT NOT NULL,
  content TEXT NOT NULL,
  source_message_id TEXT NOT NULL,
  source_position INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(session_id, id),
  UNIQUE(session_id, memory_key)
);
CREATE INDEX agent_memories_recent_idx ON agent_memories(session_id, source_position DESC);
CREATE TABLE agent_memory_epochs (
  session_id TEXT PRIMARY KEY,
  epoch INTEGER NOT NULL
);
PRAGMA user_version = 4;
`

const schemaV5 = `
CREATE TABLE agent_pending_turns (
  session_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  conversation_id TEXT,
  user_message_json TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY(session_id, request_id)
);
CREATE INDEX agent_pending_turns_expiry_idx ON agent_pending_turns(expires_at);
PRAGMA user_version = 5;
`

const schemaV6 = `
CREATE TABLE conversation_practices (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  title TEXT NOT NULL,
  timing TEXT NOT NULL,
  first_action TEXT NOT NULL,
  plan_json TEXT,
  feedback TEXT NOT NULL DEFAULT '',
  started_at INTEGER NOT NULL,
  feedback_at INTEGER,
  UNIQUE(session_id, conversation_id, message_id)
);
CREATE INDEX conversation_practices_list_idx ON conversation_practices(session_id, started_at DESC);
PRAGMA user_version = 6;
`

const schemaV7 = `
ALTER TABLE conversation_practices ADD COLUMN feedback_revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE conversation_practices ADD COLUMN review_json TEXT;
UPDATE conversation_practices SET feedback_revision = 1 WHERE feedback_at IS NOT NULL;
PRAGMA user_version = 7;
`

const schemaV8 = `
ALTER TABLE conversation_practices ADD COLUMN explore_id TEXT;
ALTER TABLE conversation_practices ADD COLUMN selected_card_ids_json TEXT NOT NULL DEFAULT '[]';
PRAGMA user_version = 8;
`

const schemaV9 = `
ALTER TABLE conversation_practices RENAME TO conversation_practices_v8;
CREATE TABLE conversation_practices (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  title TEXT NOT NULL,
  timing TEXT NOT NULL,
  first_action TEXT NOT NULL,
  plan_json TEXT,
  feedback TEXT NOT NULL DEFAULT '',
  started_at INTEGER NOT NULL,
  feedback_at INTEGER,
  feedback_revision INTEGER NOT NULL DEFAULT 0,
  review_json TEXT,
  explore_id TEXT,
  selected_card_ids_json TEXT NOT NULL DEFAULT '[]',
  previous_practice_id TEXT,
  previous_journal_json TEXT,
  round_number INTEGER NOT NULL DEFAULT 1
);
INSERT INTO conversation_practices (
  id, session_id, conversation_id, message_id, title, timing, first_action, plan_json, feedback,
  started_at, feedback_at, feedback_revision, review_json, explore_id, selected_card_ids_json
)
SELECT id, session_id, conversation_id, message_id, title, timing, first_action, plan_json, feedback,
  started_at, feedback_at, feedback_revision, review_json, explore_id, selected_card_ids_json
FROM conversation_practices_v8;
DROP TABLE conversation_practices_v8;
CREATE INDEX conversation_practices_list_idx ON conversation_practices(session_id, started_at DESC);
CREATE UNIQUE INDEX conversation_practices_root_idx
  ON conversation_practices(session_id, conversation_id, message_id) WHERE previous_practice_id IS NULL;
CREATE UNIQUE INDEX conversation_practices_next_idx
  ON conversation_practices(session_id, previous_practice_id) WHERE previous_practice_id IS NOT NULL;
PRAGMA user_version = 9;
`

const schemaV10 = `
CREATE TABLE IF NOT EXISTS practices (
  session_id TEXT NOT NULL,
  id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  document_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(session_id, id)
);
ALTER TABLE conversation_practices ADD COLUMN review_version INTEGER;
INSERT OR IGNORE INTO practices (session_id, id, revision, document_json, created_at)
SELECT session_id, id, 1, json_object(
  'id', id, 'title', title, 'action', first_action, 'period', timing,
  'status', 'active', 'versions', json_array(),
  'startedAt', strftime('%Y-%m-%dT%H:%M:%fZ', started_at / 1000.0, 'unixepoch'),
  'records', CASE WHEN feedback <> '' THEN json_array(json_object(
    'id', 'migrated_' || id, 'text', feedback, 'version', 1,
    'time', strftime('%Y-%m-%dT%H:%M:%fZ', COALESCE(feedback_at, started_at) / 1000.0, 'unixepoch')
  )) ELSE json_array() END
), started_at FROM conversation_practices;
UPDATE conversation_practices SET review_version = feedback_revision + (
  SELECT revision FROM practices WHERE practices.session_id = conversation_practices.session_id
    AND practices.id = conversation_practices.id
) WHERE review_json IS NOT NULL;
PRAGMA user_version = 10;
`

const allowedPracticeTransitions = {
  ready: ['ready', 'active'],
  active: ['active', 'paused', 'ended'],
  paused: ['paused', 'active', 'ended'],
  ended: ['ended'],
}

const schemaV11 = `
CREATE TABLE IF NOT EXISTS agent_harness (
  session_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  state_json TEXT NOT NULL,
  PRIMARY KEY(session_id, conversation_id)
);
PRAGMA user_version = 11;
`;

function includesHistory(previous, next) {
  return next.length >= previous.length &&
    previous.every((item, index) => isDeepStrictEqual(item, next[index]))
}

function allowsPracticeChange(previous, next) {
  if (!previous) return next.status === 'ready'
  if (previous.status === 'ended' || !allowedPracticeTransitions[previous.status].includes(next.status)) return false
  if (!includesHistory(previous.records, next.records) || !includesHistory(previous.versions, next.versions)) return false
  if (previous.status === 'ready') return true
  const originalAction = next.versions[previous.versions.length]?.from ?? next.action
  return next.startedAt === previous.startedAt && originalAction === previous.action
}

function decodePractice(row) {
  return { ...JSON.parse(row.document_json), revision: row.revision, ...(row.agent_linked ? { agentLinked: true } : {}), ...(row.agent_journal_saved ? { agentJournalSaved: true } : {}) }
}

function decodeConversationPractice(row) {
  if (!row) return null
  return {
    id: row.id,
    conversationId: row.conversation_id,
    messageId: row.message_id,
    title: row.title,
    timing: row.timing,
    firstAction: row.first_action,
    plan: row.plan_json ? JSON.parse(row.plan_json) : null,
    feedback: row.feedback,
    startedAt: row.started_at,
    feedbackAt: row.feedback_at,
    feedbackRevision: row.feedback_revision,
    review: row.review_json ? JSON.parse(row.review_json) : null,
    exploreId: row.explore_id,
    selectedCardIds: JSON.parse(row.selected_card_ids_json),
    round: row.round_number,
    previousPracticeId: row.previous_practice_id,
    previous: row.previous_journal_json ? JSON.parse(row.previous_journal_json) : null,
  }
}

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
    if (version < 2) db.exec(schemaV2)
    if (version < 3) db.exec(schemaV3)
    // Both older branches used version 4 for different tables.
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'agent_summaries'").get()) {
      db.exec(schemaV4)
    }
    if (version < 5) db.exec(schemaV5)
    if (version < 6) db.exec(schemaV6)
    if (version < 7) db.exec(schemaV7)
    if (version < 8) db.exec(schemaV8)
    if (version < 9) db.exec(schemaV9)
    if (version < 10) db.exec(schemaV10)
    if (version < 11) db.exec(schemaV11)
    db.exec(notebookSchema)
    db.exec('COMMIT')
  } catch (error) {
    try { db.exec('ROLLBACK') } catch {}
    db.close()
    throw error
  }

  const findExploration = db.prepare('SELECT * FROM explorations WHERE session_id = ? AND id = ?')
  const findRequest = db.prepare('SELECT * FROM explorations WHERE session_id = ? AND request_id = ?')
  const journalEntry = db.prepare('SELECT entry_json FROM journal_entries WHERE session_id = ? AND entry_id = ?')
  const findItem = db.prepare('SELECT document_json FROM notebook_items WHERE session_id = ? AND kind = ? AND id = ?')
  const writeItem = db.prepare(`INSERT INTO notebook_items VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(session_id, kind, id) DO UPDATE SET document_json = excluded.document_json, updated_at = excluded.updated_at`)
  const findRegeneration = db.prepare('SELECT turn_json FROM conversation_regenerations WHERE session_id = ? AND request_id = ?')
  const decode = (row, field) => row ? JSON.parse(row[field]) : null

  const practiceFields = `p.*, EXISTS(
    SELECT 1 FROM conversation_practices a WHERE a.session_id = p.session_id AND a.id = p.id
  ) AS agent_linked, EXISTS(
    SELECT 1 FROM journal_entries j WHERE j.session_id = p.session_id AND j.entry_id = p.id
  ) AS agent_journal_saved`
  const findPractice = db.prepare(`SELECT ${practiceFields} FROM practices p WHERE p.session_id = ? AND p.id = ?`)
  const listPractices = db.prepare(`SELECT ${practiceFields} FROM practices p
    WHERE p.session_id = ? AND p.deleted = 0 ORDER BY p.created_at DESC, p.rowid DESC`)
  const insertPractice = db.prepare('INSERT INTO practices (session_id, id, revision, document_json, created_at) VALUES (?, ?, 1, ?, ?)')
  const updatePractice = db.prepare('UPDATE practices SET revision = ?, deleted = ?, document_json = ? WHERE session_id = ? AND id = ?')

  function changePractice(sessionId, id, expected, change) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const row = findPractice.get(sessionId, id)
      const result = change(row, (deleted, json) => {
        if (!row) insertPractice.run(sessionId, id, json, Date.now())
        else updatePractice.run(expected + 1, deleted, json, sessionId, id)
      })
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }


  const findConversationPractice = db.prepare('SELECT * FROM conversation_practices WHERE session_id = ? AND id = ?')

  const findPracticeJournal = db.prepare('SELECT entry_json FROM journal_entries WHERE session_id = ? AND entry_id = ?')

  function loadAgentPractice(sessionId, id) {
    const metadata = findConversationPractice.get(sessionId, id)
    const practice = findPractice.get(sessionId, id)
    if (!metadata || !practice || practice.deleted) return null
    const result = decodeConversationPractice(metadata)
    const document = decodePractice(practice)
    const record = document.records.at(-1)
    const feedbackRevision = metadata.feedback_revision + practice.revision
    const journal = document.status === 'ended' && findPracticeJournal.get(sessionId, id)
    return {
      ...result,
      planVersion: getPlanVersion(sessionId, result.conversationId, result.messageId)?.planVersion,
      title: document.title,
      firstAction: document.action,
      timing: document.period ?? result.timing,
      status: document.status,
      ...(journal && { journalEntry: JSON.parse(journal.entry_json) }),
      feedback: record?.text ?? '',
      feedbackAt: record ? Date.parse(record.time) : null,
      feedbackRevision,
      review: feedbackRevision === metadata.review_version ? result.review : null,
    }
  }

  function insertAgentPracticeDocument(sessionId, practice) {
    if (findPractice.get(sessionId, practice.id)) return
    insertPractice.run(sessionId, practice.id, JSON.stringify({
      id: practice.id, title: practice.title, action: practice.firstAction, period: practice.timing,
      status: 'active', records: [], versions: [], startedAt: new Date(practice.startedAt).toISOString(),
    }), practice.startedAt)
  }

  const findHarness = db.prepare('SELECT state_json FROM agent_harness WHERE session_id = ? AND conversation_id = ?')
  const writeHarness = db.prepare(`INSERT INTO agent_harness(session_id, conversation_id, state_json) VALUES (?, ?, ?)
    ON CONFLICT(session_id, conversation_id) DO UPDATE SET state_json = excluded.state_json`)
  const findPlanMessage = db.prepare(`SELECT assistant_message_json FROM conversation_turns
    WHERE session_id = ? AND conversation_id = ? AND json_extract(assistant_message_json, '$.messageId') = ?
`)
  const findRootPractice = db.prepare(`SELECT * FROM conversation_practices
    WHERE session_id = ? AND conversation_id = ? AND message_id = ? AND previous_practice_id IS NULL`)

  function getHarness(sessionId, conversationId) {
    const row = findHarness.get(sessionId, conversationId)
    return row ? JSON.parse(row.state_json) : null
  }

  function getPlanVersion(sessionId, conversationId, versionId) {
    const row = findPlanMessage.get(sessionId, conversationId, versionId)
    return row ? JSON.parse(row.assistant_message_json) : null
  }

  function confirmVersion(state, versionId) {
    if (!state || state.phase !== 'PLAN_REVIEW' || state.version?.versionId !== versionId) {
      throw attachCode(new Error('计划版本已过期'), 'PLAN_VERSION_CONFLICT')
    }
    return state.confirmedVersionId === versionId ? state
      : { ...state, confirmedVersionId: versionId, revision: state.revision + 1 }
  }

  const findTurn = db.prepare('SELECT * FROM conversation_turns WHERE session_id = ? AND request_id = ?')
  const findRecentTurns = db.prepare(`SELECT * FROM conversation_turns
    WHERE session_id = ? AND conversation_id = ? ORDER BY position DESC LIMIT ?`)

  const readMemoryEpoch = db.prepare('SELECT epoch FROM agent_memory_epochs WHERE session_id = ?')
  const readSummary = db.prepare(`SELECT through_position AS throughPosition, summary_json
    FROM agent_summaries WHERE session_id = ? AND conversation_id = ?`)
  const getMemoryEpoch = sessionId => readMemoryEpoch.get(sessionId)?.epoch ?? 0

  function writeTransaction(action) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = action()
      db.exec('COMMIT')
      return result
    } catch (error) {
      try { db.exec('ROLLBACK') } catch {}
      throw error
    }
  }

  function enqueueExploration({ id = `exp_${randomUUID()}`, sessionId, requestId, goal, originalAnswerUrl = null, practiceId = null, topic = null, now = Date.now() }) {
    if (requestId) {
      const existing = findRequest.get(sessionId, requestId)
      if (existing) {
        const sameGoal = existing.goal_json === JSON.stringify(goal) && existing.original_answer_url === originalAnswerUrl
        const link = db.prepare('SELECT practice_id, topic FROM exploration_links WHERE session_id = ? AND explore_id = ?')
          .get(sessionId, existing.id)
        if (!sameGoal || (link?.practice_id ?? null) !== practiceId || (link?.topic ?? null) !== topic) {
          throw attachCode(new Error('requestId 已用于不同目标。'), 'REQUEST_CONFLICT')
        }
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
    return { created: true, record: decodeExploration(findExploration.get(sessionId, id)) }
  }

  function queueConfirmedPlan(sessionId, state, message) {
    if (state.exploration?.exploreId || state.exploration?.reason === 'sensitive') return state
    const { versionId } = message.planVersion
    const question = message.plan.title.trim()
    if (/[\w.+-]+@[\w.-]+\.[a-z]{2,}|\d(?:[ -]?\d){6,}|密码|密钥|身份证|住址|手机号|银行卡|验证码/iu.test(question)) {
      return { ...state, exploration: { versionId, reason: 'sensitive' } }
    }
    try {
      const { record } = enqueueExploration({
        sessionId, requestId: 'confirmed-plan:' + versionId,
        goal: { question, intent: '寻找适用于这项实践的方法和经验', originalAnswerUrl: null },
      })
      return { ...state, exploration: { versionId, exploreId: record.id } }
    } catch (error) {
      if (error.code !== 'RATE_LIMITED') throw error
      return state.exploration?.reason === 'busy' ? state : { ...state, exploration: { versionId, reason: 'busy' } }
    }
  }

  return {
    path,
    close() { db.close() },
    listPractices(sessionId) {
      return listPractices.all(sessionId).map(decodePractice)
    },
    savePractice(sessionId, practice, expected) {
      const json = JSON.stringify(practice)
      return changePractice(sessionId, practice.id, expected, (row, write) => {
        if (row && !row.deleted && row.revision === expected + 1 && row.document_json === json) {
          return decodePractice(row)
        }
        if (!row && expected !== 0) {
          throw attachCode(new Error('未找到这次实践。'), 'PRACTICE_NOT_FOUND')
        }
        if (row && row.revision !== expected) {
          throw attachCode(new Error('实践已更新，请重新加载后再提交。'), 'REQUEST_CONFLICT')
        }
        const previous = row && JSON.parse(row.document_json)
        if (row && !row.deleted && row.document_json === json) return decodePractice(row)
        if ((row?.deleted && row.document_json !== json) || !allowsPracticeChange(previous, JSON.parse(json))) {
          throw attachCode(new Error('当前实践状态无法进行这项操作。'), 'PRACTICE_STATE_CONFLICT')
        }
        write(0, json)
        return decodePractice(findPractice.get(sessionId, practice.id))
      })
    },
    deletePractice(sessionId, id, expected) {
      return changePractice(sessionId, id, expected, (row, write) => {
        if (!row) throw attachCode(new Error('未找到这次实践。'), 'PRACTICE_NOT_FOUND')
        if (row.deleted && row.revision === expected + 1) return row.revision
        if (row.revision !== expected || row.deleted) {
          throw attachCode(new Error('实践已更新，请重新加载后再提交。'), 'REQUEST_CONFLICT')
        }
        if (JSON.parse(row.document_json).status !== 'ready') {
          throw attachCode(new Error('只能删除未开始的实践。'), 'PRACTICE_STATE_CONFLICT')
        }
        write(1, row.document_json)
        return expected + 1
      })
    },
    createExploration(input) {
      return writeTransaction(() => enqueueExploration(input))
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
      return writeTransaction(() => {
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
      return writeTransaction(() => {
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
      return writeTransaction(() => {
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
      return writeTransaction(() => {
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
    getAgentSummary(sessionId, conversationId) {
      const row = readSummary.get(sessionId, conversationId)
      return row ? { throughPosition: row.throughPosition, data: JSON.parse(row.summary_json) } : null
    },
    getAgentSummaryWork(sessionId, conversationId, afterPosition) {
      return db.prepare(`SELECT * FROM conversation_turns
        WHERE session_id = ? AND conversation_id = ? AND position > ?
          AND position <= (SELECT position FROM conversation_turns
            WHERE session_id = ? AND conversation_id = ? ORDER BY position DESC LIMIT 1 OFFSET 4)
        ORDER BY position LIMIT 8`).all(sessionId, conversationId, afterPosition, sessionId, conversationId)
        .map(row => ({ position: row.position, ...decodeConversationTurn(row) }))
    },
    saveAgentSummary(sessionId, conversationId, throughPosition, previousPosition, summary) {
      const result = db.prepare(`INSERT INTO agent_summaries(session_id, conversation_id, through_position, summary_json)
        SELECT ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM conversation_turns WHERE session_id = ? AND conversation_id = ? AND position = ?)
        ON CONFLICT(session_id, conversation_id) DO UPDATE SET
          through_position = excluded.through_position, summary_json = excluded.summary_json
        WHERE agent_summaries.through_position = ? AND excluded.through_position > agent_summaries.through_position`)
        .run(sessionId, conversationId, throughPosition, JSON.stringify(summary), sessionId, conversationId, throughPosition, previousPosition)
      return Number(result.changes) === 1
    },
    getAgentMemoryEpoch: getMemoryEpoch,
    listAgentMemories(sessionId, limit = 100) {
      return db.prepare(`SELECT id, type, topic, content, source_message_id AS sourceMessageId,
        created_at AS createdAt, updated_at AS updatedAt
        FROM agent_memories WHERE session_id = ? ORDER BY source_position DESC, id LIMIT ?`).all(sessionId, limit)
    },
    saveAgentMemories(sessionId, requestId, messageId, expectedEpoch, memories) {
      if (!memories.length) return []
      db.exec('BEGIN IMMEDIATE')
      try {
        const row = findTurn.get(sessionId, requestId)
        const turn = decodeConversationTurn(row)
        const written = []
        if (turn?.userMessage.messageId === messageId && getMemoryEpoch(sessionId) === expectedEpoch) {
          const upsert = db.prepare(`INSERT INTO agent_memories
            (session_id, id, memory_key, type, topic, content, source_message_id, source_position, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(session_id, memory_key) DO UPDATE SET
            type = excluded.type, topic = excluded.topic, content = excluded.content,
            source_message_id = excluded.source_message_id, source_position = excluded.source_position,
            updated_at = excluded.updated_at
            WHERE excluded.source_position > agent_memories.source_position
              AND (excluded.content != agent_memories.content OR excluded.type != agent_memories.type)
            RETURNING id, type, topic, content`)
          const existingKey = db.prepare('SELECT memory_key FROM agent_memories WHERE session_id = ? AND id = ?')
          const sameEvidence = db.prepare(`SELECT id, memory_key FROM agent_memories
            WHERE session_id = ? AND type = ? AND content = ? ORDER BY source_position DESC LIMIT 1`)
          const markRepeated = db.prepare(`UPDATE agent_memories SET source_position = ?
            WHERE session_id = ? AND memory_key = ? AND source_position < ? AND content = ? AND type = ?`)
          for (const memory of memories) {
            const target = memory.replacesId ? existingKey.get(sessionId, memory.replacesId) : null
            if (memory.replacesId && !target) continue
            const duplicate = sameEvidence.get(sessionId, memory.type, memory.content)
            const key = target?.memory_key ?? duplicate?.memory_key ?? memory.key
            const now = Date.now()
            const result = upsert.get(sessionId, randomUUID(), key, memory.type, memory.topic, memory.content,
              messageId, row.position, now, now)
            if (result) written.push(result)
            else markRepeated.run(row.position, sessionId, key, row.position, memory.content, memory.type)
          }
          db.prepare(`DELETE FROM agent_memories WHERE session_id = ? AND id IN
            (SELECT id FROM agent_memories WHERE session_id = ? ORDER BY source_position DESC, id LIMIT -1 OFFSET 100)`)
            .run(sessionId, sessionId)
        }
        db.exec('COMMIT')
        return written
      } catch (error) {
        try { db.exec('ROLLBACK') } catch {}
        throw error
      }
    },
    clearAgentMemories(sessionId) {
      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare(`INSERT INTO agent_memory_epochs(session_id, epoch) VALUES (?, 1)
          ON CONFLICT(session_id) DO UPDATE SET epoch = epoch + 1`).run(sessionId)
        const { changes } = db.prepare('DELETE FROM agent_memories WHERE session_id = ?').run(sessionId)
        db.exec('COMMIT')
        return Number(changes)
      } catch (error) {
        try { db.exec('ROLLBACK') } catch {}
        throw error
      }
    },
    stageAgentMessage(sessionId, requestId, conversationId, message) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const now = Date.now()
        db.prepare('DELETE FROM agent_pending_turns WHERE expires_at <= ?').run(now)
        const completed = decodeConversationTurn(findTurn.get(sessionId, requestId))
        if (completed) {
          db.exec('COMMIT')
          return { completed }
        }
        db.prepare(`INSERT INTO agent_pending_turns(session_id, request_id, conversation_id, user_message_json, expires_at)
          VALUES (?, ?, ?, ?, ?) ON CONFLICT(session_id, request_id) DO NOTHING`)
          .run(sessionId, requestId, conversationId ?? null, JSON.stringify(message), now + 15 * 60_000)
        const row = db.prepare(`SELECT conversation_id, user_message_json FROM agent_pending_turns
          WHERE session_id = ? AND request_id = ?`).get(sessionId, requestId)
        const pending = JSON.parse(row.user_message_json)
        if (row.conversation_id !== (conversationId ?? null) || pending.content !== message.content) {
          throw attachCode(new Error('requestId 已用于另一条消息。'), 'REQUEST_CONFLICT')
        }
        db.exec('COMMIT')
        return { pending }
      } catch (error) {
        try { db.exec('ROLLBACK') } catch {}
        throw error
      }
    },
    getHarness,
    getPlanVersion,
    confirmPlan(sessionId, conversationId, versionId) {
      return writeTransaction(() => {
        const message = getPlanVersion(sessionId, conversationId, versionId)
        if (!message?.planVersion) return null
        const state = getHarness(sessionId, conversationId)
        const confirmed = state?.phase === 'PRACTICING' && state.confirmedVersionId === versionId
          ? state : confirmVersion(state, versionId)
        const updated = confirmed.phase === 'PRACTICING'
          ? queueConfirmedPlan(sessionId, confirmed, message) : confirmed
        if (updated !== state) {
          updated.revision = state.revision + 1
          writeHarness.run(sessionId, conversationId, JSON.stringify(updated))
          const started = findRootPractice.get(sessionId, conversationId, versionId)
          if (started && updated.exploration?.exploreId && !started.explore_id) {
            db.prepare('UPDATE conversation_practices SET explore_id = ? WHERE session_id = ? AND id = ?')
              .run(updated.exploration.exploreId, sessionId, started.id)
          }
        }
        return updated
      })
    },
    startConversationPractice({ sessionId, conversationId, messageId, title, timing, firstAction, requireConfirmation }) {
      return writeTransaction(() => {
        const message = getPlanVersion(sessionId, conversationId, messageId)
        if (!message) return null
        const started = findRootPractice.get(sessionId, conversationId, messageId)
        if (started) return loadAgentPractice(sessionId, started.id)
        const state = getHarness(sessionId, conversationId)
        if (!message.plan && (state || requireConfirmation)) return null
        if (requireConfirmation && !message.planVersion) return null
        let exploreId = null
        if (message.planVersion) {
          if (requireConfirmation && state?.confirmedVersionId !== messageId) {
            throw attachCode(new Error('请先确认当前计划版本'), 'PLAN_VERSION_CONFLICT')
          }
          const confirmed = confirmVersion(state, messageId)
          const practicing = { ...confirmed, phase: 'PRACTICING', revision: state.revision + 1 }
          const updated = requireConfirmation || confirmed === state
            ? queueConfirmedPlan(sessionId, practicing, message) : practicing
          exploreId = updated.exploration?.exploreId ?? null
          writeHarness.run(sessionId, conversationId, JSON.stringify(updated))
        }
        const metadata = decodeConversationPractice(db.prepare(`INSERT INTO conversation_practices
          (id, session_id, conversation_id, message_id, title, timing, first_action, plan_json, started_at, explore_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`)
          .get(`prac_${randomUUID()}`, sessionId, conversationId, messageId, message.plan?.title ?? title,
            message.plan?.timing ?? timing, firstAction, message.plan ? JSON.stringify(message.plan) : null, Date.now(), exploreId))
        insertAgentPracticeDocument(sessionId, metadata)
        return loadAgentPractice(sessionId, metadata.id)
      })
    },
    startNextConversationPractice(sessionId, previousPracticeId, firstAction) {
      return writeTransaction(() => {
        const previous = findConversationPractice.get(sessionId, previousPracticeId)
        const document = loadAgentPractice(sessionId, previousPracticeId)
        if (!previous || !document) return null
        const next = db.prepare('SELECT * FROM conversation_practices WHERE session_id = ? AND previous_practice_id = ?')
          .get(sessionId, previousPracticeId)
        if (next) return loadAgentPractice(sessionId, next.id)
        const saved = db.prepare('SELECT entry_json FROM journal_entries WHERE session_id = ? AND entry_id = ?')
          .get(sessionId, previousPracticeId)
        if (!saved) throw attachCode(new Error('请先将上一轮的复盘保存到手帐。'), 'PRACTICE_JOURNAL_REQUIRED')
        const started = db.prepare(`INSERT INTO conversation_practices
          (id, session_id, conversation_id, message_id, title, timing, first_action, plan_json, started_at,
           previous_practice_id, previous_journal_json, round_number)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`)
          .get(`prac_${randomUUID()}`, sessionId, previous.conversation_id, previous.message_id, document.title,
            document.timing, firstAction, previous.plan_json, Date.now(), previous.id, saved.entry_json, previous.round_number + 1)
        insertAgentPracticeDocument(sessionId, decodeConversationPractice(started))
        return loadAgentPractice(sessionId, started.id)
      })
    },
    preparePracticeReview(sessionId, id) {
      return writeTransaction(() => {
        const row = findPractice.get(sessionId, id)
        if (!row || row.deleted) return null
        const item = decodePractice(row)
        if (item.status === 'ready') return null
        if (!findConversationPractice.get(sessionId, id)) {
          db.prepare(`INSERT INTO conversation_practices
            (id, session_id, conversation_id, message_id, title, timing, first_action, started_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(id, sessionId, 'native:' + id, id, item.title, item.period ?? '', item.action, Date.parse(item.startedAt))
        }
        return loadAgentPractice(sessionId, id)
      })
    },
    getConversationPractice(sessionId, id) {
      return loadAgentPractice(sessionId, id)
    },
    listConversationPractices(sessionId) {
      return db.prepare('SELECT * FROM conversation_practices WHERE session_id = ? ORDER BY started_at DESC, id')
        .all(sessionId).map(row => loadAgentPractice(sessionId, row.id)).filter(Boolean)
    },
    startPracticeExploration(sessionId, id, topic) {
      return writeTransaction(() => {
        const practice = findConversationPractice.get(sessionId, id)
        if (!practice || !loadAgentPractice(sessionId, id)) return null
        const current = practice.explore_id && findExploration.get(sessionId, practice.explore_id)
        if (current && (current.status === 'exploring' || (current.status === 'returned' && current.cards_found > 0))) {
          return loadAgentPractice(sessionId, id)
        }
        const { record } = enqueueExploration({
          sessionId, goal: { question: topic, intent: '寻找适用于这项实践的方法和经验', originalAnswerUrl: null },
        })
        const updated = db.prepare('UPDATE conversation_practices SET explore_id = ? WHERE session_id = ? AND id = ? RETURNING *')
          .get(record.id, sessionId, id)
        return loadAgentPractice(sessionId, updated.id)
      })
    },
    selectPracticeCards(sessionId, id, exploreId, ids) {
      return writeTransaction(() => {
        const practice = findConversationPractice.get(sessionId, id)
        if (!practice || !loadAgentPractice(sessionId, id)) return null
        const exploration = decodeExploration(findExploration.get(sessionId, exploreId))
        if (practice.explore_id !== exploreId || !exploration) {
          throw attachCode(new Error('这轮探索不属于当前实践。'), 'INVALID_EXPLORE_ID')
        }
        if (exploration.status !== 'returned') {
          throw attachCode(new Error('等这轮探索返回后再选卡。'), 'EXPLORE_NOT_READY')
        }
        const selected = [...new Set(ids)].sort()
        const available = new Set(exploration.cards.fox.filter(card => !card.demo && card.sourceUrl).map(card => card.id))
        if (selected.some(id => !available.has(id))) {
          throw attachCode(new Error('请选择这轮探索返回的知识卡。'), 'CARD_NOT_IN_EXPLORE')
        }
        const selection = JSON.stringify(selected)
        if (practice.selected_card_ids_json === selection) return loadAgentPractice(sessionId, id)
        const updated = db.prepare(`UPDATE conversation_practices
          SET selected_card_ids_json = ?, feedback_revision = feedback_revision + 1, review_json = NULL
          WHERE session_id = ? AND id = ? RETURNING *`).get(selection, sessionId, id)
        return loadAgentPractice(sessionId, updated.id)
      })
    },
    saveConversationPracticeFeedback(sessionId, id, feedback) {
      return writeTransaction(() => {
        const practice = loadAgentPractice(sessionId, id)
        if (!practice || practice.feedback === feedback) return practice
        const row = findPractice.get(sessionId, id)
        const document = JSON.parse(row.document_json)
        if (!['active', 'paused'].includes(document.status) || document.records.length >= 500) {
          throw attachCode(new Error('当前实践状态无法新增反馈。'), 'PRACTICE_STATE_CONFLICT')
        }
        document.records.push({ id: randomUUID(), text: feedback, time: new Date().toISOString(), version: document.versions.length + 1 })
        updatePractice.run(row.revision + 1, 0, JSON.stringify(document), sessionId, id)
        return loadAgentPractice(sessionId, id)
      })
    },
    saveConversationPracticeReview(sessionId, id, feedbackRevision, review) {
      return writeTransaction(() => {
        const practice = loadAgentPractice(sessionId, id)
        if (!practice || practice.feedbackRevision !== feedbackRevision || practice.review) return practice
        db.prepare('UPDATE conversation_practices SET review_json = ?, review_version = ? WHERE session_id = ? AND id = ?')
          .run(JSON.stringify(review), feedbackRevision, sessionId, id)
        return loadAgentPractice(sessionId, id)
      })
    },
    saveConversationPracticeJournal(sessionId, id, feedbackRevision, review, finish = false) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const practice = loadAgentPractice(sessionId, id)
        if (finish && practice?.journalEntry && practice.feedbackRevision === feedbackRevision + 1 &&
          practice.journalEntry.analysis === review.analysis && practice.journalEntry.next === review.next) {
          db.exec('COMMIT')
          return { practice, entry: practice.journalEntry }
        }
        if (!practice || practice.feedbackRevision !== feedbackRevision || !practice.review) {
          db.exec('COMMIT')
          return { practice, entry: null }
        }
        const confirmedReview = { ...review, ...(practice.review.sources?.length ? { sources: practice.review.sources } : {}) }
        const entry = {
          ...confirmedReview,
          practiceId: id,
          round: practice.round,
          goal: practice.title,
          firstAction: practice.firstAction,
          tried: practice.feedback,
          time: new Date(practice.feedbackAt).toISOString(),
        }
        db.prepare(`INSERT INTO journal_entries(session_id, entry_id, explore_id, entry_json, created_at)
          VALUES (?, ?, ?, ?, ?) ON CONFLICT(session_id, entry_id) DO UPDATE SET
          explore_id = excluded.explore_id, entry_json = excluded.entry_json`)
          .run(sessionId, id, confirmedReview.sources?.length ? practice.exploreId : null, JSON.stringify(entry), Date.now())
        const ending = finish && ['active', 'paused'].includes(practice.status)
        if (ending) {
          const row = findPractice.get(sessionId, id)
          const document = JSON.parse(row.document_json)
          document.status = 'ended'
          document.endedAt = new Date().toISOString()
          document.review = { attempted: '已记录实践反馈', result: '已确认复盘', next: review.next.slice(0, 200), summary: review.analysis }
          updatePractice.run(row.revision + 1, 0, JSON.stringify(document), sessionId, id)
        }
        db.prepare('UPDATE conversation_practices SET review_json = ?, review_version = ? WHERE session_id = ? AND id = ?')
          .run(JSON.stringify(confirmedReview), feedbackRevision + Number(ending), sessionId, id)
        const updated = loadAgentPractice(sessionId, id)
        db.exec('COMMIT')
        return { practice: updated, entry }
      } catch (error) {
        try { db.exec('ROLLBACK') } catch {}
        throw error
      }
    },
    getConversationTurn(sessionId, requestId) {
      return decodeConversationTurn(findTurn.get(sessionId, requestId))
    },
    listConversationTurns(sessionId, conversationId, limit = -1) {
      return findRecentTurns.all(sessionId, conversationId, limit).reverse().map(decodeConversationTurn)
    },
    appendConversationTurn({ sessionId, previousMessageId, turn, agent = false, harness }) {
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
        if (harness) {
          const current = getHarness(sessionId, turn.conversationId)
          if ((current?.revision ?? 0) + 1 !== harness.revision) {
            throw attachCode(new Error('对话阶段已更新，请刷新后重试。'), 'CONVERSATION_CHANGED')
          }
          writeHarness.run(sessionId, turn.conversationId, JSON.stringify(harness))
        }
        db.prepare(`INSERT INTO conversation_turns
          (session_id, conversation_id, request_id, starts_conversation, user_message_json, assistant_message_json)
          VALUES (?, ?, ?, ?, ?, ?)`)
          .run(sessionId, turn.conversationId, turn.requestId, Number(turn.startsConversation),
            JSON.stringify(turn.userMessage), JSON.stringify(turn.assistantMessage))
        if (agent) db.prepare('DELETE FROM agent_pending_turns WHERE session_id = ? AND request_id = ?').run(sessionId, turn.requestId)
        db.exec('COMMIT')
        return turn
      } catch (error) {
        try { db.exec('ROLLBACK') } catch {}
        throw error
      }
    },
  }
}
