import { useEffect, useRef, useState } from 'react'
import {
  BottomSheet,
  Button,
  ChatComposer,
  HomeIndicator,
  IconHistory,
  IconNewChat,
  IconSparkle,
  LinkRow,
  PlanCard,
  StatusTag,
  TopNav,
  VoiceRecordingSheet,
} from './components.jsx'
import { buildDraftFromMessage, formatShortDate, MULTI_STAGE_TEMPLATE } from './practiceStore.js'
import { discussExperience as requestExperienceDiscussion, postPlanDraft } from '../services/api.js'
import { newId } from '../wireframe/id.js'

const GREET_GIF_SRC = '/assets/main-menu-v1/03_character/kanshan-greet.gif'
const GREET_IDLE_SRC = '/assets/main-menu-v1/03_character/kanshan-idle.png'
const GREET_GIF_DURATION_MS = 4020
const KANSHAN_HAPPY_SRC = '/assets/iteration/kanshan-happy.png'
const KANSHAN_THINKING_GIF = '/assets/main-menu-v1/03_character/kanshan-bounce.gif'
const KANSHAN_REPLY_DELAY_MS = 1000
const KANSHAN_POST_REPLY_GIFS = [
  {
    gif: '/assets/main-menu-v1/03_character/kanshan-bounce.gif',
    end: '/assets/main-menu-v1/03_character/kanshan-bounce-end.png',
  },
  {
    gif: '/assets/main-menu-v1/03_character/kanshan-tired.gif',
    end: '/assets/main-menu-v1/03_character/kanshan-tired-end.png',
  },
]

function KanshanReplyAvatar({ animate = false }) {
  const [picked, setPicked] = useState(() => {
    if (!animate) return null
    return KANSHAN_POST_REPLY_GIFS[Math.floor(Math.random() * KANSHAN_POST_REPLY_GIFS.length)]
  })
  const [phase, setPhase] = useState(() => (animate ? 'wait' : 'static'))
  const [playNonce, setPlayNonce] = useState(() => Date.now())
  const timerRef = useRef({ start: null, end: null })

  useEffect(() => {
    if (!picked) return undefined
    clearTimeout(timerRef.current.start)
    clearTimeout(timerRef.current.end)
    if (phase === 'wait') {
      timerRef.current.start = setTimeout(() => {
        setPhase('playing')
        timerRef.current.end = setTimeout(() => setPhase('ended'), GREET_GIF_DURATION_MS)
      }, KANSHAN_REPLY_DELAY_MS)
    } else if (phase === 'playing') {
      timerRef.current.end = setTimeout(() => setPhase('ended'), GREET_GIF_DURATION_MS)
    }
    return () => {
      clearTimeout(timerRef.current.start)
      clearTimeout(timerRef.current.end)
    }
  }, [picked, phase, playNonce])

  function handleReplay() {
    const next = KANSHAN_POST_REPLY_GIFS[Math.floor(Math.random() * KANSHAN_POST_REPLY_GIFS.length)]
    setPicked(next)
    setPlayNonce(Date.now())
    setPhase('playing')
  }

  const src =
    !picked || phase === 'wait'
      ? KANSHAN_HAPPY_SRC
      : phase === 'playing'
      ? `${picked.gif}?t=${playNonce}`
      : picked.end

  return (
    <img
      className="hig-comp-avatar"
      style={{ pointerEvents: 'auto', cursor: 'pointer' }}
      src={src}
      alt="看山"
      draggable="false"
      onClick={handleReplay}
    />
  )
}

function GreetingStageFigure() {
  const [playing, setPlaying] = useState(true)
  const [nonce, setNonce] = useState(() => Date.now())

  useEffect(() => {
    if (!playing) return undefined
    const timer = setTimeout(() => setPlaying(false), GREET_GIF_DURATION_MS)
    return () => clearTimeout(timer)
  }, [playing, nonce])

  function handleReplay() {
    setNonce(Date.now())
    setPlaying(true)
  }

  return (
    <button
      type="button"
      className="hig-comp-stage-figure"
      style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
      aria-label="点击看山重新打招呼"
      onClick={handleReplay}
    >
      <div className="hig-comp-stage-shadow" aria-hidden="true" />
      <img
        key={playing ? `greet-${nonce}` : 'idle'}
        className="hig-comp-stage-img"
        src={playing ? `${GREET_GIF_SRC}?t=${nonce}` : GREET_IDLE_SRC}
        alt="看山打招呼"
        draggable="false"
      />
    </button>
  )
}

function cleanMessageText(message) {
  if (message.role !== 'user') return message.content
  const parts = String(message.content || '').split('\n\n')
  return parts.length > 1 && /^(关联实践|正在讨论|关联问题)：/.test(parts[0])
    ? parts.slice(1).join('\n\n')
    : message.content
}

function renderFormattedText(text) {
  const str = String(text || '')
  const segments = str.split(/(\*\*[^*]+\*\*)/g)
  return segments.map((seg, i) =>
    seg.startsWith('**') && seg.endsWith('**') && seg.length > 4
      ? <strong key={i}>{seg.slice(2, -2)}</strong>
      : seg
  )
}

function ReplySources({ message, targetId }) {
  if (message.sources?.length) {
    return <div id={targetId} className="hig-reply-sources" aria-label="本轮引用的知乎经验">
      <strong>参考的知乎内容</strong>
      <ul>
        {message.sources.map(source => <li key={source.url}>
          <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title} ↗</a>
          {source.quote ? <blockquote>{source.quote}</blockquote> : null}
        </li>)}
      </ul>
    </div>
  }
  const note = message.knowledgeStatus === 'unavailable' ? '本轮知乎参考暂不可用。'
    : message.knowledgeStatus === 'no_match' ? '本轮没有找到合适的知乎参考。' : ''
  return note ? <div className="hig-reply-sources"><small>{note}</small></div> : null
}

export default function ChatView({
  fromHome,
  away = false,
  practiceContext,
  practiceHeader,
  sourceContext,
  discussExperience,
  experiencePractice,
  questionContext,
  echoContext,
  initialMode = 'normal', // normal | e01 | c02
  thread,
  chatDrafts,
  pastConversations = [],
  conversationTopic,
  practices,
  questions,
  autoFocus,
  initialVoiceOpen = false,
  returningNotice = false,
  onBack,
  onStartNewConversation,
  onResumeConversation,
  onCreateDraft,
  onSaveDraftAsReady,
  onStartDraftAsActive,
  onOpenPlanEditor,
  onOpenPractice,
  onOpenExperience,
  onOpenRecordWithText,
  onQuickSaveFeedback,
  onOpenAdjustDiff,
  onSaveQuestion,
  onShowToast,
  scrollRef,
  onChatScroll,
}) {
  const [historyOpen, setHistoryOpen] = useState(false)
  const [voiceOpen, setVoiceOpen] = useState(initialVoiceOpen)
  const [feedbackCardDismissed, setFeedbackCardDismissed] = useState(false)
  const [pickPracticeOpen, setPickPracticeOpen] = useState(false)
  const [generatingPlan, setGeneratingPlan] = useState(false)
  const [failedDraftIds, setFailedDraftIds] = useState([])
  const [generatedProposal, setGeneratedProposal] = useState(null)
  const [experienceDiscussion, setExperienceDiscussion] = useState(null)
  const [discussionMessageCount, setDiscussionMessageCount] = useState(null)
  const [discussionAttempt, setDiscussionAttempt] = useState(0)
  const [keepOriginalPlan, setKeepOriginalPlan] = useState(false)
  const attemptedAutoDrafts = useRef(new Set())
  const inputWrapRef = useRef(null)

  useEffect(() => {
    setVoiceOpen(initialVoiceOpen)
  }, [initialVoiceOpen])

  const sourceSummary = sourceContext?.summary?.replace(/\s+/g, ' ').trim().slice(0, 360)
  const experienceRecap = experienceDiscussion?.content?.replace(/\s+/g, ' ').trim()
  const adjustmentPractice = discussExperience ? experiencePractice : practiceContext
  const canAdjustFromExperience = adjustmentPractice && ['active', 'ready', 'paused'].includes(adjustmentPractice.status)
  const { ready: conversationReady } = thread
  const discussionConversationId = useRef(thread.id).current

  useEffect(() => {
    if (discussExperience && conversationReady) setDiscussionMessageCount(count => count ?? thread.messages.length)
  }, [discussExperience, conversationReady, thread.messages.length])

  useEffect(() => {
    if (!discussExperience || !sourceContext || !conversationReady) return
    const controller = new AbortController()
    setExperienceDiscussion(null)
    const { id, title, summary, exploreId } = sourceContext
    const practice = experiencePractice && {
      title: experiencePractice.title, goal: experiencePractice.goal, action: experiencePractice.action,
    }
    requestExperienceDiscussion({
      conversationId: discussionConversationId, experience: { id, title, summary, exploreId }, practice, signal: controller.signal,
    }).then(result => {
      if (!controller.signal.aborted) setExperienceDiscussion(result)
    }).catch(error => {
      if (!controller.signal.aborted) setExperienceDiscussion({ error: error.message })
    })
    return () => controller.abort()
  }, [discussExperience, sourceContext, conversationReady, discussionConversationId, experiencePractice, discussionAttempt])

  const contextHeader = [
    practiceHeader || (experiencePractice && `关联实践：${experiencePractice.title}`),
    sourceContext && `正在讨论：${sourceContext.title}${sourceContext.url ? ' ' + sourceContext.url : ''}`,
    sourceSummary && `知乎经验摘要：${sourceSummary}`,
    experienceRecap && `看山刚才对这条经验的解读：${experienceRecap.slice(0, 320)}`,
    questionContext && `关联问题：${questionContext.text}`,
    echoContext && `正在讨论：社区同路人补充（${echoContext}）`,
  ]
    .filter(Boolean)
    .join('\n')
  const maxMessageLength = 2000 - (contextHeader ? contextHeader.length + 2 : 0)

  const lastUserMsg = [...thread.messages].reverse().find((m) => m.role === 'user')
  const lastUserText = lastUserMsg ? cleanMessageText(lastUserMsg) : ''
  const visibleDrafts = chatDrafts.filter((d) =>
    thread.id ? d.conversationId === thread.id : !d.conversationId
  )
  const latestDraft = visibleDrafts.at(-1) || null
  const historyItems = (() => {
    const list = [...(pastConversations || [])]
    const hasCurrent =
      Boolean(thread.id) && (thread.messages.length > 0 || visibleDrafts.length > 0)
    const currentIndex = list.findIndex((c) => c.id === thread.id)
    if (hasCurrent && currentIndex === -1) {
      const firstUser = thread.messages.find((m) => m.role === 'user')
      list.unshift({
        id: thread.id,
        preview: conversationTopic?.title || latestDraft?.title || (firstUser ? cleanMessageText(firstUser).slice(0, 28) : '当前对话'),
        updatedAt: Date.now(),
      })
    } else if (hasCurrent && conversationTopic) {
      list[currentIndex] = { ...list[currentIndex], preview: conversationTopic.title }
    }
    return list.slice(0, 12)
  })()
  const linkedPractice = latestDraft?.practiceId
    ? practices.find((p) => p.id === latestDraft.practiceId)
    : null
  const draftStatus = linkedPractice?.status || latestDraft?.status || 'draft'

  const activePractices = practices.filter((p) => p.status === 'active')

  const alreadySavedQuestion = questions?.some((q) => q.conversationId === thread.id)
  const showQuestionCard =
    initialMode === 'normal' &&
    !practiceContext &&
    !sourceContext &&
    Boolean(thread.id && conversationTopic) &&
    !alreadySavedQuestion

  // C02-FB 提取反馈确认卡
  const extractedFeedback =
    lastUserText && /累|困|打断|没做|换平板|顺利|停|不设铃声/.test(lastUserText)
      ? lastUserText
      : ''
  const showFeedbackExtract =
    !feedbackCardDismissed &&
    Boolean(extractedFeedback) &&
    practiceContext?.status === 'active'

  const showAdjustProposal = Boolean(adjustmentPractice && generatedProposal)

  function handleSend() {
    if (!thread.ready || thread.sending || thread.pending || !thread.input.trim() || thread.input.trim().length > maxMessageLength) return
    thread.send(contextHeader)
  }

  async function handleGenerateDraftFromChat(multiStage = false, firstAction, draftId) {
    if (generatingPlan) return
    if (multiStage) {
      onCreateDraft({
        ...MULTI_STAGE_TEMPLATE,
        draftId: newId(),
        conversationId: thread.id || null,
        originPrompt: lastUserText || '考前复习计划',
      })
      return
    }
    if (!thread.messages.length) {
      onCreateDraft({
        ...buildDraftFromMessage(sourceContext?.title || '', sourceContext || null),
        conversationId: thread.id || null,
      })
      return
    }
    setGeneratingPlan(true)
    try {
      const data = await postPlanDraft({
        mode: 'create',
        messages: thread.messages.map((m) => ({ role: m.role, content: cleanMessageText(m) })),
        firstAction,
      })
      onCreateDraft({
        draftId: draftId || newId(),
        conversationId: thread.id || null,
        title: data.title,
        goal: data.goal,
        action: data.action,
        period: data.period || '2 周',
        frequency: data.frequency || '每次尝试后',
        source: sourceContext || null,
        stages: null,
        originPrompt: lastUserText,
      })
    } catch (err) {
      if (draftId) setFailedDraftIds(ids => ids.includes(draftId) ? ids : [...ids, draftId])
      onShowToast(`整理计划失败：${err?.message || '请稍后重试'}`)
    } finally {
      setGeneratingPlan(false)
    }
  }

  async function handleGenerateAdjustmentFromChat() {
    if (!adjustmentPractice || generatingPlan) return
    if (!thread.messages.length && !experienceRecap) {
      onOpenAdjustDiff(adjustmentPractice.id, {})
      return
    }
    setGeneratingPlan(true)
    try {
      const data = await postPlanDraft({
        mode: 'adjust',
        practice: {
          title: adjustmentPractice.title,
          goal: adjustmentPractice.goal,
          action: adjustmentPractice.action,
          period: adjustmentPractice.period,
          frequency: adjustmentPractice.frequency,
        },
        messages: [
          ...thread.messages.map((m) => ({ role: m.role, content: cleanMessageText(m) })),
          ...(experienceRecap ? [{
            role: 'assistant', content: `当前讨论的知乎经验「${sourceContext.title}」：${sourceSummary || ''}\n${experienceRecap}`,
          }] : []),
        ],
      })
      setGeneratedProposal({
        proposedAction: data.action,
        proposedReason: data.reason,
        changeLabel: data.changeLabel,
      })
    } catch (err) {
      onShowToast(`生成调整方案失败：${err?.message || '请稍后重试'}`)
    } finally {
      setGeneratingPlan(false)
    }
  }

  function focusComposer() {
    const input = inputWrapRef.current?.querySelector('textarea')
    input?.focus()
  }

  function handleClickQuickSaveFeedback() {
    if (practiceContext) {
      onQuickSaveFeedback(practiceContext.id, extractedFeedback)
      setFeedbackCardDismissed(true)
      return
    }
    if (activePractices.length > 1) {
      setPickPracticeOpen(true)
    } else if (activePractices.length === 1) {
      onQuickSaveFeedback(activePractices[0].id, extractedFeedback)
      setFeedbackCardDismissed(true)
    } else {
      onShowToast('当前没有进行中的实践，可先生成并开始一项实践。')
    }
  }

  function renderPlanStatusMeta(status) {
    if (status === 'active') return { label: '进行中', tone: 'brand' }
    if (status === 'ready') return { label: '未开始', tone: 'neutral' }
    if (status === 'paused') return { label: '已搁置', tone: 'neutral' }
    if (status === 'ended') return { label: '已结束', tone: 'neutral' }
    return { label: '待确认', tone: 'brand' }
  }

  const artboard = pickPracticeOpen
    ? 'C02-PICK'
    : voiceOpen
    ? 'C01-V'
    : historyOpen
    ? 'C01-M'
    : showAdjustProposal
    ? 'C02-SR'
    : sourceContext && initialMode === 'e01'
    ? 'E01'
    : practiceContext || sourceContext || questionContext || echoContext
    ? 'C02'
    : latestDraft
    ? draftStatus === 'active'
      ? 'C01-PA'
      : draftStatus === 'ready'
      ? 'C01-PS'
      : 'C01-P'
    : 'C01'

  function handleTriggerNewChat() {
    setHistoryOpen(false)
    setFeedbackCardDismissed(false)
    setGeneratedProposal(null)
    onStartNewConversation?.()
  }

  // 输入框上方轻量 Agent 技能条（仅在当前对话上下文有对应可执行动作时出现）
  const latestMessage = thread.messages.at(-1)
  const planDecision = latestMessage?.role === 'assistant' ? latestMessage.practiceDecision : null
  const autoDraftId = planDecision?.kind === 'draft' ? 'reply-plan-' + latestMessage.messageId : null
  const needsAutoDraft = !practiceContext && !discussExperience && autoDraftId && thread.ready && !thread.sending && !thread.pending &&
    !visibleDrafts.some(draft => draft.draftId === autoDraftId)
  const retryAutoDraft = needsAutoDraft && failedDraftIds.includes(autoDraftId) && !generatingPlan
  const hasAssistantReply = thread.messages.some((m) => m.role === 'assistant')
  const showSkillCreatePlan = !practiceContext && !discussExperience && !thread.sending && !thread.pending && !latestDraft &&
    (planDecision ? (planDecision.kind === 'offer' || retryAutoDraft) : hasAssistantReply)
  useEffect(() => {
    if (!needsAutoDraft || generatingPlan || attemptedAutoDrafts.current.has(autoDraftId)) return
    attemptedAutoDrafts.current.add(autoDraftId)
    void handleGenerateDraftFromChat(false, planDecision?.firstAction, autoDraftId)
  }, [needsAutoDraft, generatingPlan, autoDraftId, planDecision, handleGenerateDraftFromChat])
  const showSkillSaveQuestion = showQuestionCard && !thread.sending && !thread.pending
  const showSkillAdjustPlan = Boolean(practiceContext && !discussExperience && !thread.sending && !thread.pending)
  const showSkillSaveFeedback = Boolean(showFeedbackExtract && !thread.sending && !thread.pending)
  const hasAgentSkills =
    showSkillCreatePlan || showSkillSaveQuestion || showSkillAdjustPlan || showSkillSaveFeedback

  const chatRightSlot = !practiceContext ? (
    <>
      <button
        type="button"
        className="hig-nav-btn"
        aria-label="历史对话"
        aria-haspopup="dialog"
        onClick={() => setHistoryOpen(true)}
      >
        <IconHistory />
        {historyItems.length > 0 ? <span className="hig-nav-dot" aria-hidden="true" /> : null}
      </button>
      <button
        type="button"
        className="hig-nav-btn"
        aria-label="新建对话"
        onClick={handleTriggerNewChat}
      >
        <IconNewChat />
      </button>
    </>
  ) : null

  const renderedMessages = thread.messages.map((msg, idx) => {
    const isUser = msg.role === 'user'
    const text = cleanMessageText(msg)
    const sourceTarget = 'hig-reply-sources-' + msg.messageId
    const isLastAssistant = !isUser && idx === thread.messages.length - 1
    return (
      <div key={msg.messageId} className={`hig-msg-group hig-msg-group--${isUser ? 'user' : 'assistant'}`}>
        {!isUser ? (
          <div className="hig-comp-row">
            {!away ? <KanshanReplyAvatar animate={isLastAssistant} /> : null}
            <p className="hig-comp-status-text">{away ? '看山（外出采风中）' : '看山'}</p>
          </div>
        ) : null}
        <div className={`hig-msg-row hig-msg-row--${isUser ? 'user' : 'assistant'}`}>
          <div className={`hig-bubble hig-bubble--${isUser ? 'user' : 'assistant'}`}>
            {isUser ? text : <>
              {msg.sources?.length ? <button type="button" className="hig-reply-source-jump"
                onClick={() => document.getElementById(sourceTarget)?.scrollIntoView({ block: 'start' })}>
                查看 {msg.sources.length} 条知乎来源 ↓
              </button> : null}
              {renderFormattedText(text)}
              <ReplySources message={msg} targetId={sourceTarget} />
            </>}
          </div>
        </div>
        {!isUser ? (
          <div className="hig-msg-actions" aria-label="消息操作">
            <button
              type="button"
              className="hig-msg-action-btn"
              aria-label="复制回复"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(text)
                  onShowToast('已复制这条回复')
                } catch {
                  onShowToast('复制失败，请长按文字手动复制')
                }
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="9" y="9" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.7" />
                <path d="M6 15H5C3.9 15 3 14.1 3 13V5C3 3.9 3.9 3 5 3H13C14.1 3 15 3.9 15 5V6" stroke="currentColor" strokeWidth="1.7" />
              </svg>
              <span>复制</span>
            </button>
            {isLastAssistant ? (
              <button
                type="button"
                className="hig-msg-action-btn"
                aria-label="重新生成"
                onClick={() => onShowToast('当前对话接口暂未支持重新生成')}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M20 12A8 8 0 1 1 17.66 6.34L20 8.5M20 4V8.5H15.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>重新生成</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    )
  })

  return (
    <div className="hig-screen" data-artboard={artboard}>
      <div className="hig-chat-bg-wrap" aria-hidden="true">
        <img className="hig-chat-bg-img" src="/assets/main-menu-v1/00_background/background.png" alt="" />
        <div className="hig-chat-bg-fade" />
      </div>
      <div className="hig-topnav-scrim" aria-hidden="true" />

      <TopNav
        title={practiceContext ? practiceContext.title : '和看山聊着'}
        leftKind={fromHome ? 'home' : 'back'}
        onLeft={onBack}
        rightSlot={chatRightSlot}
        overlay
      />

      <div className="hig-scroll hig-scroll--chat" ref={scrollRef} onScroll={onChatScroll}>
        {returningNotice ? (
          <div className="hig-banner">看山正在回家陪你聊，后台采风仍会继续。</div>
        ) : null}

        {/* C02 上下文话题与关联实践 */}
        {practiceContext ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="hig-topic-pill">正在聊：{practiceContext.title}</span>
            <LinkRow white label="查看这次实践" onClick={() => onOpenPractice(practiceContext.id)} />
          </div>
        ) : null}

        {questionContext ? (
          <span className="hig-topic-pill">关联问题：{questionContext.text}</span>
        ) : null}

        {echoContext ? (
          <section className="hig-zhihu-quote">
            <span className="hig-meta" style={{ color: 'var(--sh-brand)', fontWeight: 500 }}>
              来自雪窗社区同路人补充（演示）
            </span>
            <p className="hig-body" style={{ fontSize: 14 }}>{echoContext}</p>
          </section>
        ) : null}

        {!thread.ready && !thread.error ? (
          <p className="hig-chat-status" role="status">正在连接雪屋会话…</p>
        ) : null}

        {!discussExperience && !thread.messages.length && !thread.pending && !thread.sending && !latestDraft ? (
          !practiceContext && !sourceContext ? (
            away ? (
              <section className="hig-comp-stage" aria-label="看山外出采风中">
                <div className="hig-comp-stage-copy">
                  <p className="hig-comp-kicker">看山外出采风中</p>
                  <h2 className="hig-comp-title">看山不在雪屋里呢</h2>
                  <p className="hig-comp-desc">
                    等看山从知乎采风回来再一起看吧～你也可以先在这里记下想聊的话。
                  </p>
                </div>
              </section>
            ) : (
              <section className="hig-comp-stage" aria-label="看山开场陪伴">
                <GreetingStageFigure />
                <div className="hig-comp-stage-copy">
                  <p className="hig-comp-kicker">看山在这儿，慢慢聊</p>
                  <h2 className="hig-comp-title">嗨，今天想聊些什么？</h2>
                  <p className="hig-comp-desc">
                    有烦心事，或者只是想找人说说话，都可以。想到哪儿，就说到哪儿。
                  </p>
                </div>
              </section>
            )
          ) : (
            <div className="hig-msg-row hig-msg-row--assistant">
              <div className="hig-bubble hig-bubble--assistant">
                {sourceContext
                  ? '结合这条知乎经验和你想尝试的方向，我们可以聊聊怎么落地成一份轻负担的实践计划。'
                  : `这次「${practiceContext.title}」最近怎么样？你可以说说试过什么，或者哪一步卡住了。`}
              </div>
            </div>
          )
        ) : null}

        {renderedMessages.slice(0, discussionMessageCount ?? renderedMessages.length)}

        {/* E01 知乎轻引用卡 */}
        {sourceContext ? (
          <section className="hig-zhihu-quote" aria-label="引用的知乎内容">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span className="hig-meta" style={{ color: 'var(--sh-brand)', fontWeight: 500 }}>
                引用的知乎内容
              </span>
              {sourceContext.demo ? <StatusTag label="演示示例" tone="warm" /> : null}
            </div>
            <p className="hig-body" style={{ fontWeight: 500 }}>{sourceContext.title}</p>
            {sourceContext.summary ? <p className="hig-meta" style={{ fontSize: 13 }}>{sourceContext.summary}</p> : null}
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="hig-text-link"
                style={{ minHeight: 28, padding: 0, fontSize: 13 }}
                onClick={() => {
                  if (sourceContext.url) window.open(sourceContext.url, '_blank', 'noopener,noreferrer')
                  else if (onOpenExperience) onOpenExperience(sourceContext)
                  else onShowToast('此条为演示参考来源，不包含真实知乎原文链接。')
                }}
              >
                {sourceContext.url ? '查看知乎原文 ↗' : '查看正在讨论的知乎经验 ›'}
              </button>
            </div>
          </section>
        ) : null}

        {discussExperience && thread.ready ? (
          experienceDiscussion?.error ? (
            <div className="hig-chat-error" role="alert">
              <span>{experienceDiscussion.error}</span>
              <Button variant="secondary" compact onClick={() => setDiscussionAttempt(attempt => attempt + 1)}>重试解读</Button>
            </div>
          ) : experienceDiscussion ? (
            <div className="hig-msg-group hig-msg-group--assistant">
              <div className="hig-comp-row">
                <img
                  className="hig-comp-avatar"
                  src="/assets/iteration/kanshan-happy.png"
                  alt="看山"
                  draggable="false"
                />
                <p className="hig-comp-status-text">看山</p>
              </div>
              <div className="hig-msg-row hig-msg-row--assistant">
                <div className="hig-bubble hig-bubble--assistant">
                  <p className="hig-meta">{experienceDiscussion.basis === 'excerpt' ? '结合知乎原文摘录' : '根据经验卡摘要'}</p>
                  {renderFormattedText(experienceDiscussion.content)}
                  {canAdjustFromExperience && !keepOriginalPlan && !generatedProposal ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--sh-line)' }}>
                      <p className="hig-body" style={{ fontWeight: 500, fontSize: 14, lineHeight: '22px' }}>
                        要不要把这个做法加进「{adjustmentPractice.title}」？
                      </p>
                      <div className="hig-footer-row">
                        <Button
                          variant="secondary"
                          style={{ minHeight: 44 }}
                          disabled={generatingPlan}
                          onClick={() => { setKeepOriginalPlan(true); focusComposer() }}
                        >
                          先按原计划
                        </Button>
                        <Button
                          variant="primary"
                          style={{ minHeight: 44 }}
                          disabled={generatingPlan || thread.sending || Boolean(thread.pending)}
                          onClick={handleGenerateAdjustmentFromChat}
                        >
                          {generatingPlan ? '正在生成…' : '看看怎么调整'}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : <p className="hig-chat-status" role="status">看山正在结合之前的对话解读这条经验…</p>
        ) : null}

        {discussionMessageCount !== null ? renderedMessages.slice(discussionMessageCount) : null}

        {thread.pending ? (
          <div className="hig-msg-row hig-msg-row--user">
            <div className="hig-bubble hig-bubble--user">{thread.pending.content}</div>
          </div>
        ) : null}

        {thread.sending && !thread.partial ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }} role="status">
            <div className="hig-comp-row">
              <img
                className="hig-comp-avatar"
                src={KANSHAN_THINKING_GIF}
                alt="看山思考中"
                draggable="false"
              />
              <p className="hig-comp-status-text">
                {thread.stage === 'searching'
                  ? '正在找知乎上的相关经验  • • ○'
                  : thread.stage === 'writing'
                  ? '看山正在组织回复  • • ○'
                  : '看山正在准备回复  • • ○'}
              </p>
            </div>
            <div className="hig-comp-skeleton" aria-hidden="true">
              <div className="hig-comp-skel-bar" style={{ width: 190 }} />
              <div className="hig-comp-skel-bar" style={{ width: 134 }} />
            </div>
          </div>
        ) : null}

        {thread.partial ? (
          <div className="hig-msg-group hig-msg-group--assistant" aria-busy={thread.sending}>
            <div className="hig-comp-row">
              <KanshanReplyAvatar animate />
              <p className="hig-comp-status-text">看山</p>
            </div>
            <div className="hig-msg-row hig-msg-row--assistant">
              <div className="hig-bubble hig-bubble--assistant">{renderFormattedText(thread.partial)}</div>
            </div>
          </div>
        ) : null}

        {thread.error ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
            <div className="hig-comp-row">
              <img
                className="hig-comp-avatar"
                src="/assets/iteration/kanshan-tired.png"
                alt="看山累到了"
                draggable="false"
              />
              <p className="hig-comp-status-text">暂时没连上，先歇一下再试</p>
            </div>
            <div className="hig-chat-error" role="alert">
              <span>{thread.error}</span>
              <Button
                variant="secondary"
                compact
                onClick={() => {
                  if (thread.missing) thread.startNew()
                  else if (thread.ready) thread.send(contextHeader)
                  else thread.reload()
                }}
              >
                {thread.missing ? '开始新对话' : thread.ready ? '用原文重试' : '重试加载'}
              </Button>
            </div>
          </div>
        ) : null}

        {/* C02-SR 拟调整的新版计划待采用卡（由大模型按当前对话真实生成） */}
        {showAdjustProposal ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p className="hig-body" style={{ padding: '0 2px' }}>
              结合刚才聊到的情况，我整理了一版更适合你当下的做法，目标不变。你确认后再更新。
            </p>
            <PlanCard
              plan={{
                ...adjustmentPractice,
                action: generatedProposal.proposedAction,
              }}
              statusLabel="待采用"
              statusTone="brand"
              actions={
                <Button
                  variant="primary"
                  onClick={() =>
                    onOpenAdjustDiff(adjustmentPractice.id, {
                      proposedAction: generatedProposal.proposedAction,
                      proposedReason: generatedProposal?.proposedReason || '',
                      changeLabel: generatedProposal?.changeLabel || '',
                    })
                  }
                >
                  查看新旧计划对比
                </Button>
              }
            />
          </div>
        ) : null}

        {/* C-Comp-01 已有简洁陪伴开场态，隐藏旧试聊标签 */}
        {false && !practiceContext && !sourceContext && !thread.messages.length && !thread.pending && !thread.sending && !latestDraft ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
            <button
              type="button"
              className="hig-choice-chip"
              style={{ flex: '0 0 auto', padding: '8px 12px', minHeight: 38, fontSize: 13 }}
              onClick={() => thread.write('我想阅读时不被铃声打断，也能好好休息。')}
            >
              试试聊：阅读不被铃声打断
            </button>
            <button
              type="button"
              className="hig-choice-chip"
              style={{ flex: '0 0 auto', padding: '8px 12px', minHeight: 38, fontSize: 13 }}
              onClick={() => handleGenerateDraftFromChat(false)}
            >
              直接整理一份实践草案
            </button>
            <button
              type="button"
              className="hig-choice-chip"
              style={{ flex: '0 0 auto', padding: '8px 12px', minHeight: 38, fontSize: 13 }}
              onClick={() => handleGenerateDraftFromChat(true)}
            >
              查看多阶段计划草案
            </button>
          </div>
        ) : null}

        {needsAutoDraft && !retryAutoDraft ? (
          <p className="hig-chat-status" role="status">看山正在整理计划…</p>
        ) : null}

        {/* 同页内嵌计划卡：C01-P → C01-PS → C01-PA */}
        {!practiceContext && !discussExperience &&
          visibleDrafts.map((draft) => {
            const bound = draft.practiceId ? practices.find((p) => p.id === draft.practiceId) : null
            const status = bound?.status || draft.status || 'draft'
            const displayPlan = bound || draft
            const tagMeta = renderPlanStatusMeta(status)

            const leadCopy =
              status === 'active'
                ? '实践已开始！你先去试试，我也出发去知乎社区为你采风（预计 1–4 小时），带回的经验会放在「看山的背包」里。'
                : status === 'ready'
                ? '计划已保存。准备好时点下方开始，也可以继续聊或点右上角开启新对话。'
                : status === 'paused'
                ? '这次实践已暂时搁置，随时可以恢复。'
                : status === 'ended'
                ? '这次实践已结束，可以去手帐回顾这次记录。'
                : '我整理了一份实践草案。你可以现在开始，也可以先保存。'

            return (
              <div key={draft.draftId} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="hig-comp-row">
                  <img
                    className="hig-comp-avatar"
                    src="/assets/iteration/kanshan-happy.png"
                    alt="看山开心"
                    draggable="false"
                  />
                  <p className="hig-comp-status-text">
                    {status === 'active'
                      ? '好，你先去试试，我也出发去采风啦'
                      : status === 'ready'
                      ? '计划已收好，准备好随时开始'
                      : '好，就从这一步开始'}
                  </p>
                </div>
                <p className="hig-body" style={{ padding: '0 2px' }}>{leadCopy}</p>
                <PlanCard
                  plan={displayPlan}
                  statusLabel={tagMeta.label}
                  statusTone={tagMeta.tone}
                  onOpenDetail={() => onOpenPlanEditor(draft.draftId)}
                  actions={
                    status === 'draft' ? (
                      <>
                        <Button variant="primary" onClick={() => onStartDraftAsActive(draft.draftId)}>
                          确认并开始实践
                        </Button>
                        <Button variant="secondary" onClick={() => onSaveDraftAsReady(draft.draftId)}>
                          先保存计划
                        </Button>
                      </>
                    ) : status === 'ready' ? (
                      <Button variant="primary" onClick={() => onStartDraftAsActive(draft.draftId)}>
                        开始实践
                      </Button>
                    ) : (
                      <>
                        <Button variant="primary" onClick={() => bound && onOpenPractice(bound.id)}>
                          查看这次实践
                        </Button>
                        {status === 'active' && bound ? (
                          <Button variant="secondary" onClick={() => onOpenRecordWithText(bound.id, '')}>
                            记录本次反馈
                          </Button>
                        ) : null}
                      </>
                    )
                  }
                />
              </div>
            )
          })}
      </div>

      <div ref={inputWrapRef} className="hig-chat-input-area">
        {!voiceOpen && hasAgentSkills ? (
          <div className="hig-agent-bar" role="toolbar" aria-label="看山快捷能力">
            {showSkillCreatePlan ? (
              <button
                type="button"
                className="hig-agent-pill hig-agent-pill--brand"
                disabled={generatingPlan}
                onClick={() => handleGenerateDraftFromChat(false, planDecision?.firstAction, autoDraftId)}
              >
                <IconSparkle />
                <span>{generatingPlan ? '正在整理计划…' : retryAutoDraft ? '重试整理计划' : '整理成实践计划'}</span>
              </button>
            ) : null}
            {showSkillSaveQuestion ? (
              <button
                type="button"
                className="hig-agent-pill"
                onClick={onSaveQuestion}
              >
                <span>+ 记为我的问题</span>
              </button>
            ) : null}
            {showSkillAdjustPlan ? (
              <button
                type="button"
                className="hig-agent-pill hig-agent-pill--brand"
                disabled={generatingPlan}
                onClick={handleGenerateAdjustmentFromChat}
              >
                <IconSparkle />
                <span>{generatingPlan ? '正在生成新方案…' : '根据对话调整方案'}</span>
              </button>
            ) : null}
            {showSkillSaveFeedback ? (
              <button
                type="button"
                className="hig-agent-pill"
                onClick={handleClickQuickSaveFeedback}
              >
                <span>+ 存为实践反馈</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {voiceOpen ? (
          <VoiceRecordingSheet
            onCancel={() => setVoiceOpen(false)}
            onFinish={() => {
              setVoiceOpen(false)
              onShowToast('当前版本暂未接入语音转写，请继续使用文字输入。')
            }}
          />
        ) : (
          <ChatComposer
            placeholder={latestDraft ? '继续和看山说说…' : '想说什么，就从这里开始…'}
            value={thread.input}
            maxLength={maxMessageLength}
            onChange={thread.write}
            onSend={handleSend}
            onStop={thread.sending ? thread.stop : undefined}
            onVoice={() => setVoiceOpen(true)}
            disabled={!thread.ready || thread.sending || Boolean(thread.pending) || !thread.input.trim() || thread.input.trim().length > maxMessageLength}
            autoFocus={autoFocus}
          />
        )}
      </div>

      <HomeIndicator />

      {/* 历史对话抽屉（主流手机 AI Agent 风格） */}
      {historyOpen ? (
        <BottomSheet title="对话历史" onClose={() => setHistoryOpen(false)}>
          {historyItems.length > 0 ? (
            <div className="hig-history-list">
              {historyItems.map((c) => {
                const isCurrent = c.id === thread.id
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`hig-history-item ${isCurrent ? 'hig-history-item--active' : ''}`}
                    onClick={() => {
                      setHistoryOpen(false)
                      if (isCurrent) return
                      setFeedbackCardDismissed(false)
                      setGeneratedProposal(null)
                      onResumeConversation?.(c.id)
                    }}
                  >
                    <span className="hig-history-title">{c.preview || '之前的对话'}</span>
                    <span className="hig-history-date">
                      {isCurrent ? '当前' : formatShortDate(c.updatedAt)}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="hig-meta" style={{ textAlign: 'center', padding: '10px 0' }}>
              还没有历史对话，聊完的内容会自动存在这里。
            </p>
          )}
        </BottomSheet>
      ) : null}

      {/* C02-PICK 多实践归属选择浮层 */}
      {pickPracticeOpen ? (
        <BottomSheet title="这条记录存到哪次实践？" onClose={() => setPickPracticeOpen(false)}>
          <p className="hig-meta">选择要关联的进行中实践：</p>
          {activePractices.map((p) => (
            <Button
              key={p.id}
              variant="secondary"
              onClick={() => {
                setPickPracticeOpen(false)
                setFeedbackCardDismissed(true)
                onQuickSaveFeedback(p.id, extractedFeedback)
              }}
            >
              {p.title}
            </Button>
          ))}
        </BottomSheet>
      ) : null}
    </div>
  )
}
