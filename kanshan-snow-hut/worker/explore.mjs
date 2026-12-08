import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { curateKnowledgeCards, createSearchExcerptCards } from '../lib/knowledge-cards.ts'

const sleep = ms => new Promise(resolveSleep => setTimeout(resolveSleep, ms))

export async function processNextExplore(store, { search, now = Date.now(), clock = () => Date.now(), leaseMs = 120_000, minimumDelayMs = 0 } = {}) {
  const task = store.claimNext({ now, leaseMs, maxAttempts: 2, maxQueueAgeMs: 300_000, minimumDelayMs })
  if (!task) return false
  try {
    const result = await search(task.goal)
    const normalized = Array.isArray(result) ? { cards: result, cardMode: null } : result
    store.finishExploration({
      id: task.id,
      leaseToken: task.leaseToken,
      cards: normalized.cards,
      cardMode: normalized.cardMode,
      now: clock(),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : '知乎搜索失败，请稍后重试。'
    store.failExploration({ id: task.id, leaseToken: task.leaseToken, message, now: clock() })
  }
  return true
}

export async function searchAndCurate(
  goal,
  { searchCandidates, requestJson } = {},
) {
  const candidates = await searchCandidates(goal)
  if (!candidates.length) return { cards: [], cardMode: null }

  try {
    return await curateKnowledgeCards(goal, candidates, requestJson)
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : null
    if (!['AUTH_REQUIRED', 'RETRIEVE_FAILED', 'SERVER_ERROR', 'INVALID_KNOWLEDGE_CARD_DRAFT'].includes(code)) {
      throw error
    }
    const cards = createSearchExcerptCards(candidates)
    return { cards, cardMode: cards.length ? 'search_excerpt' : null }
  }
}

export async function runWorker() {
  const [{ store }, searchModule, cardModelModule] = await Promise.all([
    import('../lib/store-instance.mjs'),
    import('../lib/zhihu-search.ts'),
    import('../lib/card-model.ts'),
  ])
  const delay = Number(process.env.EXPLORE_MIN_DELAY_MS ?? 0)
  const minimumDelayMs = Number.isSafeInteger(delay) && delay >= 0 ? delay : 0
  let running = true
  const stop = () => { running = false }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    while (running) {
      const worked = await processNextExplore(store, {
        minimumDelayMs,
        search: (goal) => searchAndCurate(goal, {
          searchCandidates: searchModule.searchZhihuCandidates,
          requestJson: (messages) => cardModelModule.requestCardModelJson(messages),
        }),
      })
      if (!worked && running) await sleep(1_000)
    }
  } finally {
    store.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runWorker().catch(error => {
    console.error(`探索 worker 启动失败：${error instanceof Error ? error.message : '未知错误'}`)
    process.exitCode = 1
  })
}
