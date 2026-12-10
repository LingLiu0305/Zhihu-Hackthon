import { useEffect, useState } from 'react'
import { pollStatus } from '../services/api.js'
import { listChatPractices, startChatPracticeExploration } from '../services/conversation.js'

const emptyCards = []
const HOUR = 60 * 60 * 1000
const MINUTE = 60 * 1000
const NORMAL_PACING = Object.freeze({ mode: 'normal', minMs: HOUR, maxMs: 4 * HOUR })
const FAST_PACING = Object.freeze({ mode: 'fast', minMs: MINUTE, maxMs: 4 * MINUTE })
const NOW_PACING = Object.freeze({ mode: 'now', minMs: 0, maxMs: 0 })

// 仅开发环境的验收加速开关，复用 coreAssets.devToolsEnabled 的约定：DEV 且 ?devTools=1。
// returnPacing=fast 压成 1–4 分钟，=now 直接跳到归来时刻。生产构建恒为正式 1–4 小时。
// dev 参数仅供测试注入；运行时一律取 import.meta.env.DEV。
export function currentReturnPacing(search = globalThis.location?.search ?? '', dev = import.meta.env?.DEV === true) {
  if (!dev) return NORMAL_PACING
  const params = new URLSearchParams(search)
  if (params.get('devTools') !== '1') return NORMAL_PACING
  const mode = params.get('returnPacing')
  if (mode === 'now') return NOW_PACING
  if (mode === 'fast') return FAST_PACING
  return NORMAL_PACING
}

// 加速模式必须在页面上明示，避免把压缩过的等待误认为交付默认节奏。
export function returnPacingNotice(pacing = currentReturnPacing()) {
  if (pacing.mode === 'now') return '（开发加速：已直接跳到归来时刻，仅用于验收）'
  if (pacing.mode === 'fast') return '（开发加速：归来节奏压缩为 1–4 分钟，非交付默认）'
  return ''
}

// 归来时间以探索 createdAt 为锚点，由 practiceId + exploreId 稳定散列到 [minMs, maxMs]。
export function practiceReturnAt(practiceId, startedAt, exploreId = '', pacing = currentReturnPacing()) {
  if (startedAt == null) return null
  const start = typeof startedAt === 'number' ? startedAt : Date.parse(startedAt)
  if (!Number.isFinite(start)) return null
  let hash = 2166136261
  for (const char of `${practiceId}:${exploreId}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  const span = Math.max(0, pacing.maxMs - pacing.minMs)
  const duration = pacing.minMs + (span ? (hash >>> 0) % (span + 1) : 0)
  return start + duration
}

// 后台 status=returned 只代表知乎检索完成；故事角色是否到家由独立归来时间门控决定。
export function hasReturnedToSnowhouse(result, returnAt, now = Date.now()) {
  return result?.status === 'returned' && (!returnAt || now >= returnAt)
}

export function practiceExplorationStatus(task, result, now = Date.now(), pacing = currentReturnPacing()) {
  if (!task) return null
  const returnAt = practiceReturnAt(task.practiceId, result?.createdAt ?? task.startedAt, task.id, pacing)
  const searching = result?.status === 'exploring'
  const failed = result?.status === 'error' || result?.status === 'unavailable'
  const completed = hasReturnedToSnowhouse(result, returnAt, now)
  return {
    fox: completed ? 'returned' : failed ? 'error' : 'exploring',
    exploreId: task.id,
    returnAt,
    returnInMs: returnAt ? Math.max(0, returnAt - now) : null,
    cards: completed ? result?.cards?.fox?.filter(card => !card.demo && card.sourceUrl) ?? emptyCards : emptyCards,
    cardMode: result?.cardMode,
    retrievalNote: result,
    retrievalError: result?.message,
    searchComplete: result?.status === 'returned',
    searching,
  }
}

// 所有页面共用同一个归来计时心跳，避免多处各自 setInterval 造成状态漂移。
export function useReturnClock(result, returnAt) {
  const [clock, setClock] = useState(Date.now())
  useEffect(() => {
    if (result?.status !== 'returned' || !returnAt || clock >= returnAt) return
    const timer = window.setInterval(() => setClock(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [result?.status, returnAt, clock])
  return clock
}

export function practiceReturnLabel(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '即将回来'
  const minutes = Math.ceil(ms / 60_000)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return hours ? `${hours} 小时${rest ? ` ${rest} 分钟` : ''}` : `${minutes} 分钟`
}

export function returnedExplorationNote(cardsFound, unreadCount) {
  if (unreadCount > 0) {
    return { title: '看山带回新收获', text: unreadCount + ' 条本轮经验，去背包看看吧。' }
  }
  return {
    title: '看山采风回来了',
    text: !Number.isInteger(cardsFound) || cardsFound < 0
      ? '本轮采风已完成，真实检索卡片数暂无数量。'
      : cardsFound > 0
      ? '本次带回 ' + cardsFound + ' 条经验，可以在看山的背包回看。'
      : '本次没有找到合适的知乎经验。',
  }
}

export function usePracticeExploration(enabled) {
  const [task, setTask] = useState(null)
  const [snapshot, setSnapshot] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [retrying, setRetrying] = useState(false)

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    listChatPractices(controller.signal).then(items => {
      const practice = items.find(item => item.exploreId)
      if (practice && !controller.signal.aborted) {
        setTask(current => current ?? { id: practice.exploreId, practiceId: practice.id, title: practice.title, startedAt: practice.startedAt })
      }
    }).catch(() => {})
    return () => controller.abort()
  }, [enabled])

  const exploreId = task?.id
  useEffect(() => {
    if (!exploreId) return
    const controller = new AbortController()
    pollStatus({ exploreId, useMock: false, signal: controller.signal,
      onStep: data => setSnapshot({ id: exploreId, data }) }).catch(error => {
      if (!controller.signal.aborted) {
        setSnapshot(current => current?.id === exploreId && current.data.status === 'error' ? current
          : { id: exploreId, data: { status: 'unavailable', message: error.message } })
      }
    })
    return () => controller.abort()
  }, [exploreId, attempt])

  const result = snapshot?.id === exploreId ? snapshot?.data : null
  const returnAt = practiceReturnAt(task?.practiceId, result?.createdAt ?? task?.startedAt, exploreId)
  const clock = useReturnClock(result, returnAt)

  function track(practice) {
    if (practice.exploreId) setTask(current => current?.id === practice.exploreId ? current
      : { id: practice.exploreId, practiceId: practice.id, title: practice.title, startedAt: practice.startedAt })
  }

  async function retry() {
    if (!task || retrying) return
    if (result?.status !== 'error') {
      setSnapshot(null)
      setAttempt(value => value + 1)
      return
    }
    setRetrying(true)
    try {
      const updated = await startChatPracticeExploration(task.practiceId, result.goal?.question || task.title)
      if (updated.exploreId === task.id) {
        setSnapshot(null)
        setAttempt(value => value + 1)
      } else if (updated.exploreId) {
        setTask(current => current?.id === task.id
          ? { id: updated.exploreId, practiceId: updated.id, title: updated.title } : current)
      }
    } catch (error) {
      setSnapshot({ id: task.id, data: { ...result, message: error.message } })
    } finally {
      setRetrying(false)
    }
  }

  return { task: task ? { ...task, returnAt } : task, result, track, retry, retrying, clock }
}
