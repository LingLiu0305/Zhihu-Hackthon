import { useEffect, useRef, useState } from 'react'
import { ChatComposer, HomeIndicator, TopNav } from './components.jsx'

const ASSET_ROOT = '/assets/main-menu-v1/'
const KANSHAN_IDLE_SRC = `${ASSET_ROOT}03_character/kanshan-idle.png`
const KANSHAN_WALK_GIF = `${ASSET_ROOT}03_character/kanshan-walk.gif`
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
  carePractice = null,
  activePractice = null,
  onOpenCare,
  planeState = null, // null | 'launch' | 'echo'
  onClickPlane,
}) {
  const [foxSpeech, setFoxSpeech] = useState('')
  const [foxHopping, setFoxHopping] = useState(false)
  const [activeGif, setActiveGif] = useState(null)
  const tapCountRef = useRef(0)
  const gifNonceRef = useRef(0)
  const speechTimerRef = useRef(null)
  const hopTimerRef = useRef(null)
  const gifTimerRef = useRef(null)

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

        <div className="hig-scene-room">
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
          {/* 雪窗（非回流态不可点击，遵循 1207 规范） */}
          <div
            className="hig-scene-hotspot hig-scene-hotspot--static"
            style={{ left: '8%', top: '34.5%', width: '36%', height: '18%' }}
            aria-hidden="true"
          >
            <img src={`${ASSET_ROOT}01_functions/window.png`} alt="" draggable="false" />
          </div>

          {/* 看山的便签 */}
          <button
            type="button"
            className="hig-scene-hotspot"
            style={{ left: '64%', top: '34.5%', width: '31%', height: '16%' }}
            aria-label="看山的便签"
            onClick={onOpenMemo}
          >
            <img src={`${ASSET_ROOT}01_functions/memo.png`} alt="" draggable="false" />
          </button>

          {/* 双背包 */}
          <button
            type="button"
            className="hig-scene-hotspot"
            style={{ left: '5%', top: '62.2%', width: '26.5%', height: '13%' }}
            aria-label={unreadCount > 0 ? `背包，${unreadCount}条新经验未读` : '背包'}
            onClick={onOpenBackpack}
          >
            <img src={`${ASSET_ROOT}01_functions/backpack.png`} alt="" draggable="false" />
          </button>

          {/* 我的手帐 */}
          <button
            type="button"
            className="hig-scene-hotspot"
            style={{ left: '67.5%', top: '61.7%', width: '31%', height: '15%' }}
            aria-label="我的手帐"
            onClick={onOpenJournal}
          >
            <img src={`${ASSET_ROOT}01_functions/journal.png`} alt="" draggable="false" />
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

          {/* 看山角色（H02 外出时先播放行走 GIF 并渐隐，H01-R 归来淡入；默认展示 GIF 首帧，点击随机播放 GIF + 放大跳跃动画） */}
          {(!away || returning) ? (
            <button
              type="button"
              className={`hig-scene-hotspot ${returning ? 'hig-scene-fox--returning' : ''} ${foxHopping ? 'hig-scene-fox--hop' : ''}`}
              style={{ left: '22%', top: '55%', width: '56%', height: '28%' }}
              aria-label="和看山打个招呼"
              onClick={handlePetKanshan}
            >
              <img
                key={activeGif ? activeGif.nonce : 'idle'}
                src={activeGif ? `${activeGif.src}?t=${activeGif.nonce}` : KANSHAN_IDLE_SRC}
                alt="看山"
                draggable="false"
              />
            </button>
          ) : departing ? (
            <div
              className="hig-scene-hotspot hig-scene-hotspot--static hig-scene-fox--departing"
              style={{ left: '22%', top: '55%', width: '56%', height: '28%' }}
              aria-hidden="true"
            >
              <img src={KANSHAN_WALK_GIF} alt="" draggable="false" />
            </div>
          ) : null}

          {/* 1207 暖奶白实物入口胶囊标签 */}
          <button
            type="button"
            className="hig-scene-pill"
            style={{ right: '10%', top: '48.8%' }}
            onClick={onOpenMemo}
          >
            {away ? '看山外出中' : '看山的便签'}
          </button>

          <button
            type="button"
            className="hig-scene-pill"
            style={{ left: '12.5%', top: '75.5%' }}
            onClick={onOpenBackpack}
          >
            背包
            {unreadCount > 0 ? (
              <span className="hig-scene-badge" aria-hidden="true">{unreadCount}</span>
            ) : null}
          </button>

          <button
            type="button"
            className="hig-scene-pill"
            style={{ right: '6%', top: '75.5%' }}
            onClick={onOpenJournal}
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
