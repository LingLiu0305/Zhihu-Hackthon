export const emptyNotebook = { practices: [], drafts: {}, questions: [], seen: [], hidden: [] }

export const statuses = { ready: '未开始', active: '进行中', paused: '已搁置', ended: '已结束' }

export function createPractice(draft, id) {
  return { ...draft, id, draftId: draft.id, status: 'ready', records: [], versions: [], recordDraft: '', privateDraft: '', privateNote: '', journalStatus: 'not_created', sharing: 'private' }
}

export function finishPractice(practice, review) {
  if (practice.review || !review.attempted || !review.result || !review.next || !review.summary.trim()) return practice
  return { ...practice, status: 'ended', endedAt: new Date().toISOString(), review: { ...review }, journalStatus: 'not_created', sharing: 'private' }
}

export function appendRecord(practice, record) {
  if (!record?.text?.trim() || practice.records.some(existing => existing.id === record.id ||
    (record.sourceMessageId && existing.sourceMessageId === record.sourceMessageId))) return practice
  return { ...practice, records: [...practice.records, record] }
}

export function adoptAdjustment(practice, action, reason, time = new Date().toISOString()) {
  const next = action.trim()
  const why = reason.trim()
  if (!next || !why || next === practice.action) return practice
  return { ...practice,
    versions: [...practice.versions, { version: practice.versions.length + 1, from: practice.action, to: next, reason: why, time }],
    action: next, adjustDraft: undefined, adjustReasonDraft: undefined,
  }
}

export function prepareJournal(practice, time = new Date().toISOString()) {
  if (practice.status !== 'ended' || !practice.review || practice.journalStatus === 'ready') return practice
  return { ...practice, journalStatus: 'ready', journalCreatedAt: time }
}

export function careIntervalMs(frequency = '') {
  const value = String(frequency).trim()
  const unit = value.match(/每\s*(\d+)\s*(天|日|周|星期|月)/)
  if (unit) {
    const amount = Number(unit[1])
    const multiplier = /月/.test(unit[2]) ? 30 : /周|星期/.test(unit[2]) ? 7 : 1
    return amount > 0 ? amount * multiplier * 86400000 : null
  }
  if (/每天|每日|每\s*天|每\s*日/.test(value)) return 86400000
  if (/每周|每星期/.test(value)) return 7 * 86400000
  return null
}

export function shouldShowCare(practice, now = Date.now()) {
  if (!practice || practice.status !== 'active' || Number(practice.careDeferredUntil) > now) return false
  const interval = careIntervalMs(practice.frequency)
  if (!interval) return false
  const lastActivity = practice.records?.at(-1)?.time || practice.startedAt
  const lastTime = typeof lastActivity === 'string' ? Date.parse(lastActivity) : Number(lastActivity)
  return Number.isFinite(lastTime) && now - lastTime >= interval
}

export function publicPost(practice, includePrivate = false) {
  return [
    practice.title,
    '实践方法：' + practice.action,
    '实践回顾：' + practice.review.summary,
    '下一步：' + practice.review.next,
    practice.source?.url && '参考来源：' + practice.source.url,
    includePrivate && practice.privateNote && '个人感想：' + practice.privateNote,
  ].filter(Boolean).join('\n\n')
}
