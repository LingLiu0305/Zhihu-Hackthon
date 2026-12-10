import { useEffect, useMemo, useRef, useState } from 'react'
import backpack from './art/backpack.webp'
import kanshanBackpack from './art/kanshan-backpack.webp'
import {
  BottomSheet,
  Button,
  ConfirmModal,
  ContentListItem,
  EmptyStateBlock,
  HomeIndicator,
  IconCompass,
  IconSearch,
  LinkRow,
  StatusTag,
  TopNav,
  UndoSnackbar,
} from './components.jsx'
import {
  formatShortDate,
  formatTimeHM,
  QUESTION_STATUS_META,
} from './practiceStore.js'

function inferTopicCategory(topic = '') {
  const s = String(topic || '')
  if (/求职|面试|简历|作品集|岗位|实习|工作|应届/.test(s)) return '求职与作品集'
  if (/阅读|论文|读书|休息|专注|学习|考试|复习/.test(s)) return '阅读与休息'
  if (/焦虑|情绪|压力|睡眠|熬夜|习惯/.test(s)) return '情绪与生活'
  return '其他话题'
}

function buildKanshanTopicGroups(experiences, seenIds) {
  const map = new Map()
  for (const exp of experiences || []) {
    const topic = (exp.topic || '近期采风话题').trim()
    if (!map.has(topic)) {
      map.set(topic, {
        topic,
        category: inferTopicCategory(topic),
        items: [],
        unreadCount: 0,
        latestAt: exp.broughtAt || 0,
      })
    }
    const g = map.get(topic)
    g.items.push(exp)
    if (!seenIds.includes(exp.id)) g.unreadCount += 1
    if ((exp.broughtAt || 0) > g.latestAt) g.latestAt = exp.broughtAt || 0
  }
  return [...map.values()].sort((a, b) => {
    if ((b.unreadCount > 0) !== (a.unreadCount > 0)) return b.unreadCount - a.unreadCount
    return b.latestAt - a.latestAt
  })
}

const MEMO_LAYOUT_KEY = 'kanshan-memo-layout-v5'
const FELT_NOTES_STATE_KEY = 'kanshan-felt-notes-bag-v1'
const FELT_NOTES = [
  '/assets/felt-notes/felt-note-1.png',
  '/assets/felt-notes/felt-note-2.png',
  '/assets/felt-notes/felt-note-3.png',
  '/assets/felt-notes/felt-note-4.png',
  '/assets/felt-notes/felt-note-5.png',
  '/assets/felt-notes/felt-note-6.png',
  '/assets/felt-notes/felt-note-7.png',
]

function shuffleIndices(arr) {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function getExploreFeltNotes(roundKey) {
  if (!roundKey) return null
  try {
    const raw = window.localStorage.getItem(FELT_NOTES_STATE_KEY)
    const state = raw ? JSON.parse(raw) : {}
    if (state.roundKey === roundKey && Array.isArray(state.pair) && state.pair.length === 2) {
      return state.pair
    }
    let bag = Array.isArray(state.bag) ? state.bag.filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < FELT_NOTES.length) : []
    const lastPair = Array.isArray(state.lastPair) ? state.lastPair : []
    if (bag.length < 2) {
      const remaining = [...bag]
      const freshPool = shuffleIndices(
        FELT_NOTES.map((_, i) => i).filter((i) => !remaining.includes(i)),
      )
      bag = [...remaining, ...freshPool]
    }
    // Pick topIdx, avoiding last round's pair if possible
    let topPickPos = bag.findIndex((idx) => !lastPair.includes(idx))
    if (topPickPos < 0) topPickPos = 0
    const [topIdx] = bag.splice(topPickPos, 1)

    if (bag.length === 0) {
      bag = shuffleIndices(FELT_NOTES.map((_, i) => i).filter((i) => i !== topIdx))
    }
    // Pick bottomIdx, guaranteed !== topIdx and avoiding lastPair if possible
    let bottomPickPos = bag.findIndex((idx) => idx !== topIdx && !lastPair.includes(idx))
    if (bottomPickPos < 0) {
      bottomPickPos = bag.findIndex((idx) => idx !== topIdx)
    }
    if (bottomPickPos < 0) {
      bag = shuffleIndices(FELT_NOTES.map((_, i) => i).filter((i) => i !== topIdx))
      bottomPickPos = 0
    }
    const [bottomIdx] = bag.splice(bottomPickPos, 1)

    const pair = [topIdx, bottomIdx]
    window.localStorage.setItem(
      FELT_NOTES_STATE_KEY,
      JSON.stringify({ roundKey, pair, lastPair: pair, bag }),
    )
    return pair
  } catch {
    const a = Math.floor(Math.random() * FELT_NOTES.length)
    const b = (a + 1 + Math.floor(Math.random() * (FELT_NOTES.length - 1))) % FELT_NOTES.length
    return [a, b]
  }
}
const DEFAULT_MEMO_LAYOUT = {
  startPill: { label: '雪屋(起点)', text: '雪屋 · 出发', left: 31, top: 39 },
  forestPill: { label: '雪松林', text: '雪松林', left: 74, top: 53 },
  treePill: { label: '问答树屋', text: '问答树屋', left: 31, top: 70 },
  endPill: { label: '雪屋(终点)', text: '雪屋 · 带回经验', left: 75, top: 86.5 },
  topNote: { label: '便签位置', left: 58, top: 23, width: 25 },
}

function readMemoLayout() {
  try {
    const raw = JSON.parse(localStorage.getItem(MEMO_LAYOUT_KEY) || 'null')
    if (!raw || typeof raw !== 'object') return DEFAULT_MEMO_LAYOUT
    const next = {}
    for (const [k, def] of Object.entries(DEFAULT_MEMO_LAYOUT)) {
      next[k] = { ...def, ...(raw[k] && typeof raw[k] === 'object' ? raw[k] : {}) }
    }
    return next
  } catch {
    return DEFAULT_MEMO_LAYOUT
  }
}

/* ---- S01-H / S01-A / S01-N: 看山的便签 ---- */
export function MemoView({
  foxStatus,
  exploreNote,
  exploreError,
  unreadCount,
  returnViewed = false,
  lastExploreMeta,
  onBack,
  onOpenKanshanBag,
  onStartExplore,
  onRetryExplore,
  onOpenZhihuImport,
  onTriggerCareDemo,
  hasActivePractice,
}) {
  const [topicInput, setTopicInput] = useState('')
  const [exploreSheetOpen, setExploreSheetOpen] = useState(false)
  const [layoutMode, setLayoutMode] = useState(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('layout') === '1'
  )
  const [memoLayout, setMemoLayout] = useState(readMemoLayout)
  const [selectedKey, setSelectedKey] = useState('startPill')
  const [copiedLayout, setCopiedLayout] = useState(false)
  const [previewNoteSrc, setPreviewNoteSrc] = useState(null)
  const mapRef = useRef(null)

  useEffect(() => {
    try {
      localStorage.setItem(MEMO_LAYOUT_KEY, JSON.stringify(memoLayout))
    } catch {}
  }, [memoLayout])

  function startDragMemoItem(key, mode = 'move') {
    return (e) => {
      if (!layoutMode) return
      e.preventDefault()
      e.stopPropagation()
      setSelectedKey(key)
      const mapEl = mapRef.current
      if (!mapEl) return
      const rect = mapEl.getBoundingClientRect()
      const startX = e.clientX
      const startY = e.clientY
      const orig = memoLayout[key]

      function onMove(ev) {
        const dxPct = ((ev.clientX - startX) / rect.width) * 100
        const dyPct = ((ev.clientY - startY) / rect.height) * 100
        setMemoLayout((prev) => ({
          ...prev,
          [key]:
            mode === 'resize' && typeof orig.width === 'number'
              ? {
                  ...prev[key],
                  width: Math.round(Math.max(12, Math.min(50, orig.width + dxPct)) * 10) / 10,
                }
              : {
                  ...prev[key],
                  left: Math.round(Math.max(4, Math.min(96, orig.left + dxPct)) * 10) / 10,
                  top: Math.round(Math.max(4, Math.min(96, orig.top + dyPct)) * 10) / 10,
                },
        }))
      }

      function onUp() {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    }
  }

  function nudgeMemoScale(delta) {
    setMemoLayout((prev) => {
      const cur = prev[selectedKey]
      if (!cur || typeof cur.width !== 'number') return prev
      return {
        ...prev,
        [selectedKey]: {
          ...cur,
          width: Math.round(Math.max(12, Math.min(50, cur.width + delta)) * 10) / 10,
        },
      }
    })
  }

  function copyMemoLayout() {
    const out = Object.fromEntries(
      Object.entries(memoLayout).map(([k, v]) => [
        k,
        typeof v.width === 'number'
          ? { left: `${v.left}%`, top: `${v.top}%`, width: `${v.width}%` }
          : { text: v.text, left: `${v.left}%`, top: `${v.top}%` },
      ])
    )
    navigator.clipboard?.writeText(JSON.stringify(out, null, 2)).catch(() => {})
    setCopiedLayout(true)
    setTimeout(() => setCopiedLayout(false), 1800)
  }

  function resetMemoLayout() {
    setMemoLayout(DEFAULT_MEMO_LAYOUT)
    try { localStorage.removeItem(MEMO_LAYOUT_KEY) } catch {}
  }

  function exitMemoLayoutMode() {
    setLayoutMode(false)
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.delete('layout')
      url.searchParams.delete('view')
      window.history.replaceState({}, '', url.toString())
    }
  }

  const isAway = foxStatus === 'exploring'
  const isNew = !isAway && foxStatus !== 'error' && unreadCount > 0
  const roundKey = lastExploreMeta?.startedAt ? String(lastExploreMeta.startedAt) : null

  const [nowTs, setNowTs] = useState(() => Date.now())
  useEffect(() => {
    if (!isAway) return undefined
    setNowTs(Date.now())
    const timer = window.setInterval(() => {
      setNowTs(Date.now())
    }, 500)
    return () => window.clearInterval(timer)
  }, [isAway, roundKey])

  const feltNotePair = useMemo(() => {
    if (!roundKey || (!isAway && !(isNew && !returnViewed))) return null
    return getExploreFeltNotes(roundKey)
  }, [roundKey, isAway, isNew, returnViewed])

  const elapsedMs = roundKey && lastExploreMeta?.startedAt ? Math.max(0, nowTs - Number(lastExploreMeta.startedAt)) : 0
  const reachedStage2 = Boolean(exploreNote?.location && exploreNote.location !== '雪屋·出发')
  const showSecondNote = Boolean(
    feltNotePair && ((isAway && elapsedMs >= 36500) || (isNew && !returnViewed)),
  )
  const showFirstNote = Boolean(
    feltNotePair && !showSecondNote && isAway && (elapsedMs >= 12000 || reachedStage2),
  )
  const activeNoteSrc = showSecondNote
    ? FELT_NOTES[feltNotePair[1]]
    : showFirstNote
    ? FELT_NOTES[feltNotePair[0]]
    : layoutMode
    ? FELT_NOTES[0]
    : null
  const artboard = isAway ? 'S01-A' : isNew ? 'S01-N' : 'S01-H'

  const headline = isAway
    ? '看山外出采风'
    : isNew
    ? '看山回来了'
    : foxStatus === 'error'
    ? '采风遇到问题'
    : '看山在家'

  const message = isAway
    ? exploreNote?.currentTask || '我去找找大家是怎么安排阅读和休息的。'
    : isNew
    ? `我带回了 ${unreadCount} 条关于${lastExploreMeta?.topic || '近期话题'}的新经验。`
    : foxStatus === 'error'
    ? exploreError || '刚才外出检索没有成功，可以稍后重试。'
    : '我在家呢。上次带回的经验还在看山的背包里。'

  const awayPinPos =
    exploreNote?.location === '雪屋·出发'
      ? { left: '17.5%', top: '33.5%' }
      : exploreNote?.location === '问答树屋·听不同看法'
      ? { left: '19%', top: '63.5%' }
      : { left: '69%', top: '46%' }

  const pinPos = isAway
    ? awayPinPos
    : isNew && !returnViewed
    ? { left: '66.5%', top: '75.5%' }
    : { left: '17.5%', top: '33.5%' }

  return (
    <div className="hig-screen" data-artboard={artboard}>
      <TopNav title="看山的便签" leftKind="home" onLeft={onBack} />

      <div className="hig-scroll" style={{ padding: '8px 24px 24px', gap: 12 }}>
        <h2 className="hig-page-title" style={{ fontSize: 24, lineHeight: '38px' }}>
          {headline}
        </h2>
        <p className="hig-meta" style={{ fontSize: 14, lineHeight: '22px' }}>
          {message}
        </p>

        {isAway ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="hig-kv-block">
              <p className="hig-kv-label">出发时间</p>
              <p className="hig-kv-value" style={{ fontSize: 14, fontWeight: 500 }}>
                {formatTimeHM(lastExploreMeta?.startedAt)}
              </p>
            </div>
            <div className="hig-kv-block">
              <p className="hig-kv-label">当前进度</p>
              <p className="hig-kv-value" style={{ fontSize: 14, fontWeight: 500 }}>
                {exploreNote?.currentTask || '正在整理找到的经验'}
              </p>
            </div>
            <div className="hig-kv-block">
              <p className="hig-kv-label">预计外出时长</p>
              <p className="hig-kv-value" style={{ fontSize: 14, fontWeight: 500 }}>
                约 50 秒{exploreNote?.location ? ` · 当前在「${exploreNote.location}」` : ''}
              </p>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="hig-kv-block">
              <p className="hig-kv-label">{isNew ? '回来时间' : '上次回来'}</p>
              <p className="hig-kv-value" style={{ fontSize: 14, fontWeight: 500 }}>
                {lastExploreMeta?.returnedAt ? formatTimeHM(lastExploreMeta.returnedAt) : '尚未外出'}
              </p>
            </div>
            <div className="hig-kv-block">
              <p className="hig-kv-label">{isNew ? '本次收获' : '上次收获'}</p>
              <p className="hig-kv-value" style={{ fontSize: 14, fontWeight: 500 }}>
                {lastExploreMeta
                  ? `${lastExploreMeta.topic} · ${lastExploreMeta.count} 条经验`
                  : '暂无采风记录'}
              </p>
            </div>
          </div>
        )}

        {isNew ? (
          <Button variant="primary" onClick={onOpenKanshanBag}>
            查看 {unreadCount} 条新经验
          </Button>
        ) : foxStatus === 'error' ? (
          <Button variant="primary" onClick={onRetryExplore}>
            重试采风
          </Button>
        ) : !isAway ? (
          <Button
            variant="secondary"
            style={{ color: 'var(--sh-brand)' }}
            onClick={lastExploreMeta ? onOpenKanshanBag : () => setExploreSheetOpen(true)}
          >
            {lastExploreMeta ? '查看上次收获' : '请看山去知乎采风'}
          </Button>
        ) : null}

        {layoutMode ? (
          <div className="hig-layout-bar" style={{ position: 'relative', top: 0, left: 0, right: 0, zIndex: 30 }} onPointerDown={(e) => e.stopPropagation()}>
            <div className="hig-layout-bar-info">
              <strong>{memoLayout[selectedKey]?.label}</strong>
              <span>
                L:{memoLayout[selectedKey]?.left}% T:{memoLayout[selectedKey]?.top}%
                {typeof memoLayout[selectedKey]?.width === 'number'
                  ? ` W:${memoLayout[selectedKey].width}%`
                  : ''}
              </span>
            </div>
            <div className="hig-layout-bar-actions">
              {typeof memoLayout[selectedKey]?.width === 'number' ? (
                <>
                  <button type="button" onClick={() => nudgeMemoScale(-2)}>缩小</button>
                  <button type="button" onClick={() => nudgeMemoScale(2)}>放大</button>
                </>
              ) : null}
              <button type="button" onClick={copyMemoLayout}>{copiedLayout ? '已复制' : '复制坐标'}</button>
              <button type="button" onClick={resetMemoLayout}>重置</button>
              <button type="button" className="hig-layout-bar-done" onClick={exitMemoLayoutMode}>完成</button>
            </div>
          </div>
        ) : null}

        <div ref={mapRef} className="hig-memo-map" aria-label="看山毛毡探索地图">
          <img
            className="hig-memo-map-bg"
            src="/assets/iteration/felt-map.png"
            alt="雪屋到知乎问答树屋的探索地图"
            draggable="false"
          />
          {activeNoteSrc ? (
            <div
              key={activeNoteSrc}
              role={layoutMode ? undefined : 'button'}
              tabIndex={layoutMode ? undefined : 0}
              aria-label={layoutMode ? undefined : '点击放大查看看山便签'}
              className={`hig-memo-map-note-wrap ${layoutMode ? 'hig-layout-item' : ''} ${layoutMode && selectedKey === 'topNote' ? 'hig-layout-item--active' : ''}`}
              style={{
                left: `${memoLayout.topNote.left}%`,
                top: `${memoLayout.topNote.top}%`,
                width: `${memoLayout.topNote.width}%`,
              }}
              onPointerDown={startDragMemoItem('topNote')}
              onClick={() => {
                if (!layoutMode && activeNoteSrc) setPreviewNoteSrc(activeNoteSrc)
              }}
              onKeyDown={(e) => {
                if (!layoutMode && activeNoteSrc && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault()
                  setPreviewNoteSrc(activeNoteSrc)
                }
              }}
            >
              <img
                className="hig-memo-map-note"
                src={activeNoteSrc}
                alt="看山探索便签"
                draggable="false"
              />
              {layoutMode && selectedKey === 'topNote' ? (
                <span className="hig-layout-handle" onPointerDown={startDragMemoItem('topNote', 'resize')} />
              ) : null}
            </div>
          ) : null}
          <div className="hig-memo-map-pin" style={pinPos} aria-hidden="true">
            <img src="/assets/iteration/felt-map-head.png" alt="" draggable="false" />
          </div>
          {Object.entries(memoLayout)
            .filter(([, item]) => typeof item.text === 'string')
            .map(([key, item]) => (
            <span
              key={key}
              className={`hig-memo-map-pill ${layoutMode ? 'hig-memo-map-pill--editable' : ''} ${layoutMode && selectedKey === key ? 'hig-layout-item--active' : ''}`}
              style={{ left: `${item.left}%`, top: `${item.top}%` }}
              onPointerDown={startDragMemoItem(key)}
            >
              {item.text}
            </span>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
          {!isAway && lastExploreMeta ? (
            <LinkRow label="请看山再去知乎采风" onClick={() => setExploreSheetOpen(true)} />
          ) : null}
          <LinkRow label="从知乎内容带入实践" onClick={onOpenZhihuImport} />
          {hasActivePractice ? (
            <LinkRow label="预览看山主动关心气泡" onClick={onTriggerCareDemo} />
          ) : null}
        </div>
      </div>

      <HomeIndicator />

      {exploreSheetOpen ? (
        <BottomSheet title="请看山去知乎采风" showClose={false} onClose={() => setExploreSheetOpen(false)}>
          <p className="hig-sheet-desc">
            告诉看山你想找什么方向的真实经验，确认后将调用服务端 /api/goal 与 /api/explore 异步检索。
          </p>
          <input
            className="hig-input"
            placeholder="例如：阅读论文如何休息不被打断"
            value={topicInput}
            onChange={(e) => setTopicInput(e.target.value)}
          />
          <div className="hig-footer-row" style={{ marginTop: 4 }}>
            <Button variant="secondary" onClick={() => setExploreSheetOpen(false)}>取消</Button>
            <Button
              variant="primary"
              onClick={() => {
                const q = topicInput.trim() || '阅读和休息如何不被打断'
                setExploreSheetOpen(false)
                setTopicInput('')
                onStartExplore(q)
              }}
            >
              出发采风
            </Button>
          </div>
        </BottomSheet>
      ) : null}

      {previewNoteSrc ? (
        <div
          className="hig-note-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="放大查看看山便签"
          onClick={() => setPreviewNoteSrc(null)}
        >
          <div className="hig-note-lightbox-card" onClick={(e) => e.stopPropagation()}>
            <img src={previewNoteSrc} alt="看山探索便签放大图" draggable="false" />
            <button
              type="button"
              className="hig-note-lightbox-close"
              aria-label="关闭便签放大图"
              onClick={() => setPreviewNoteSrc(null)}
            >
              ✕
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

/* ---- B00: 双背包 · 两张卡片选择 ---- */
export function DualBackpackView({
  practiceCount,
  questionCount,
  unreadCount,
  away,
  onBackHome,
  onOpenMine,
  onOpenKanshan,
}) {
  return (
    <div className="hig-screen" data-artboard="B00">
      <TopNav title="双背包" leftKind="home" onLeft={onBackHome} />

      <div className="hig-scroll" style={{ padding: '20px 24px 24px', gap: 24 }}>
        <button type="button" className="hig-bag-card hig-bag-card--mine" onClick={onOpenMine}>
          <img
            className="hig-bag-card-art"
            src={backpack}
            alt=""
            draggable="false"
          />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <h2 style={{ margin: 0, fontSize: 20, lineHeight: '28px', fontWeight: 500, color: 'var(--sh-ink)' }}>
              我的背包
            </h2>
            {questionCount + practiceCount > 0 ? (
              <span className="hig-meta">{questionCount} 问题 · {practiceCount} 实践</span>
            ) : null}
          </div>
          <p className="hig-meta" style={{ fontSize: 14 }}>我的问题与我的实践</p>
        </button>

        <button type="button" className="hig-bag-card hig-bag-card--kanshan" onClick={onOpenKanshan}>
          {away ? (
            <StatusTag label="看山采风中" tone="brand" />
          ) : unreadCount > 0 ? (
            <StatusTag label={`${unreadCount} 条新经验`} tone="brand" />
          ) : null}
          <img
            className="hig-bag-card-art"
            src={kanshanBackpack}
            alt=""
            draggable="false"
          />
          <h2 style={{ margin: 0, fontSize: 20, lineHeight: '28px', fontWeight: 500, color: 'var(--sh-ink)' }}>
            看山的背包
          </h2>
          <p className="hig-meta" style={{ fontSize: 14 }}>从知乎带回的真实经验</p>
        </button>
      </div>

      <HomeIndicator />
    </div>
  )
}

/* ---- B01 / B01-Empty / B01-F / B01-Q: 我的问题 ---- */
export function QuestionsListView({
  questions,
  chatMessages = [],
  onBack,
  onSwitchPractices,
  onOpenQuestion,
  onConfirmPending,
  onGoChat,
}) {
  const [filterOpen, setFilterOpen] = useState(false)
  const [confirmTarget, setConfirmTarget] = useState(null)
  const [confirmName, setConfirmName] = useState('')

  // 已应用筛选状态：默认展示「已记录、待整理」（不含已归档）
  const [appliedTypes, setAppliedTypes] = useState(['question'])
  const [appliedStatuses, setAppliedStatuses] = useState(['recorded', 'pending'])

  const [draftTypes, setDraftTypes] = useState(appliedTypes)
  const [draftStatuses, setDraftStatuses] = useState(appliedStatuses)

  function openFilter() {
    setDraftTypes(appliedTypes)
    setDraftStatuses(appliedStatuses)
    setFilterOpen(true)
  }

  function toggleValue(list, val) {
    return list.includes(val) ? list.filter((x) => x !== val) : [...list, val]
  }

  const filteredQuestions = appliedTypes.includes('question')
    ? questions.filter((q) => appliedStatuses.includes(q.status || 'recorded'))
    : []

  const showOrdinaryChat = appliedTypes.includes('chat')
  const userChatSnippets = showOrdinaryChat
    ? chatMessages.filter((m) => m.role === 'user').slice(-5).reverse()
    : []

  const hasAny = filteredQuestions.length > 0 || userChatSnippets.length > 0
  const filterSummary = [
    appliedStatuses.includes('recorded') && '已记录',
    appliedStatuses.includes('pending') && '待整理',
    appliedStatuses.includes('archived') && '已归档',
    showOrdinaryChat && '日常聊天',
  ]
    .filter(Boolean)
    .join('、') || '全部'

  return (
    <div
      className="hig-screen"
      data-artboard={
        confirmTarget ? 'B01-Q' : filterOpen ? 'B01-F' : hasAny ? 'B01' : 'B01-Empty'
      }
    >
      <TopNav title="我的背包" leftKind="back" onLeft={onBack} />

      <div className="hig-tab-bar" role="tablist" aria-label="我的背包标签">
        <button type="button" role="tab" aria-selected="true" className="hig-tab-btn hig-tab-btn--active">
          我的问题
        </button>
        <button type="button" role="tab" aria-selected="false" className="hig-tab-btn" onClick={onSwitchPractices}>
          我的实践
        </button>
      </div>

      {!hasAny && questions.length === 0 ? (
        <EmptyStateBlock
          icon={<IconCompass />}
          title="还没有留下要整理的问题"
          description="和看山聊到卡住的地方时，你可以随时把它顺手收进我的问题里。"
          actions={<Button variant="primary" onClick={onGoChat}>去和看山聊聊</Button>}
        />
      ) : (
        <div className="hig-scroll">
          <div className="hig-page-title-row" style={{ alignItems: 'center' }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <p className="hig-meta" style={{ fontSize: 13 }}>{filterSummary}</p>
            </div>
            <button type="button" className="hig-filter-btn" onClick={openFilter}>
              筛选
            </button>
          </div>

          {!hasAny ? (
            <div className="hig-card" style={{ alignItems: 'center', textAlign: 'center', padding: 24 }}>
              <p className="hig-body">当前筛选条件下没有内容。</p>
              <Button
                variant="secondary"
                compact
                onClick={() => {
                  setAppliedTypes(['question'])
                  setAppliedStatuses(['recorded', 'pending'])
                }}
              >
                重置筛选
              </Button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {filteredQuestions.map((q) => {
                const meta = QUESTION_STATUS_META[q.status] || QUESTION_STATUS_META.recorded
                return (
                  <ContentListItem
                    key={q.id}
                    title={q.text}
                    summary={q.summary !== q.text ? q.summary : ''}
                    meta={formatShortDate(q.createdAt)}
                    statusLabel={meta.label}
                    statusTone={meta.tone}
                    onClick={() => {
                      if (q.status === 'pending') {
                        setConfirmTarget(q)
                        setConfirmName(q.text)
                      } else {
                        onOpenQuestion(q.id)
                      }
                    }}
                  />
                )
              })}

              {userChatSnippets.map((msg) => (
                <ContentListItem
                  key={msg.messageId}
                  title={msg.content.split('\n\n').at(-1)}
                  summary="来自自然聊天记录"
                  meta={formatShortDate(msg.createdAt)}
                  statusLabel="日常聊天"
                  statusTone="neutral"
                  onClick={onGoChat}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <HomeIndicator />

      {/* B01-F 我的问题筛选底部浮层 */}
      {filterOpen ? (
        <BottomSheet title="筛选内容" onClose={() => setFilterOpen(false)}>
          <div className="hig-kv-block" style={{ gap: 8 }}>
            <p className="hig-kv-label">内容类型</p>
            <div className="hig-filter-chips">
              {[
                ['question', '问题记录'],
                ['chat', '日常聊天'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`hig-filter-chip ${draftTypes.includes(key) ? 'hig-filter-chip--on' : ''}`}
                  onClick={() => setDraftTypes((prev) => toggleValue(prev, key))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="hig-kv-block" style={{ gap: 8 }}>
            <p className="hig-kv-label">问题状态（仅作用于问题记录）</p>
            <div className="hig-filter-chips">
              {[
                ['recorded', '已记录'],
                ['pending', '待整理'],
                ['archived', '已归档'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`hig-filter-chip ${draftStatuses.includes(key) ? 'hig-filter-chip--on' : ''}`}
                  onClick={() => setDraftStatuses((prev) => toggleValue(prev, key))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="hig-footer-row" style={{ marginTop: 6 }}>
            <Button
              variant="secondary"
              onClick={() => {
                setAppliedTypes(['question'])
                setAppliedStatuses(['recorded', 'pending'])
                setFilterOpen(false)
              }}
            >
              重置
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setAppliedTypes(draftTypes.length ? draftTypes : ['question'])
                setAppliedStatuses(draftStatuses.length ? draftStatuses : ['recorded', 'pending'])
                setFilterOpen(false)
              }}
            >
              确认筛选
            </Button>
          </div>
        </BottomSheet>
      ) : null}

      {/* B01-Q 确认待整理问题浮层 */}
      {confirmTarget ? (
        <BottomSheet title="记录这个问题？" allowScrimClose={false} showClose={false} onClose={() => setConfirmTarget(null)}>
          <div className="hig-kv-block" style={{ gap: 6 }}>
            <label className="hig-meta" htmlFor="b01q-name">问题名称</label>
            <input
              id="b01q-name"
              className="hig-input"
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
            />
          </div>
          <div className="hig-footer-row" style={{ marginTop: 4 }}>
            <Button variant="secondary" onClick={() => setConfirmTarget(null)}>取消</Button>
            <Button
              variant="primary"
              disabled={!confirmName.trim()}
              onClick={() => {
                onConfirmPending(confirmTarget.id, confirmName.trim())
                setConfirmTarget(null)
              }}
            >
              记录问题
            </Button>
          </div>
        </BottomSheet>
      ) : null}
    </div>
  )
}

/* ---- B01-D + B01-M: 问题详情与管理（含归档问题） ---- */
export function QuestionDetailView({
  question,
  linkedPractice,
  onBack,
  onOpenPractice,
  onContinueChat,
  onRenameQuestion,
  onArchiveQuestion,
}) {
  const [manageOpen, setManageOpen] = useState(false)
  const [nameInput, setNameInput] = useState(question.text)
  const meta = QUESTION_STATUS_META[question.status] || QUESTION_STATUS_META.recorded

  function openManage() {
    setNameInput(question.text)
    setManageOpen(true)
  }

  return (
    <div className="hig-screen" data-artboard={manageOpen ? 'B01-M' : 'B01-D'}>
      <TopNav
        title="问题详情"
        leftKind="back"
        onLeft={onBack}
        rightMore
        onRight={openManage}
      />

      <div className="hig-scroll">
        <div className="hig-page-title-row">
          <h2 className="hig-page-title">{question.text}</h2>
          <StatusTag label={meta.label} tone={meta.tone} />
        </div>
        <p className="hig-meta">{formatShortDate(question.createdAt)}</p>

        {(question.conversationId ? question.summary : question.originMessage) ? (
          <section className="hig-card">
            <p className="hig-kv-label">{question.conversationId ? '对话摘要' : '原对话'}</p>
            <p className="hig-body">{question.conversationId ? question.summary : question.originMessage}</p>
          </section>
        ) : null}

        {linkedPractice ? (
          <section className="hig-card hig-card--outlined">
            <p className="hig-kv-label">关联实践</p>
            <ContentListItem
              title={linkedPractice.title}
              summary={linkedPractice.action.split('\n')[0]}
              meta={formatShortDate(linkedPractice.updatedAt)}
              statusLabel={linkedPractice.status === 'active' ? '进行中' : linkedPractice.status === 'ended' ? '已结束' : '已保存'}
              statusTone={linkedPractice.status === 'active' ? 'brand' : 'neutral'}
              onClick={() => onOpenPractice(linkedPractice)}
            />
          </section>
        ) : null}
      </div>

      <footer className="hig-footer">
        <Button variant="primary" onClick={() => onContinueChat(question)}>
          继续和看山聊
        </Button>
      </footer>
      <HomeIndicator />

      {/* B01-M 问题管理局部浮层（点空白遮罩可放弃未保存修改并关闭） */}
      {manageOpen ? (
        <BottomSheet title="管理问题" onClose={() => setManageOpen(false)}>
          <div className="hig-kv-block" style={{ gap: 6 }}>
            <label className="hig-meta" htmlFor="b01m-name">问题名称</label>
            <input
              id="b01m-name"
              className="hig-input"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
            />
          </div>
          <Button
            variant="primary"
            disabled={!nameInput.trim()}
            onClick={() => {
              onRenameQuestion(question.id, nameInput.trim())
              setManageOpen(false)
            }}
          >
            保存名称
          </Button>
          {question.status !== 'archived' ? (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setManageOpen(false)
                  onArchiveQuestion(question.id)
                }}
              >
                归档问题
              </Button>
              <p className="hig-meta">
                归档后，关联对话和实践会保留；可在「筛选 → 已归档」中找回（本地保存，暂缺服务端归档接口）。
              </p>
            </>
          ) : (
            <p className="hig-meta">该问题当前处于已归档状态（本地保存）。</p>
          )}
        </BottomSheet>
      ) : null}
    </div>
  )
}

/* ---- 02 · 看山的背包｜问题目录 ---- */
export function KanshanBackpackView({
  experiences,
  seenIds,
  foxStatus,
  exploreNote,
  exploreError,
  onBack,
  onOpenTopic,
  onStartExplore,
  onRetryExplore,
}) {
  const [search, setSearch] = useState('')
  const [activeCat, setActiveCat] = useState('全部')
  const [topic, setTopic] = useState('')
  const [sheetOpen, setSheetOpen] = useState(false)

  const groups = buildKanshanTopicGroups(experiences, seenIds)
  const categories = ['全部', ...new Set(groups.map((g) => g.category))]
  const q = search.trim().toLowerCase()
  const filteredGroups = groups.filter((g) => {
    if (activeCat !== '全部' && g.category !== activeCat) return false
    if (!q) return true
    if (g.topic.toLowerCase().includes(q) || g.category.toLowerCase().includes(q)) return true
    return g.items.some(
      (c) =>
        (c.title || '').toLowerCase().includes(q) ||
        (c.summary || '').toLowerCase().includes(q)
    )
  })

  return (
    <div className="hig-screen" data-artboard="B02">
      <TopNav title="看山的背包" leftKind="back" onLeft={onBack} />

      <div className="hig-scroll" style={{ padding: '8px 24px 24px', gap: 20 }}>
        {foxStatus === 'exploring' ? (
          <div className="hig-banner">
            看山正在采风：{exploreNote?.location || '知乎检索中'} · {exploreNote?.currentTask || '整理经验卡…'}
          </div>
        ) : foxStatus === 'error' ? (
          <div className="hig-chat-error" role="alert">
            <span>采风失败：{exploreError || '请稍后重试'}</span>
            <Button variant="secondary" compact onClick={onRetryExplore}>重试</Button>
          </div>
        ) : null}

        {groups.length === 0 ? (
          <EmptyStateBlock
            icon={<IconCompass />}
            title="看山的背包还是空的"
            description="开始一次实践或告诉看山你想了解的问题，它会去知乎为你带回真实经验并按问题收好。"
            actions={
              <Button variant="primary" disabled={foxStatus === 'exploring'} onClick={() => setSheetOpen(true)}>
                {foxStatus === 'exploring' ? '看山采风中…' : '请看山去知乎采风'}
              </Button>
            }
          />
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label className="hig-search-box">
                <IconSearch />
                <input
                  className="hig-search-input"
                  placeholder="搜索问题或经验关键词"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>

              <div className="hig-cat-row" role="tablist" aria-label="问题分类筛选">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={activeCat === cat}
                    className={`hig-cat-chip ${activeCat === cat ? 'hig-cat-chip--active' : ''}`}
                    onClick={() => setActiveCat(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div className="hig-section-header" style={{ paddingBottom: 4 }}>
                <h3 className="hig-section-title">聊过的问题</h3>
                <span className="hig-meta">{filteredGroups.length} 个问题</span>
              </div>

              {filteredGroups.length === 0 ? (
                <p className="hig-meta" style={{ padding: '20px 0', textAlign: 'center' }}>
                  没有匹配「{search}」的问题或经验
                </p>
              ) : (
                <div className="hig-dir-list">
                  {filteredGroups.map((g) => (
                    <button
                      key={g.topic}
                      type="button"
                      className="hig-dir-row"
                      onClick={() => onOpenTopic(g.topic)}
                    >
                      <div className="hig-dir-body">
                        <p className="hig-dir-title">{g.topic}</p>
                        <div className="hig-dir-meta-row">
                          <span className="hig-meta">
                            {g.category} · {g.items.length} 条经验
                          </span>
                          {g.unreadCount > 0 ? (
                            <StatusTag label={`${g.unreadCount} 条新`} tone="brand" />
                          ) : null}
                        </div>
                      </div>
                      <span className="hig-chevron" aria-hidden="true">›</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {groups.length > 0 ? (
        <footer className="hig-footer">
          <Button variant="primary" disabled={foxStatus === 'exploring'} onClick={() => setSheetOpen(true)}>
            {foxStatus === 'exploring' ? '看山正在采风…' : '发起新一轮知乎采风'}
          </Button>
        </footer>
      ) : null}
      <HomeIndicator />

      {sheetOpen ? (
        <BottomSheet title="商量本次采风话题" showClose={false} onClose={() => setSheetOpen(false)}>
          <p className="hig-sheet-desc">
            输入你想了解的问题，看山会通过知乎搜索带回 0–3 条真实经验并按问题归类。
          </p>
          <input
            className="hig-input"
            placeholder="例如：投不同岗位时，作品集该怎么调整？"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
          <div className="hig-footer-row" style={{ marginTop: 4 }}>
            <Button variant="secondary" onClick={() => setSheetOpen(false)}>取消</Button>
            <Button
              variant="primary"
              onClick={() => {
                const qText = topic.trim() || '阅读论文如何休息不被打断'
                setSheetOpen(false)
                setTopic('')
                onStartExplore(qText)
              }}
            >
              确认出发采风
            </Button>
          </div>
        </BottomSheet>
      ) : null}
    </div>
  )
}

/* ---- 03 / 03A / 05 · 问题详情｜相关经验 + 发起新一轮采风确认 + 移出可撤销 ---- */
export function KanshanTopicDetailView({
  topic,
  experiences,
  seenIds,
  foxStatus,
  undoRemoved,
  onUndoRemove,
  onBack,
  onOpenExperience,
  onConfirmExploreTopic,
}) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const category = inferTopicCategory(topic)
  const items = experiences.filter((c) => (c.topic || '近期采风话题').trim() === topic)
  const ordered = [
    ...items.filter((c) => !seenIds.includes(c.id)),
    ...items.filter((c) => seenIds.includes(c.id)),
  ]

  return (
    <div
      className="hig-screen"
      data-artboard={confirmOpen ? 'B02-Q-Confirm' : undoRemoved ? 'B02-Q-Undo' : 'B02-Q'}
    >
      <TopNav title="问题详情" leftKind="back" onLeft={onBack} />

      <div className="hig-scroll" style={{ padding: '8px 24px 24px', gap: 28 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <p className="hig-meta" style={{ fontSize: 14, lineHeight: '22px' }}>{category}</p>
          <h2 className="hig-page-title" style={{ fontSize: 26, lineHeight: '36px', fontWeight: 500 }}>
            {topic}
          </h2>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="hig-section-header" style={{ paddingBottom: 4 }}>
            <h3 className="hig-section-title">相关经验</h3>
            <span className="hig-meta">{ordered.length} 条经验</span>
          </div>

          {ordered.length === 0 ? (
            <p className="hig-meta" style={{ padding: '18px 0' }}>
              该问题下暂无经验，点击下方按钮可请看山发起新一轮知乎采风。
            </p>
          ) : (
            <div className="hig-dir-list">
              {ordered.map((card) => {
                const isNew = !seenIds.includes(card.id)
                const modeLabel = card.demo
                  ? '演示样例'
                  : card.cardMode === 'search_excerpt'
                  ? '知乎搜索摘要'
                  : '知乎原文'
                return (
                  <button
                    key={card.id}
                    type="button"
                    className="hig-dir-row"
                    onClick={() => onOpenExperience(card)}
                  >
                    <div className="hig-dir-body">
                      <div className="hig-dir-meta-row" style={{ justifyContent: 'space-between' }}>
                        <p className="hig-dir-title hig-dir-title--lg" style={{ flex: '1 1 auto' }}>
                          {card.title}
                        </p>
                        {isNew ? <StatusTag label="新" tone="brand" /> : null}
                      </div>
                      {card.summary ? (
                        <p className="hig-meta" style={{ fontSize: 14, lineHeight: '22px' }}>
                          {card.summary}
                        </p>
                      ) : null}
                      <span className="hig-meta">{modeLabel}</span>
                    </div>
                    <span className="hig-chevron" aria-hidden="true">›</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {undoRemoved ? (
        <UndoSnackbar
          message="已移出经验列表"
          actionLabel="撤销"
          onAction={() => onUndoRemove?.(undoRemoved.id)}
        />
      ) : (
        <footer className="hig-footer">
          <Button
            variant="primary"
            disabled={foxStatus === 'exploring'}
            onClick={() => setConfirmOpen(true)}
          >
            {foxStatus === 'exploring' ? '看山采风中…' : '发起新一轮知乎采风'}
          </Button>
        </footer>
      )}
      <HomeIndicator />

      {confirmOpen ? (
        <ConfirmModal
          title="发起新一轮采风？"
          description="看山会围绕当前问题，从知乎寻找更多相关经验。已有经验会保留，新收获会补充到这个问题下。"
          cancelLabel="取消"
          confirmLabel="确认发起"
          confirmVariant="primary"
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => {
            setConfirmOpen(false)
            onConfirmExploreTopic?.(topic)
          }}
        />
      ) : null}
    </div>
  )
}

/* ---- 04 / 04A · 知乎经验详情 + 确认移除弹层 ---- */
export function ExperienceDetailView({
  experience,
  relatedPractice,
  onBack,
  onOpenPractice,
  onChatWithExperience,
  onHideExperience,
  onShowToast,
}) {
  const [removeConfirmOpen, setRemoveConfirmOpen] = useState(false)

  return (
    <div className="hig-screen" data-artboard={removeConfirmOpen ? 'B03-Confirm' : 'B03'}>
      <TopNav title="知乎经验" leftKind="back" onLeft={onBack} />

      <div className="hig-scroll">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <StatusTag label={experience.demo ? '演示样例' : '来自知乎'} tone={experience.demo ? 'warm' : 'brand'} />
          {experience.cardMode === 'search_excerpt' ? (
            <StatusTag label="搜索摘要未精炼" tone="neutral" />
          ) : null}
        </div>

        <h2 className="hig-page-title">{experience.title}</h2>
        {experience.topic ? (
          <p className="hig-meta" style={{ fontSize: 14, lineHeight: '22px' }}>
            对应问题：{experience.topic}
          </p>
        ) : null}

        <section className="hig-card">
          <p className="hig-body">{experience.summary}</p>
          {experience.condition ? (
            <>
              <div className="hig-divider" />
              <div className="hig-kv-block">
                <p className="hig-kv-label">适用条件</p>
                <p className="hig-kv-value" style={{ fontSize: 15 }}>{experience.condition}</p>
              </div>
            </>
          ) : null}
          {experience.reason ? (
            <>
              <div className="hig-divider" />
              <div className="hig-kv-block">
                <p className="hig-kv-label">为什么推荐这条</p>
                <p className="hig-kv-value" style={{ fontSize: 15 }}>{experience.reason}</p>
              </div>
            </>
          ) : null}
        </section>

        {relatedPractice ? (
          <LinkRow
            label={`查看关联实践 · ${relatedPractice.title}`}
            onClick={() => onOpenPractice(relatedPractice)}
          />
        ) : null}

        <LinkRow
          white
          label={experience.url ? '查看知乎原回答 ↗' : '查看知乎原回答（演示卡片无真实外链）'}
          onClick={() => {
            if (experience.url) window.open(experience.url, '_blank', 'noopener,noreferrer')
            else onShowToast('该条为演示经验卡，不包含真实知乎原文链接。')
          }}
        />

        <button
          type="button"
          className="hig-text-link"
          style={{ color: 'var(--sh-muted)' }}
          onClick={() => setRemoveConfirmOpen(true)}
        >
          对这条不感兴趣，移出列表
        </button>
      </div>

      <footer className="hig-footer">
        <Button variant="primary" onClick={() => onChatWithExperience(experience)}>
          和看山聊这条经验
        </Button>
      </footer>
      <HomeIndicator />

      {removeConfirmOpen ? (
        <ConfirmModal
          title="移出这条经验？"
          description={`「${experience.title}」将从这个问题的经验列表移除，知乎原回答不会被删除。`}
          cancelLabel="取消"
          confirmLabel="确认移除"
          confirmVariant="destructive"
          onCancel={() => setRemoveConfirmOpen(false)}
          onConfirm={() => {
            setRemoveConfirmOpen(false)
            onHideExperience(experience)
          }}
        />
      ) : null}
    </div>
  )
}
