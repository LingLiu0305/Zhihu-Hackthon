import { randomUUID } from 'node:crypto'
import { normalizeZhihuAnswerUrl } from './zhihu-url.mjs'

function failure(code, message, status) {
  return Response.json({ ok: false, data: null, error: { code, message } }, { status })
}

export async function acceptExplore(request, sessionId, store) {
  let text
  try {
    text = await request.text()
  } catch {
    return failure('BAD_REQUEST', '请求内容无法读取。', 400)
  }
  if (Buffer.byteLength(text, 'utf8') > 16 * 1024) {
    return failure('BAD_REQUEST', '请求内容不能超过 16 KiB。', 413)
  }

  let body
  try { body = JSON.parse(text) } catch { return failure('BAD_REQUEST', '请求内容必须是 JSON。', 400) }
  if (!body || typeof body !== 'object' || Array.isArray(body) || !body.goal || typeof body.goal !== 'object' || Array.isArray(body.goal)) {
    return failure('BAD_REQUEST', 'goal 必须是目标对象。', 400)
  }
  const question = body.goal.question
  const intent = body.goal.intent
  if (typeof question !== 'string' || !question.trim() || question.trim().length > 500 || typeof intent !== 'string' || !intent.trim() || intent.trim().length > 500) {
    return failure('BAD_REQUEST', '目标问题和意图必须为 1–500 个字符。', 400)
  }
  let originalAnswerUrl = null
  if (body.goal.originalAnswerUrl !== undefined && body.goal.originalAnswerUrl !== null) {
    originalAnswerUrl = normalizeZhihuAnswerUrl(body.goal.originalAnswerUrl)
    if (!originalAnswerUrl) return failure('BAD_REQUEST', '知乎原回答链接无效，请重新确认目标。', 400)
  }
  if (body.requestId !== undefined && (typeof body.requestId !== 'string' || !body.requestId.trim() || body.requestId.trim().length > 128)) {
    return failure('BAD_REQUEST', 'requestId 必须是 1–128 个字符的字符串。', 400)
  }

  const practiceId = body.practiceId ?? null
  const topic = body.topic ?? null
  if ((practiceId !== null && (typeof practiceId !== 'string' || !practiceId.trim() || practiceId.length > 128)) ||
    (topic !== null && (typeof topic !== 'string' || !topic.trim() || topic.length > 200))) {
    return failure('BAD_REQUEST', 'practiceId 或 topic 无效。', 400)
  }
  if (practiceId !== null && !store.getNotebookItem(sessionId, 'practice', practiceId)) {
    return failure('PRACTICE_NOT_FOUND', '找不到关联实践。', 404)
  }

  try {
    const result = store.createExploration({
      id: `exp_${randomUUID()}`,
      sessionId,
      requestId: body.requestId?.trim() || null,
      goal: { question: question.trim(), intent: intent.trim(), originalAnswerUrl },
      originalAnswerUrl,
      practiceId, topic: topic?.trim() ?? null,
    })
    return Response.json({ ok: true, data: { exploreId: result.record.id }, error: null })
  } catch (error) {
    if (error?.code === 'REQUEST_CONFLICT') return failure('REQUEST_CONFLICT', error.message, 409)
    if (error?.code === 'RATE_LIMITED') return failure('RATE_LIMITED', error.message, 429)
    return failure('SERVER_ERROR', '无法保存探索任务，请稍后重试。', 500)
  }
}
