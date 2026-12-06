import { mockGoal, mockCards, mockAnalysis } from './mock.js'

export const USE_MOCK = import.meta.env?.VITE_USE_MOCK !== 'false'
const wait = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(new DOMException('已取消', 'AbortError'))
  const finish = () => { signal?.removeEventListener('abort', abort); resolve() }
  const abort = () => { clearTimeout(id); signal?.removeEventListener('abort', abort); reject(new DOMException('已取消', 'AbortError')) }
  const id = setTimeout(finish, ms)
  signal?.addEventListener('abort', abort, { once: true })
})
export function unwrapResponse(body, status = 200, path = '/api') {
  if (status < 200 || status >= 300 || body?.ok === false) {
    const error = new Error(body?.error?.message || `接口 ${path} 请求失败（HTTP ${status}）`)
    error.status = status
    throw error
  }
  return body?.ok === true && 'data' in body ? body.data : body
}
export function exchangePayload({ exploreId, feedback, selectedCardIds = [], goal }) {
  return { exploreId, feedback, selectedCardIds: selectedCardIds.filter(id => typeof id === 'string'), goal }
}
export async function request(path, options = {}, { timeoutMs } = {}) {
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
    for (const step of [{ status: 'exploring', location: '经验森林', currentTask: '整理睡前习惯建议', cardsFound: 0 }, { status: 'returned', location: '雪屋', currentTask: '演示资料已整理', cardsFound: 0 }]) { await wait(500, signal); onStep?.(step) }
    return { cards: mockCards, cardsFound: 0 }
  }
  const deadline = Date.now() + 40000
  for (let i = 0; i < 40; i++) {
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError')
    const remaining = deadline - Date.now()
    if (remaining <= 0) throw new Error('检索等待超时，请重试')
    const data = await request(`/api/status?id=${encodeURIComponent(exploreId)}`, { signal }, { timeoutMs: Math.min(10000, remaining) }); onStep?.(data)
    if (data.status === 'returned') return { cards: data.cards || { user: [], fox: [] }, cardsFound: data.cardsFound, cardMode: data.cardMode, createdAt: data.createdAt }
    if (data.status === 'error') throw new Error(data.message || '检索失败，请重试')
    await wait(Math.min(1000, Math.max(0, deadline - Date.now())), signal)
  }
  throw new Error('检索等待超时，请重试')
}
export async function postExchange({ exploreId, feedback, selectedCardIds, goal }) {
  if (USE_MOCK) { await wait(400); const a = mockAnalysis(feedback); return { ...a, usedCardIds: [], demo: true } }
  return request('/api/exchange', { method: 'POST', body: JSON.stringify(exchangePayload({ exploreId, feedback, selectedCardIds, goal })) })
}
export async function getJournal() { return USE_MOCK ? JSON.parse(localStorage.getItem('snowhouse-demo-journal') || '[]') : (await request('/api/journal')).history || [] }
export async function postJournal({ entry }) {
  if (USE_MOCK) { await wait(250); const list = JSON.parse(localStorage.getItem('snowhouse-demo-journal') || '[]'); localStorage.setItem('snowhouse-demo-journal', JSON.stringify([entry, ...list])); return { ok: true } }
  return request('/api/journal', { method: 'POST', body: JSON.stringify({ entry }) })
}
