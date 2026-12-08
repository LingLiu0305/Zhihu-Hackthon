import { useCallback, useEffect, useRef } from 'react'
import { useSnowhouse } from './state/store.jsx'
import { Action } from './state/machine.js'
import * as api from './services/api.js'
import SnowhouseApp from './hig/SnowhouseApp.jsx'

const ACTIVE_EXPLORE_KEY = 'kanshan-active-exploration-v1'

function readActiveExplore() {
  try {
    const value = JSON.parse(localStorage.getItem(ACTIVE_EXPLORE_KEY) || 'null')
    return value?.version === 1 && value.goal && typeof value.requestId === 'string' ? value : null
  } catch {
    return null
  }
}

function writeActiveExplore(value) {
  try {
    if (value) localStorage.setItem(ACTIVE_EXPLORE_KEY, JSON.stringify(value))
    else localStorage.removeItem(ACTIVE_EXPLORE_KEY)
  } catch {}
}

export default function App() {
  const { state, dispatch } = useSnowhouse()
  const taskRef = useRef(null)
  const generationRef = useRef(0)
  const lastTopicRef = useRef('阅读和休息如何不被打断')
  const activeExploreRef = useRef(null)

  const cancelPoll = () => {
    taskRef.current?.abort()
    taskRef.current = null
    generationRef.current++
  }

  // 页面隐藏或卸载时取消旧轮询（API.md 契约）
  useEffect(() => {
    const abortOnLeave = () => taskRef.current?.abort()
    window.addEventListener('pagehide', abortOnLeave)
    return () => {
      window.removeEventListener('pagehide', abortOnLeave)
      taskRef.current?.abort()
    }
  }, [])

  const startExplore = useCallback(
    async (question, savedPointer = null) => {
      const clean = String(question || '').trim() || '阅读和休息如何不被打断'
      lastTopicRef.current = clean
      cancelPoll()
      function remember(pointer) {
        activeExploreRef.current = pointer
        if (!api.USE_MOCK) writeActiveExplore(pointer)
      }
      remember(savedPointer)
      const genId = ++generationRef.current
      const controller = new AbortController()
      taskRef.current = controller
      dispatch({ type: 'CLEAR_ROUND' })
      dispatch({ type: Action.DEPART })
      try {
        let pointer = savedPointer
        if (!pointer) {
          const goalRes = await api.postGoal({ question: clean })
          if (genId !== generationRef.current || controller.signal.aborted) return
          const goal = goalRes.goal || { question: clean, intent: clean, originalAnswerUrl: null }
          pointer = { version: 1, requestId: crypto.randomUUID(), exploreId: null, goal }
          remember(pointer)
        }
        dispatch({ type: Action.SET_GOAL, goal: pointer.goal })
        let { exploreId } = pointer
        if (!exploreId) {
          const accepted = await api.postExplore({ goal: pointer.goal, requestId: pointer.requestId })
          if (genId !== generationRef.current || controller.signal.aborted) return
          exploreId = accepted.exploreId
          remember({ ...pointer, exploreId })
        }
        dispatch({ type: 'SET_EXPLORE_ID', exploreId })
        const result = await api.pollStatus({
          exploreId,
          signal: controller.signal,
          onStep: (note) => {
            if (genId === generationRef.current) {
              if (note.goal) dispatch({ type: Action.SET_GOAL, goal: note.goal })
              dispatch({ type: Action.UPDATE_NOTE, note })
            }
          },
        })
        if (genId !== generationRef.current) return
        remember(null)
        dispatch({ type: Action.RETURN, cards: result.cards, cardMode: result.cardMode })
        dispatch({ type: Action.UPDATE_NOTE, note: { cardsFound: result.cardsFound } })
      } catch (e) {
        if (genId === generationRef.current && e.name !== 'AbortError') {
          if (activeExploreRef.current && ['EXPLORE_FAILED', 'INVALID_EXPLORE_ID'].includes(e.code)) {
            remember({ ...activeExploreRef.current, failed: true })
          }
          dispatch({ type: Action.SET_ERROR, error: e.message })
        }
      } finally {
        if (genId === generationRef.current) taskRef.current = null
      }
    },
    [dispatch]
  )

  useEffect(() => {
    let active = true
    const generation = generationRef.current
    api.getJournal().then(journal => {
      if (!active) return
      dispatch({ type: 'LOAD_JOURNAL', journal })
      if (api.USE_MOCK || generationRef.current !== generation) return
      const pointer = readActiveExplore()
      if (pointer) void startExplore(pointer.goal.question, pointer)
    }).catch(() => {})
    return () => { active = false }
  }, [dispatch, startExplore])

  const retryExplore = useCallback(() => {
    const pointer = activeExploreRef.current ?? readActiveExplore()
    const next = pointer?.failed
      ? { ...pointer, requestId: crypto.randomUUID(), exploreId: null, failed: false }
      : pointer
    return startExplore(next?.goal.question || lastTopicRef.current, next)
  }, [startExplore])

  const validateZhihuUrl = useCallback(async (link) => {
    const res = await api.postGoal({ question: '查看知乎回答并整理实践', link })
    return res?.goal || { originalAnswerUrl: link }
  }, [])

  const runExchange = useCallback(
    async ({ feedback, attemptedAction, goal }) => {
      if (!state.exploreId) throw new Error('当前轮次无采风 exploreId')
      const ids = (state.cards.fox || []).slice(0, 2).map((c) => c.id)
      return api.postExchange({
        exploreId: state.exploreId,
        feedback,
        selectedCardIds: ids,
        goal: goal || state.goal,
        attemptedAction,
      })
    },
    [state.exploreId, state.cards.fox, state.goal]
  )

  const syncJournal = useCallback(
    async ({ entryId, entry }) => {
      const result = await api.postJournal({
        entry: { ...entry, entryId },
        entryId,
        exploreId: state.exploreId || undefined,
        usedCardIds: [],
      })
      const savedEntry = result?.entry || { ...entry, entryId }
      dispatch({ type: Action.SAVE_JOURNAL, entry: savedEntry })
      return savedEntry
    },
    [dispatch, state.exploreId]
  )

  return (
    <SnowhouseApp
      foxStatus={state.fox}
      exploreId={state.exploreId}
      exploreNote={state.note}
      exploreCards={state.cards.fox || []}
      exploreCardMode={state.cardMode}
      exploreError={state.error || ''}
      legacyJournal={state.journal}
      onStartExplore={startExplore}
      onRetryExplore={retryExplore}
      onValidateZhihuUrl={validateZhihuUrl}
      onRunExchange={runExchange}
      onSyncJournal={syncJournal}
    />
  )
}
