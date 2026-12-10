import { readConversationStream } from './conversationStream.js'
import { mockGoal, mockCards, mockAnalysis } from './mock.js'

export const USE_MOCK = import.meta.env?.VITE_USE_MOCK !== 'false'
const wait = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(new DOMException('已取消', 'AbortError'))
  const finish = () => { signal?.removeEventListener('abort', abort); resolve() }
  const abort = () => { clearTimeout(id); signal?.removeEventListener('abort', abort); reject(new DOMException('已取消', 'AbortError')) }
  const id = setTimeout(finish, ms)
  signal?.addEventListener('abort', abort, { once: true })
})
function unwrapResponse(body, status = 200, path = '/api') {
  if (status < 200 || status >= 300 || body?.ok === false) {
    const error = new Error(body?.error?.message || `接口 ${path} 请求失败（HTTP ${status}）`)
    error.status = status
    error.code = body?.error?.code
    throw error
  }
  return body?.ok === true && 'data' in body ? body.data : body
}
function exchangePayload({ exploreId, feedback, selectedCardIds = [], goal, attemptedAction }) {
  return { exploreId, feedback, selectedCardIds: selectedCardIds.filter(id => typeof id === 'string'), goal, ...(attemptedAction?.trim() ? { attemptedAction: attemptedAction.trim() } : {}) }
}

let sessionReady

function ensureSession() {
  // Parallel first requests can receive different anonymous cookies and orphan a saved reply.
  sessionReady ??= fetch('/api/conversation', {
    credentials: 'same-origin',
    signal: AbortSignal.timeout(10_000),
  }).then(async response => {
    unwrapResponse(await response.json(), response.status, '/api/conversation')
  }).catch(error => {
    sessionReady = undefined
    throw error
  })
  return sessionReady
}

export async function request(path, options = {}, { timeoutMs, onFrame } = {}) {
  options.signal?.throwIfAborted()
  await ensureSession()
  options.signal?.throwIfAborted()
  const controller = new AbortController()
  const externalSignal = options.signal
  let timedOut = false
  let timeoutId
  const abortFromCaller = () => controller.abort()
  if (externalSignal?.aborted) controller.abort()
  else externalSignal?.addEventListener('abort', abortFromCaller, { once: true })
  if (timeoutMs) timeoutId = setTimeout(() => { timedOut = true; controller.abort() }, timeoutMs)
  try {
    const res = await fetch(path, { credentials: 'same-origin', ...options, signal: controller.signal, headers: { 'Content-Type': 'application/json', ...options.headers } })
    if (onFrame && res.body && res.headers.get('content-type')?.includes('application/x-ndjson')) {
      const { envelope, status } = await readConversationStream(res.body, onFrame)
      return unwrapResponse(envelope, status, path)
    }
    let body
    try { body = await res.json() } catch (error) {
      if (timedOut) throw new Error(`接口 ${path} 请求超时，请重试`)
      throw new Error(`接口 ${path} 返回了无法解析的数据（HTTP ${res.status}）：${error.message}`)
    }
    return unwrapResponse(body, res.status, path)
  } catch (error) {
    if (timedOut) throw new Error(`接口 ${path} 请求超时，请重试`)
    throw error
  } finally {
    clearTimeout(timeoutId)
    externalSignal?.removeEventListener('abort', abortFromCaller)
  }
}
export async function postGoal(payload) {
  if (USE_MOCK) { await wait(250); return { goal: { ...mockGoal, question: payload.question }, tasks: { user: '今晚试一次把手机放远，并记录实际情况', fox: '整理关于减少睡前刷屏的演示建议' } } }
  return request('/api/goal', { method: 'POST', body: JSON.stringify(payload) })
}
export async function postExplore({ goal, requestId }) {
  if (USE_MOCK) { await wait(150); return { exploreId: `demo-${Date.now()}` } }
  return request('/api/explore', { method: 'POST', body: JSON.stringify({ goal, requestId }) })
}
export async function pollStatus({ exploreId, onStep, signal, useMock = USE_MOCK }) {
  if (useMock) {
    const stages = [
      { delay: 0, note: { status: 'exploring', location: '雪屋·出发', currentTask: '背上小背包，从雪屋出发去知乎采风…', cardsFound: 0 } },
      { delay: 16600, note: { status: 'exploring', location: '雪松林·遇见同路人', currentTask: '穿过雪松林，寻找相似经历的同路人…', cardsFound: 0 } },
      { delay: 16700, note: { status: 'exploring', location: '问答树屋·听不同看法', currentTask: '到达问答树屋，正在翻阅大家的真实回答…', cardsFound: 1 } },
      { delay: 16700, note: { status: 'returned', location: '雪屋·带回经验', currentTask: '带回了新的经验，快去背包看看吧～', cardsFound: mockCards.fox?.length || 2 } },
    ]
    for (const stage of stages) {
      if (stage.delay > 0) await wait(stage.delay, signal)
      onStep?.(stage.note)
    }
    return { cards: mockCards, cardsFound: mockCards.fox?.length || 2 }
  }
  const deadline = Date.now() + 70000
  while (true) {
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError')
    const remaining = deadline - Date.now()
    if (remaining <= 0) throw new Error('页面等待时间已到，采风仍可在后台进行。请重试查看原任务。')
    const data = await request(`/api/status?id=${encodeURIComponent(exploreId)}`, { signal }, { timeoutMs: Math.min(10000, remaining) }); onStep?.(data)
    if (data.status === 'returned') return { cards: data.cards || { user: [], fox: [] }, cardsFound: data.cardsFound, cardMode: data.cardMode, createdAt: data.createdAt }
    if (data.status === 'error') {
      const error = new Error(data.message || '检索失败，请重试')
      error.code = 'EXPLORE_FAILED'
      throw error
    }
    await wait(Math.min(1000, Math.max(0, deadline - Date.now())), signal)
  }
}
export async function postExchange({ exploreId, feedback, selectedCardIds, goal, attemptedAction }) {
  if (USE_MOCK) { await wait(400); const a = mockAnalysis(feedback); return { ...a, usedCardIds: [], demo: true } }
  return request('/api/exchange', { method: 'POST', body: JSON.stringify(exchangePayload({ exploreId, feedback, selectedCardIds, goal, attemptedAction })) })
}
export async function getJournal() { return USE_MOCK ? JSON.parse(localStorage.getItem('snowhouse-demo-journal') || '[]') : (await request('/api/journal')).history || [] }
export async function postJournal({ entry, entryId, exploreId, usedCardIds }) {
  if (USE_MOCK) { await wait(250); const list = JSON.parse(localStorage.getItem('snowhouse-demo-journal') || '[]'); localStorage.setItem('snowhouse-demo-journal', JSON.stringify([entry, ...list])); return { ok: true } }
  return request('/api/journal', { method: 'POST', body: JSON.stringify({ entry, entryId, exploreId, usedCardIds }) })
}
export async function generatePublicShareDraft(evidence, signal) {
  if (USE_MOCK) {
    await wait(300, signal)
    return {
      title: `我是怎么尝试「${evidence.topic}」的`,
      body: [
        evidence.goal && `这次我想试着解决一个具体问题：${evidence.goal}`,
        evidence.actualAction || evidence.records[0],
        evidence.records.length > 1 && evidence.records.at(-1),
      ].filter(Boolean).join('\n\n'),
    }
  }
  return request('/api/share-draft', {
    method: 'POST', signal, body: JSON.stringify(evidence),
  }, { timeoutMs: 20_000 })
}

export async function discussExperience({ conversationId, experience, practice, signal }) {
  if (USE_MOCK) return { content: `根据这张经验卡的摘要，可以先试试这一步：${experience.summary}`, basis: 'summary' }
  return request('/api/conversation/experience', {
    method: 'POST', signal, body: JSON.stringify({ conversationId, experience, practice }),
  }, { timeoutMs: 28000 })
}

export async function postPlanDraft({ mode = 'create', messages = [], practice = null, firstAction }) {
  if (USE_MOCK) {
    await wait(300)
    if (mode === 'adjust') {
      return {
        action: '1. 先缩小单次尝试范围，每次只做最轻松的一小步。\n2. 做完后简单记录感受，不给自己设硬性压力。',
        reason: '结合刚才聊到的情况，先把起步门槛降下来更易坚持。',
        changeLabel: '降低起步门槛',
      }
    }
    return {
      title: '轻量尝试计划',
      goal: '把刚才聊到的想法落成一个轻松可执行的小步骤。',
      action: '1. 先挑一个 15 分钟内能完成的小动作试一次。\n2. 试完记下最真实的感受。',
      period: '2 周',
      frequency: '每次尝试后',
    }
  }
  return request('/api/plan-draft', {
    method: 'POST',
    body: JSON.stringify({ mode, messages, practice, firstAction }),
  }, { timeoutMs: 30000 })
}
