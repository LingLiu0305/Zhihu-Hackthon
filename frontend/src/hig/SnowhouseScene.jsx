import { useEffect, useRef, useState } from 'react'
import { ChatComposer, HomeIndicator, TopNav } from './components.jsx'

const ASSET_ROOT = '/assets/main-menu-v1/'
const KANSHAN_IDLE_SRC = `${ASSET_ROOT}03_character/kanshan-idle.png`
const KANSHAN_WALK_GIF = `${ASSET_ROOT}03_character/kanshan-walk.gif`
const KANSHAN_UNPACK_GIF = `${ASSET_ROOT}03_character/kanshan-unpack.gif`
const KANSHAN_UNPACK_END = `${ASSET_ROOT}03_character/kanshan-unpack-end.png`
const MEMO_NOTES = [
  '/assets/memo-notes/note-1.png',
  '/assets/memo-notes/note-2.png',
  '/assets/memo-notes/note-3.png',
  '/assets/memo-notes/note-4.png',
  '/assets/memo-notes/note-5.png',
]
const KANSHAN_GIFS = [
  { src: `${ASSET_ROOT}03_character/kanshan-greet.gif`, durationMs: 4020 },
  { src: `${ASSET_ROOT}03_character/kanshan-bounce.gif`, durationMs: 4020 },
  { src: `${ASSET_ROOT}03_character/kanshan-tired.gif`, durationMs: 4020 },
]

const COMPANION_GREETINGS = [
  '嗨，我在雪屋里呢～今天过得怎么样？',
  '有拿不准的小事，随时在下面跟我说说就行。',
  '不用急着把事情做完美，先走一小步也很好。',
  '偶尔什么都不做、发会儿呆也没关系的。',
]

const SCENE_LAYOUT_KEY = 'kanshan-scene-layout-v1'
const DEFAULT_SCENE_LAYOUT = {
  memo: { label: '便签板', left: 64, top: 34.5, width: 31, height: 16 },
  memoNote: { label: '外出便签', left: 68.8, top: 34.5, width: 21.8, height: 12.5 },
  backpack: { label: '背包图标', left: 5, top: 62.2, width: 26.5, height: 13 },
  journal: { label: '手帐图标', left: 67.5, top: 61.7, width: 31, height: 15 },
  kanshan: { label: '看山', left: 22, top: 55, width: 56, height: 28 },
  memoPill: { label: '便签标签', left: 68.5, top: 48.8 },
  backpackPill: { label: '背包标签', left: 12.5, top: 75.5 },
  journalPill: { label: '手帐标签', left: 75.6, top: 75.5 },
}

function round1(v) {
  return Math.round(v * 10) / 10
}

function readSceneLayout() {
  try {
    const raw = JSON.parse(localStorage.getItem(SCENE_LAYOUT_KEY) || 'null')
    if (!raw || typeof raw !== 'object') return DEFAULT_SCENE_LAYOUT
    const next = {}
    for (const [k, def] of Object.entries(DEFAULT_SCENE_LAYOUT)) {
      next[k] = { ...def, ...(raw[k] && typeof raw[k] === 'object' ? raw[k] : {}) }
    }
    return next
  } catch {
    return DEFAULT_SCENE_LAYOUT
  }
}

export default function SnowhouseScene({
  inputValue,
  onInputChange,
  onOpenChat,
  onSendFromHome,
  onVoiceFromHome,
  onOpenMemo,
  onOpenBackpack,
  onOpenJournal,
  unreadCount = 0,
  away = false,
  departing = false,
  returning = false,
  justReturned = false,
  carePractice = null,
  activePractice = null,
  onOpenCare,
  planeState = null, // null | 'launch' | 'echo'
  onClickPlane,
}) {
  const [foxSpeech, setFoxSpeech] = useState('')
  const [foxHopping, setFoxHopping] = useState(false)
  const [activeGif, setActiveGif] = useState(null)
  const [layoutMode, setLayoutMode] = useState(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('layout') === '1'
  )
  const [sceneLayout, setSceneLayout] = useState(readSceneLayout)
  const [selectedKey, setSelectedKey] = useState('kanshan')
  const [copiedLayout, setCopiedLayout] = useState(false)
  const [unpackNonce, setUnpackNonce] = useState(0)
  const [awayNoteSrc, setAwayNoteSrc] = useState(() =>
    away ? MEMO_NOTES[Math.floor(Math.random() * MEMO_NOTES.length)] : null
  )
  const roomRef = useRef(null)

  useEffect(() => {
    if (justReturned === 'playing') setUnpackNonce((n) => n + 1)
  }, [justReturned])

  useEffect(() => {
    if (away) {
      setAwayNoteSrc((prev) => prev || MEMO_NOTES[Math.floor(Math.random() * MEMO_NOTES.length)])
    } else {
      setAwayNoteSrc(null)
    }
  }, [away])
  const tapCountRef = useRef(0)
  const gifNonceRef = useRef(0)
  const speechTimerRef = useRef(null)
  const hopTimerRef = useRef(null)
  const gifTimerRef = useRef(null)

  useEffect(() => {
    try {
      localStorage.setItem(SCENE_LAYOUT_KEY, JSON.stringify(sceneLayout))
    } catch {}
  }, [sceneLayout])

  function startDragItem(key, mode = 'move') {
    return (e) => {
      if (!layoutMode) return
      e.preventDefault()
      e.stopPropagation()
      setSelectedKey(key)
      const room = roomRef.current
      if (!room) return
      const rect = room.getBoundingClientRect()
      const startX = e.clientX
      const startY = e.clientY
      const orig = sceneLayout[key]

      function onMove(ev) {
        const dxPct = ((ev.clientX - startX) / rect.width) * 100
        const dyPct = ((ev.clientY - startY) / rect.height) * 100
        setSceneLayout((prev) => {
          const cur = prev[key]
          if (mode === 'resize' && typeof orig.width === 'number') {
            const scale = Math.max(0.35, Math.min(2.2, (orig.width + dxPct) / orig.width))
            return {
              ...prev,
              [key]: {
                ...cur,
                width: round1(orig.width * scale),
                height: round1(orig.height * scale),
              },
            }
          }
          return {
            ...prev,
            [key]: {
              ...cur,
              left: round1(Math.max(0, Math.min(92, orig.left + dxPct))),
              top: round1(Math.max(0, Math.min(92, orig.top + dyPct))),
            },
          }
        })
      }

      function onUp() {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    }
  }

  function nudgeScale(delta) {
    setSceneLayout((prev) => {
      const cur = prev[selectedKey]
      if (!cur || typeof cur.width !== 'number') return prev
      const factor = Math.max(0.4, (cur.width + delta) / cur.width)
      return {
        ...prev,
        [selectedKey]: {
          ...cur,
          width: round1(cur.width * factor),
          height: round1(cur.height * factor),
        },
      }
    })
  }

  function resetSceneLayout() {
    setSceneLayout(DEFAULT_SCENE_LAYOUT)
    try { localStorage.removeItem(SCENE_LAYOUT_KEY) } catch {}
  }

  function copySceneLayout() {
    const out = Object.fromEntries(
      Object.entries(sceneLayout).map(([k, v]) => [
        k,
        typeof v.width === 'number'
          ? { left: `${v.left}%`, top: `${v.top}%`, width: `${v.width}%`, height: `${v.height}%` }
          : { left: `${v.left}%`, top: `${v.top}%` },
      ])
    )
    navigator.clipboard?.writeText(JSON.stringify(out, null, 2)).catch(() => {})
    setCopiedLayout(true)
    setTimeout(() => setCopiedLayout(false), 1800)
  }

  function exitLayoutMode() {
    setLayoutMode(false)
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.delete('layout')
      window.history.replaceState({}, '', url.toString())
    }
  }

  useEffect(
    () => () => {
      clearTimeout(speechTimerRef.current)
      clearTimeout(hopTimerRef.current)
      clearTimeout(gifTimerRef.current)
    },
    []
  )

  function handlePetKanshan() {
    const dynamicLines = []
    if (unreadCount > 0) {
      dynamicLines.push(`我刚从知乎采风回来，带回了 ${unreadCount} 条新经验，去双背包看看吧～`)
    }
    if (activePractice?.title) {
      dynamicLines.push(`「${activePractice.title}」最近顺手吗？累了随时可以调轻松一点。`)
    }
    const pool = [...dynamicLines, ...COMPANION_GREETINGS]
    const nextLine = pool[tapCountRef.current % pool.length]
    tapCountRef.current += 1

    const picked = KANSHAN_GIFS[Math.floor(Math.random() * KANSHAN_GIFS.length)]
    const nonce = ++gifNonceRef.current
    setActiveGif({ src: picked.src, nonce })
    clearTimeout(gifTimerRef.current)
    gifTimerRef.current = setTimeout(() => setActiveGif(null), picked.durationMs)

    setFoxSpeech(nextLine)
    setFoxHopping(false)
    requestAnimationFrame(() => setFoxHopping(true))
    clearTimeout(hopTimerRef.current)
    hopTimerRef.current = setTimeout(() => setFoxHopping(false), 400)
    clearTimeout(speechTimerRef.current)
    speechTimerRef.current = setTimeout(() => setFoxSpeech(''), 4600)
  }
  const artboard =
    planeState === 'launch'
      ? 'X01-A'
      : planeState === 'echo'
      ? 'X01-B'
      : returning
      ? 'H01-R'
      : away
      ? 'H02'
      : carePractice
      ? 'H01-C'
      : unreadCount > 0
      ? 'H01-N'
      : 'H01'

  return (
    <div
      className={`hig-screen hig-screen--scene ${planeState === 'publish-fly' ? 'hig-screen--fade-in' : ''}`}
      data-artboard={artboard}
    >
      <div className="hig-topnav-scrim" aria-hidden="true" />
      <TopNav title="看山雪屋" leftKind="none" overlay />

      <div className="hig-scene-layer">
        <img
          className="hig-scene-bg"
          src={`${ASSET_ROOT}00_background/background.png`}
          alt=""
          draggable="false"
        />

        {/* H01-C 主动关心轻量气泡 */}
        {!away && carePractice && !planeState ? (
          <div className="hig-care-bubble" role="status">
            <p className="hig-care-bubble-text">
              「{carePractice.title}」最近还顺利吗？如果累了，我们可以一起调整。
            </p>
            <button type="button" className="hig-care-bubble-cta" onClick={() => onOpenCare?.(carePractice)}>
              聊聊这次实践 ›
            </button>
          </div>
        ) : null}

        {/* X01-A / X01-B 纸飞机非独立路由关键帧 */}
        {planeState === 'launch' || planeState === 'echo' ? (
          <button
            type="button"
            className={`hig-paper-plane hig-paper-plane--${planeState}`}
            onClick={onClickPlane}
            aria-label="查看雪窗社区回音"
          >
            <span aria-hidden="true">✈</span>
            <span>{planeState === 'launch' ? '纸飞机飞出雪窗…' : '雪窗带回了社区回音 ›'}</span>
          </button>
        ) : null}

        <div ref={roomRef} className={`hig-scene-room ${layoutMode ? 'hig-scene-room--editing' : ''}`}>
          {layoutMode ? (
            <div className="hig-layout-bar" onPointerDown={(e) => e.stopPropagation()}>
              <div className="hig-layout-bar-info">
                <strong>{sceneLayout[selectedKey]?.label}</strong>
                <span>
                  L:{sceneLayout[selectedKey]?.left}% T:{sceneLayout[selectedKey]?.top}%
                  {typeof sceneLayout[selectedKey]?.width === 'number'
                    ? ` W:${sceneLayout[selectedKey].width}% H:${sceneLayout[selectedKey].height}%`
                    : ''}
                </span>
              </div>
              <div className="hig-layout-bar-actions">
                {typeof sceneLayout[selectedKey]?.width === 'number' ? (
                  <>
                    <button type="button" onClick={() => nudgeScale(-2)}>缩小</button>
                    <button type="button" onClick={() => nudgeScale(2)}>放大</button>
                  </>
                ) : null}
                <button type="button" onClick={copySceneLayout}>{copiedLayout ? '已复制' : '复制坐标'}</button>
                <button type="button" onClick={resetSceneLayout}>重置</button>
                <button type="button" className="hig-layout-bar-done" onClick={exitLayoutMode}>完成</button>
              </div>
            </div>
          ) : null}
          {planeState === 'publish-fly' ? (
            <div className="hig-paper-plane-swoop" aria-hidden="true">
              <img
                className="hig-paper-plane-swoop-img"
                src="/assets/iteration/paper-plane.png"
                alt=""
                draggable="false"
              />
            </div>
          ) : null}

          {/* 看山的便签 */}
          <button
            type="button"
            className={`hig-scene-hotspot ${layoutMode ? 'hig-layout-item' : ''} ${layoutMode && selectedKey === 'memo' ? 'hig-layout-item--active' : ''}`}
            style={{
              left: `${sceneLayout.memo.left}%`,
              top: `${sceneLayout.memo.top}%`,
              width: `${sceneLayout.memo.width}%`,
              height: `${sceneLayout.memo.height}%`,
            }}
            aria-label="看山的便签"
            onPointerDown={startDragItem('memo')}
            onClick={(e) => (layoutMode ? e.preventDefault() : onOpenMemo())}
          >
            <img src={`${ASSET_ROOT}01_functions/memo.png`} alt="" draggable="false" />
            {layoutMode && selectedKey === 'memo' ? (
              <span className="hig-layout-handle" onPointerDown={startDragItem('memo', 'resize')} />
            ) : null}
          </button>

          {/* 外出便签（默认对齐上方圆钉，可在 ?layout=1 中拖拽/缩放，所有便签素材统一复用此坐标） */}
          {(away && awayNoteSrc) || layoutMode ? (
            <div
              className={`hig-scene-hotspot hig-scene-memo-note-wrap ${layoutMode ? 'hig-layout-item' : 'hig-scene-hotspot--static'} ${layoutMode && selectedKey === 'memoNote' ? 'hig-layout-item--active' : ''}`}
              style={{
                left: `${sceneLayout.memoNote.left}%`,
                top: `${sceneLayout.memoNote.top}%`,
                width: `${sceneLayout.memoNote.width}%`,
                height: `${sceneLayout.memoNote.height}%`,
              }}
              onPointerDown={layoutMode ? startDragItem('memoNote') : undefined}
              aria-hidden={!away}
            >
              <img
                className="hig-scene-memo-note"
                src={awayNoteSrc || MEMO_NOTES[0]}
                alt="看山出门留下的便签"
                draggable="false"
              />
              {layoutMode && selectedKey === 'memoNote' ? (
                <span className="hig-layout-handle" onPointerDown={startDragItem('memoNote', 'resize')} />
              ) : null}
            </div>
          ) : null}

          {/* 双背包 */}
          <button
            type="button"
            className={`hig-scene-hotspot ${layoutMode ? 'hig-layout-item' : ''} ${layoutMode && selectedKey === 'backpack' ? 'hig-layout-item--active' : ''}`}
            style={{
              left: `${sceneLayout.backpack.left}%`,
              top: `${sceneLayout.backpack.top}%`,
              width: `${sceneLayout.backpack.width}%`,
              height: `${sceneLayout.backpack.height}%`,
            }}
            aria-label={unreadCount > 0 ? `背包，${unreadCount}条新经验未读` : '背包'}
            onPointerDown={startDragItem('backpack')}
            onClick={(e) => (layoutMode ? e.preventDefault() : onOpenBackpack())}
          >
            <img src={`${ASSET_ROOT}01_functions/backpack.png`} alt="" draggable="false" />
            {layoutMode && selectedKey === 'backpack' ? (
              <span className="hig-layout-handle" onPointerDown={startDragItem('backpack', 'resize')} />
            ) : null}
          </button>

          {/* 我的手帐 */}
          <button
            type="button"
            className={`hig-scene-hotspot ${layoutMode ? 'hig-layout-item' : ''} ${layoutMode && selectedKey === 'journal' ? 'hig-layout-item--active' : ''}`}
            style={{
              left: `${sceneLayout.journal.left}%`,
              top: `${sceneLayout.journal.top}%`,
              width: `${sceneLayout.journal.width}%`,
              height: `${sceneLayout.journal.height}%`,
            }}
            aria-label="我的手帐"
            onPointerDown={startDragItem('journal')}
            onClick={(e) => (layoutMode ? e.preventDefault() : onOpenJournal())}
          >
            <img src={`${ASSET_ROOT}01_functions/journal.png`} alt="" draggable="false" />
            {layoutMode && selectedKey === 'journal' ? (
              <span className="hig-layout-handle" onPointerDown={startDragItem('journal', 'resize')} />
            ) : null}
          </button>

          {/* 看山轻互动气泡（点击看山时冒泡打招呼/关心，不直接跳进旧聊天） */}
          {!away && foxSpeech && !planeState ? (
            <button
              type="button"
              className="hig-fox-speech"
              onClick={() => setFoxSpeech('')}
              aria-live="polite"
            >
              {foxSpeech}
            </button>
          ) : null}

          {/* 看山角色（H02 外出时先播放背包走路 GIF 并渐隐，归来时置顶播放翻包 GIF → 停 1s → 渐隐 1s → 恢复默认看山） */}
          {(!away || returning) ? (
            <button
              type="button"
              className={`hig-scene-hotspot ${returning ? 'hig-scene-fox--returning' : ''} ${justReturned ? 'hig-scene-fox--top' : ''} ${justReturned === 'playing' ? 'hig-scene-fox--unpack-in' : ''} ${justReturned === 'fade-out' ? 'hig-scene-fox--fade-out' : ''} ${foxHopping ? 'hig-scene-fox--hop' : ''} ${layoutMode ? 'hig-layout-item' : ''} ${layoutMode && selectedKey === 'kanshan' ? 'hig-layout-item--active' : ''}`}
              style={{
                left: `${sceneLayout.kanshan.left}%`,
                top: `${sceneLayout.kanshan.top}%`,
                width: `${sceneLayout.kanshan.width}%`,
                height: `${sceneLayout.kanshan.height}%`,
              }}
              aria-label="和看山打个招呼"
              onPointerDown={startDragItem('kanshan')}
              onClick={(e) => (layoutMode ? e.preventDefault() : handlePetKanshan())}
            >
              <img
                key={
                  activeGif
                    ? activeGif.nonce
                    : justReturned === 'playing'
                    ? `unpack-${unpackNonce}`
                    : justReturned === 'ended' || justReturned === 'fade-out'
                    ? 'unpack-end'
                    : 'idle'
                }
                src={
                  activeGif
                    ? `${activeGif.src}?t=${activeGif.nonce}`
                    : justReturned === 'playing'
                    ? `${KANSHAN_UNPACK_GIF}?t=${unpackNonce}`
                    : justReturned === 'ended' || justReturned === 'fade-out'
                    ? KANSHAN_UNPACK_END
                    : KANSHAN_IDLE_SRC
                }
                alt="看山"
                draggable="false"
              />
              {layoutMode && selectedKey === 'kanshan' ? (
                <span className="hig-layout-handle" onPointerDown={startDragItem('kanshan', 'resize')} />
              ) : null}
            </button>
          ) : departing ? (
            <div
              className="hig-scene-hotspot hig-scene-hotspot--static hig-scene-fox--departing"
              style={{
                left: `${sceneLayout.kanshan.left}%`,
                top: `${sceneLayout.kanshan.top}%`,
                width: `${sceneLayout.kanshan.width}%`,
                height: `${sceneLayout.kanshan.height}%`,
              }}
              aria-hidden="true"
            >
              <img src={KANSHAN_WALK_GIF} alt="" draggable="false" />
            </div>
          ) : null}

          {/* 1207 暖奶白实物入口胶囊标签 */}
          <button
            type="button"
            className={`hig-scene-pill ${layoutMode ? 'hig-layout-item' : ''} ${layoutMode && selectedKey === 'memoPill' ? 'hig-layout-item--active' : ''}`}
            style={{ left: `${sceneLayout.memoPill.left}%`, top: `${sceneLayout.memoPill.top}%` }}
            onPointerDown={startDragItem('memoPill')}
            onClick={(e) => (layoutMode ? e.preventDefault() : onOpenMemo())}
          >
            {away ? '看山外出中' : '看山的便签'}
          </button>

          <button
            type="button"
            className={`hig-scene-pill ${layoutMode ? 'hig-layout-item' : ''} ${layoutMode && selectedKey === 'backpackPill' ? 'hig-layout-item--active' : ''}`}
            style={{ left: `${sceneLayout.backpackPill.left}%`, top: `${sceneLayout.backpackPill.top}%` }}
            onPointerDown={startDragItem('backpackPill')}
            onClick={(e) => (layoutMode ? e.preventDefault() : onOpenBackpack())}
          >
            背包
            {unreadCount > 0 ? (
              <span className="hig-scene-badge" aria-hidden="true">{unreadCount}</span>
            ) : null}
          </button>

          <button
            type="button"
            className={`hig-scene-pill ${layoutMode ? 'hig-layout-item' : ''} ${layoutMode && selectedKey === 'journalPill' ? 'hig-layout-item--active' : ''}`}
            style={{ left: `${sceneLayout.journalPill.left}%`, top: `${sceneLayout.journalPill.top}%` }}
            onPointerDown={startDragItem('journalPill')}
            onClick={(e) => (layoutMode ? e.preventDefault() : onOpenJournal())}
          >
            我的手帐
          </button>
        </div>
      </div>

      <ChatComposer
        sceneMode
        placeholder={away ? '看山采风中，想聊随时喊它回来…' : '想和看山聊些什么？'}
        value={inputValue}
        onChange={onInputChange}
        onFocus={() => onOpenChat({ focus: true })}
        onVoice={onVoiceFromHome}
        onSend={onSendFromHome}
        disabled={false}
      />

      <HomeIndicator overlay />
    </div>
  )
}
