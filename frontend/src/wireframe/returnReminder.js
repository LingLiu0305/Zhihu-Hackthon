import { useEffect, useState } from 'react'

export const REMINDER_INDEX_KEY = 'kanshan-return-reminder-index'

// 只在本浏览器记录「已提醒过的 exploreId」，用于跨刷新去重；不同匿名会话互不干扰。
export function readNotifiedExplorations(storage) {
  try {
    const parsed = JSON.parse(storage?.getItem(REMINDER_INDEX_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(id => typeof id === 'string' && id) : []
  } catch {
    return []
  }
}

export function markNotified(exploreId, storage, notified = readNotifiedExplorations(storage)) {
  if (!exploreId || notified.includes(exploreId)) return notified
  const next = [...notified, exploreId].slice(-50)
  try { storage?.setItem(REMINDER_INDEX_KEY, JSON.stringify(next)) } catch { /* 存储不可用时仍在本会话内去重 */ }
  return next
}

// status=returned 仅代表后台检索完成；只有到故事归来时间才提醒，且每轮只提醒一次。
export function reminderDecision({ exploreId, returnAt, status, now = Date.now(), notified = [] }) {
  if (!exploreId || !Number.isFinite(returnAt) || status !== 'returned') return { action: 'none' }
  if (notified.includes(exploreId)) return { action: 'done' }
  if (now < returnAt) return { action: 'wait', delayMs: returnAt - now }
  return { action: 'notify' }
}

export function returnReminderText({ cardsFound = 0, delayed = false } = {}) {
  const prefix = delayed ? '你不在的时候，看山采风回来了。' : '看山采风回来了。'
  return cardsFound > 0
    ? `${prefix}这轮带回 ${cardsFound} 条经验，去便签和背包看看吧。`
    : `${prefix}去便签看看这轮的采风结果吧。`
}

// 页内定时提醒；浏览器系统通知仅在用户已授权时附带发送，不主动索取权限，也不是外部推送服务。
export function useReturnReminder({ exploreId, returnAt, status, cardsFound = 0, enabled = true }) {
  const [notified, setNotified] = useState(() => readNotifiedExplorations(globalThis.localStorage))
  const [notice, setNotice] = useState('')
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!enabled) return
    const now = Date.now()
    const decision = reminderDecision({ exploreId, returnAt, status, now, notified })
    if (decision.action === 'wait') {
      const timer = globalThis.setTimeout(() => setTick(value => value + 1), Math.min(decision.delayMs, 2_147_000_000))
      return () => globalThis.clearTimeout(timer)
    }
    if (decision.action !== 'notify') return
    setNotified(markNotified(exploreId, globalThis.localStorage, notified))
    setNotice(returnReminderText({ cardsFound, delayed: now - returnAt > 60_000 }))
    const NotificationConstructor = globalThis.Notification
    if (NotificationConstructor?.permission === 'granted') {
      try {
        new NotificationConstructor('看山回来了', { body: '这轮采风的收获已经放进雪屋了。' })
      } catch { /* 部分平台不支持构造调用，页内提醒仍生效 */ }
    }
  }, [enabled, exploreId, returnAt, status, cardsFound, notified, tick])

  return { notice, dismiss: () => setNotice('') }
}
