import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import useConversation from '../wireframe/useConversation.js'
import { newId } from '../wireframe/id.js'
import { BottomSheet, Button, ToastBanner } from './components.jsx'
import { buildDraftFromMessage, getPracticeReviewSummary, usePracticeStore } from './practiceStore.js'
import SnowhouseScene from './SnowhouseScene.jsx'
import ChatView from './ChatViews.jsx'
import {
  PlanEditorView,
  PracticeActiveView,
  PracticeEndedView,
  PracticeListView,
  PracticeReadyView,
  PracticeRecordView,
  PracticeTimelineView,
  PracticeVersionView,
} from './PracticeViews.jsx'
import {
  JournalDetailView,
  JournalListView,
  ReviewDoneView,
  ReviewView,
} from './ReviewJournalViews.jsx'
import {
  DualBackpackView,
  ExperienceDetailView,
  KanshanBackpackView,
  KanshanTopicDetailView,
  MemoView,
  QuestionDetailView,
  QuestionsListView,
} from './BackpackViews.jsx'
import {
  CareChatView,
  CommunityEchoSheet,
  PlanAdjustView,
  SnowWindowShareView,
  ZhihuImportView,
} from './BranchViews.jsx'
import './tokens.css'

const HOME_ROUTE = { name: 'home', key: 'home' }
const CARE_THRESHOLD_MS = 3 * 86400000

export default function SnowhouseApp({
  foxStatus = 'idle',
  exploreId = null,
  exploreNote = null,
  exploreCards = [],
  exploreCardMode = null,
  exploreError = '',
  legacyJournal = [],
  onStartExplore,
  onRetryExplore,
  onValidateZhihuUrl,
  onRunExchange,
  onSyncJournal,
}) {
  const {
    notebook,
    storageError,
    addChatDraft,
    updateChatDraft,
    bindUntaggedDraftsToConversation,
    clearActiveChatDrafts,
    recordPastConversation,
    upsertPracticeFromDraft,
    updatePractice,
    applyPracticeAdjustment,
    removePractice,
    addQuestion,
    updateQuestion,
    archiveQuestion,
    mergeExperiences,
    markExperienceSeen,
    hideExperience,
    unhideExperience,
  } = usePracticeStore()

  const [stack, setStack] = useState(() => {
    if (typeof window !== 'undefined') {
      const view = new URLSearchParams(window.location.search).get('view')
      if (view === 'memo') return [HOME_ROUTE, { name: 'memo', key: 'memo' }]
    }
    return [HOME_ROUTE]
  })
  const [toast, setToast] = useState('')
  const [submittingReview, setSubmittingReview] = useState(false)
  const [returning, setReturning] = useState(false)
  const [departing, setDeparting] = useState(false)
  const [justReturned, setJustReturned] = useState(null) // null | 'playing' | 'ended' | 'fade-out'
  const [returnViewed, setReturnViewed] = useState(false)
  const [returnModal, setReturnModal] = useState(null)
  const [demoCareForced, setDemoCareForced] = useState(false)
  const [planeState, setPlaneState] = useState(null) // null | 'launch' | 'echo'
  const [echoPracticeId, setEchoPracticeId] = useState(null)
  const [echoSheetOpen, setEchoSheetOpen] = useState(false)
  const [analyzingExchange, setAnalyzingExchange] = useState(false)
  const [undoRemovedExp, setUndoRemovedExp] = useState(null)
  const undoTimerRef = useRef(null)

  const toastTimer = useRef(null)
  const returnTimer = useRef(null)
  const departTimer = useRef(null)
  const justReturnedTimer = useRef(null)
  const justReturnedGapTimer = useRef(null)
  const planeTimer = useRef(null)
  const sendFromHome = useRef(false)
  const sentCareFollowUps = useRef(new WeakSet())
  const scrollPositions = useRef({})
  const chatScrollRef = useRef(null)
  const followChat = useRef(true)
  const lastMergedCardsRef = useRef(null)
  const exploreTopicRef = useRef(null)
  const prevFoxStatusRef = useRef(foxStatus)

  const route = stack.at(-1)
  const prevRoute = stack.at(-2)
  const fromHome = prevRoute?.name === 'home'

  const practiceChatId = route.name === 'chat' ? route.practiceId : null
  const practiceContext = practiceChatId ? getPractice(practiceChatId) : null
  const practiceHeader = practiceContext ? `关联实践：${practiceContext.title}` : ''
  const thread = useConversation((route.name === 'chat' && !practiceChatId) || route.name === 'b01', undefined, '', true)
  const practiceChatSlot = route.echoContext && practiceChatId ? 'echo:' + practiceChatId : practiceChatId
  const practiceThread = useConversation(Boolean(practiceChatId), undefined, practiceChatSlot || 'practice-idle', true)
  const chatThread = practiceChatId ? practiceThread : thread
  const conversationTopic = thread.messages.findLast((message) => message.conversationTopic)?.conversationTopic

  // Merge newly returned /api/status experience cards into notebook
  useEffect(() => {
    const prevStatus = prevFoxStatusRef.current
    prevFoxStatusRef.current = foxStatus

    const activeExplore = exploreTopicRef.current || notebook.lastExploreMeta
    const activeTopic = activeExplore?.topic || exploreNote?.goal?.question || '知乎采风'
    const activePracticeId = activeExplore?.practiceId || null
    const conversationId = activeExplore?.conversationId || null
    const startedAt = activeExplore?.startedAt || Date.now()

    if (prevStatus === 'exploring' && foxStatus === 'returned') {
      if (route.name === 'home') {
        startReturnAnimation()
      } else {
        setReturnModal({
          topic: activeTopic,
          count: exploreCards?.length || 0,
        })
      }
    }

    if (exploreCards && exploreCards.length > 0 && lastMergedCardsRef.current !== exploreCards) {
      lastMergedCardsRef.current = exploreCards
      mergeExperiences(
        exploreCards.map((c) => ({
          ...c,
          cardMode: exploreCardMode,
          practiceId: activePracticeId,
          exploreId,
          topic: activeTopic,
        })),
        {
          topic: activeTopic,
          practiceId: activePracticeId,
          conversationId,
          count: exploreCards.length,
          returnedAt: Date.now(),
          startedAt,
        }
      )
      if (prevStatus === 'exploring' && route.name !== 'b02') {
        showToast(`看山采风回来了，带回 ${exploreCards.length} 条知乎经验（已放进看山的背包）`)
      }
      return
    }

    if (prevStatus === 'exploring' && foxStatus === 'returned') {
      mergeExperiences([], {
        topic: activeTopic,
        practiceId: activePracticeId,
        conversationId,
        count: 0,
        returnedAt: Date.now(),
        startedAt,
      })
      showToast('看山采风回来了，这次暂未找到完全匹配的知乎经验。')
    }
  }, [exploreCards, exploreCardMode, foxStatus])

  useEffect(
    () => () => {
      clearTimeout(toastTimer.current)
      clearTimeout(returnTimer.current)
      clearTimeout(departTimer.current)
      clearTimeout(justReturnedTimer.current)
      clearTimeout(justReturnedGapTimer.current)
      clearTimeout(planeTimer.current)
      clearTimeout(undoTimerRef.current)
    },
    []
  )

  function showToast(msg) {
    setToast(msg)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 3400)
  }

  useLayoutEffect(() => {
    if (route.name === 'chat' && chatScrollRef.current) {
      const saved = scrollPositions.current[route.key]
      const el = chatScrollRef.current
      el.scrollTop = saved ?? el.scrollHeight
      followChat.current = el.scrollHeight - el.scrollTop - el.clientHeight < 160
    }
  }, [route.key, route.name])

  useLayoutEffect(() => {
    const el = chatScrollRef.current
    if (route.name === 'chat' && el && followChat.current) el.scrollTop = el.scrollHeight
  }, [chatThread.messages.length, notebook.chatDrafts.length, chatThread.pending, chatThread.partial, chatThread.stage, chatThread.error, route.name])

  useEffect(() => {
    if (route.name !== 'chat' || !sendFromHome.current) return
    if (!thread.ready && !thread.error) return
    sendFromHome.current = false
    if (thread.ready && !thread.pending && thread.input.trim()) {
      thread.send()
    }
  }, [route.name, thread.ready, thread.error])

  useEffect(() => {
    const followUp = route.followUp
    if (!practiceContext || !followUp || !practiceThread.ready || sentCareFollowUps.current.has(followUp)) return
    sentCareFollowUps.current.add(followUp)
    if (practiceThread.pending) practiceThread.write(followUp.text)
    else void practiceThread.send(practiceHeader, followUp.text)
  }, [route.followUp, practiceContext, practiceHeader, practiceThread])

  function rememberChatScroll() {
    if (route.name === 'chat' && chatScrollRef.current) {
      scrollPositions.current[route.key] = chatScrollRef.current.scrollTop
    }
  }

  function go(name, params = {}, replace = false) {
    rememberChatScroll()
    setToast('')
    setStack((prev) => [
      ...(replace ? prev.slice(0, -1) : prev),
      { name, ...params, key: newId() },
    ])
  }

  function back() {
    sendFromHome.current = false
    rememberChatScroll()
    setToast('')
    setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
  }

  function goHome() {
    sendFromHome.current = false
    rememberChatScroll()
    setToast('')
    setStack([HOME_ROUTE])
  }

  function openPracticeByStatus(practice, replace = false) {
    if (!practice) return
    if (practice.status === 'ready') go('p02', { id: practice.id }, replace)
    else if (practice.status === 'ended') go('p03-e', { id: practice.id }, replace)
    else go('p03', { id: practice.id }, replace)
  }

  function getPractice(id) {
    return notebook.practices.find((p) => p.id === id) || null
  }

  function getDraft(draftId) {
    return notebook.chatDrafts.find((d) => d.draftId === draftId) || null
  }

  function getQuestion(id) {
    return notebook.questions.find((q) => q.id === id) || null
  }

  function findPracticeConversation(practiceId) {
    if (!practiceId) return null
    return getPractice(practiceId)?.conversationId ||
      notebook.chatDrafts.findLast((draft) => draft.practiceId === practiceId && draft.conversationId)?.conversationId ||
      null
  }

  function archiveCurrentConversation() {
    if (
      thread.id &&
      (thread.messages.length > 0 ||
        notebook.chatDrafts.some((d) => !d.conversationId || d.conversationId === thread.id))
    ) {
      bindUntaggedDraftsToConversation(thread.id)
      const convDraft = [...notebook.chatDrafts]
        .reverse()
        .find((d) => d.conversationId === thread.id || !d.conversationId)
      const firstUser = thread.messages.find((m) => m.role === 'user')
      const preview =
        conversationTopic?.title || convDraft?.title ||
        (firstUser ? firstUser.content.split('\n\n').at(-1) : thread.messages[0]?.content)
      recordPastConversation({ id: thread.id, preview })
      return true
    }
    return false
  }

  function triggerHomeReturningToChat(opts = {}) {
    const { fresh = false, keepInput = false, ...rest } = opts
    if (fresh) {
      const archived = archiveCurrentConversation()
      if (archived || thread.messages.length > 0 || notebook.chatDrafts.some((d) => !d.conversationId)) {
        if (!archived) clearActiveChatDrafts()
        thread.startNew({ keepInput })
      }
    }
    if (foxStatus === 'exploring') {
      go('chat', { ...rest, returningNotice: true })
    } else {
      go('chat', rest)
    }
  }

  useEffect(() => {
    if (route.name !== 'home' && justReturned) {
      clearTimeout(justReturnedTimer.current)
      clearTimeout(justReturnedGapTimer.current)
      setJustReturned(null)
    }
  }, [route.name, justReturned])

  function startReturnAnimation() {
    clearTimeout(justReturnedTimer.current)
    clearTimeout(justReturnedGapTimer.current)
    setReturnViewed(true)
    setJustReturned('playing')
    justReturnedTimer.current = setTimeout(() => {
      setJustReturned('ended')
      justReturnedGapTimer.current = setTimeout(() => {
        setJustReturned('fade-out')
        justReturnedTimer.current = setTimeout(() => {
          setJustReturned(null)
        }, 1000)
      }, 1000)
    }, 5020)
  }

  function launchPaperPlaneDemo(practiceId) {
    setEchoPracticeId(practiceId)
    setEchoSheetOpen(false)
    setPlaneState('launch')
    goHome()
    clearTimeout(planeTimer.current)
    planeTimer.current = setTimeout(() => {
      setPlaneState('echo')
    }, 1150)
  }

  async function handleStartExploreFlow(topic, opts = {}) {
    const { navigateHome = true, practiceId = null, conversationId = null, searchQuery = '' } = opts
    const displayTopic = String(topic || '').trim() || '知乎采风'
    const query = String(searchQuery || displayTopic).trim().slice(0, 180)
    const startedAt = Date.now()
    setReturnViewed(false)
    exploreTopicRef.current = { topic: displayTopic, practiceId, conversationId, startedAt }
    mergeExperiences([], {
      topic: displayTopic,
      practiceId,
      conversationId,
      count: notebook.experiences.length,
      startedAt,
      returnedAt: notebook.lastExploreMeta?.returnedAt || null,
    })
    if (navigateHome) {
      setDeparting(true)
      clearTimeout(departTimer.current)
      departTimer.current = setTimeout(() => setDeparting(false), 5020)
      goHome()
      showToast('看山出发去知乎采风了，期间仍可随时聊天。')
    }
    if (onStartExplore) {
      await onStartExplore(query)
    }
  }

  function startBackgroundExploreForPractice(plan, practiceId) {
    const title = (plan?.title || '近期实践').trim()
    const goal = (plan?.goal || '').trim()
    const searchQuery = goal && goal !== title ? `${title}：${goal}` : title
    handleStartExploreFlow(title, {
      navigateHome: false,
      practiceId: practiceId || plan?.id || null,
      conversationId: plan?.conversationId || findPracticeConversation(practiceId || plan?.id),
      searchQuery,
    })
  }

  async function handleSubmitReview(practice, reviewDraft) {
    if (submittingReview) return
    if (practice.status === 'ended' && practice.review) {
      go('r02-ok', { id: practice.id }, true)
      return
    }
    setSubmittingReview(true)
    const entryId = practice.journalEntryId || newId()
    const completedAt = Date.now()
    const finalReview = {
      summary: getPracticeReviewSummary(practice, reviewDraft),
      actualAction: reviewDraft.actualAction?.trim() || '',
      attempted: reviewDraft.attempted,
      result: reviewDraft.result,
      next: reviewDraft.next,
      completedAt,
    }

    const lastFeedback = practice.records?.findLast(record => record.text?.trim())?.text
    const journalPayload = {
      entryId,
      entry: {
        goal: practice.title,
        tried: finalReview.actualAction || lastFeedback || finalReview.attempted,
        analysis: finalReview.summary,
        next: `${finalReview.attempted} · ${finalReview.result} · ${finalReview.next}`,
        time: new Date(completedAt).toISOString(),
        ...(finalReview.actualAction && { attemptedAction: finalReview.actualAction }),
      },
    }

    let synced = false
    let syncError = ''
    if (onSyncJournal) {
      try {
        await onSyncJournal(journalPayload)
        synced = true
      } catch (err) {
        syncError = err?.message || '服务端暂不可用'
      }
    }

    updatePractice(practice.id, {
      status: 'ended',
      review: finalReview,
      reviewDraft: finalReview,
      journalEntryId: entryId,
      journalSynced: synced,
      sharing: 'private',
    })

    setSubmittingReview(false)
    if (syncError) {
      showToast(`手帐已在本机生成；服务端 /api/journal 同步失败：${syncError}`)
    }
    go('r02-ok', { id: practice.id }, true)
  }

  const visibleExperiences = notebook.experiences.filter(
    (c) => !notebook.hiddenExperienceIds.includes(c.id)
  )
  const unreadExperiences = visibleExperiences.filter(
    (c) => !notebook.seenExperienceIds.includes(c.id)
  )
  const away = foxStatus === 'exploring'
  const activePractices = notebook.practices.filter((p) => p.status === 'active')
  const overdueCarePractice =
    activePractices.find(
      (p) =>
        (p.careDeferredUntil || 0) <= Date.now() &&
        (p.records?.at(-1)?.time || p.startedAt || Date.now()) <= Date.now() - CARE_THRESHOLD_MS
    ) || (demoCareForced ? activePractices[0] || null : null)

  let screen = null

  if (route.name === 'home') {
    screen = (
      <>
        <SnowhouseScene
          inputValue={thread.input}
          onInputChange={thread.write}
          unreadCount={unreadExperiences.length}
          away={away}
          departing={departing}
          returning={returning}
          justReturned={justReturned}
          carePractice={overdueCarePractice}
          activePractice={activePractices[0] || null}
          planeState={planeState}
          onClickPlane={() => setEchoSheetOpen(true)}
          onOpenCare={(p) => {
            setDemoCareForced(false)
            go('p05', { id: p.id })
          }}
          onOpenChat={(opts) => triggerHomeReturningToChat({ fresh: true, keepInput: false, ...opts })}
          onSendFromHome={() => {
            const hasText = Boolean(thread.input.trim() && !thread.pending)
            if (hasText) {
              sendFromHome.current = true
            }
            triggerHomeReturningToChat({ fresh: true, keepInput: hasText, focus: true })
          }}
          onVoiceFromHome={() => triggerHomeReturningToChat({ fresh: true, keepInput: false, voiceOpen: true })}
          onOpenMemo={() => go('memo')}
          onOpenBackpack={() => go('b00')}
          onOpenJournal={() => go('j01')}
        />
        {echoSheetOpen ? (
          <CommunityEchoSheet
            practice={echoPracticeId ? getPractice(echoPracticeId) : null}
            onClose={() => {
              setEchoSheetOpen(false)
              setPlaneState(null)
            }}
            onChatEcho={() => {
              setEchoSheetOpen(false)
              setPlaneState(null)
              go('chat', {
                initialMode: 'c02',
                practiceId: echoPracticeId || undefined,
                echoContext: '我也在第二节容易犯困，后来把第二段拆成先看小标题再读，会轻松很多。',
              })
            }}
            onOpenZhihuPost={() => {
              setEchoSheetOpen(false)
              setPlaneState(null)
              showToast('当前未接入知乎官方发帖回执，暂无真实原帖链接。')
            }}
          />
        ) : null}
      </>
    )
  } else if (route.name === 'memo') {
    screen = (
      <MemoView
        foxStatus={foxStatus}
        exploreNote={exploreNote}
        exploreError={exploreError}
        unreadCount={unreadExperiences.length}
        returnViewed={returnViewed}
        lastExploreMeta={notebook.lastExploreMeta}
        hasActivePractice={activePractices.length > 0}
        onBack={goHome}
        onOpenKanshanBag={() => go('b02')}
        onStartExplore={handleStartExploreFlow}
        onRetryExplore={() => onRetryExplore?.()}
        onOpenZhihuImport={() => go('e00')}
        onTriggerCareDemo={() => {
          setDemoCareForced(true)
          goHome()
        }}
      />
    )
  } else if (route.name === 'b00') {
    screen = (
      <DualBackpackView
        practiceCount={notebook.practices.length}
        questionCount={notebook.questions.filter((q) => q.status !== 'archived').length}
        unreadCount={unreadExperiences.length}
        away={away}
        onBackHome={goHome}
        onOpenMine={() => go(notebook.practices.length > 0 ? 'b05' : 'b01')}
        onOpenKanshan={() => go('b02')}
      />
    )
  } else if (route.name === 'b01') {
    screen = (
      <QuestionsListView
        questions={notebook.questions}
        chatMessages={thread.messages}
        onBack={() => go('b00', {}, true)}
        onSwitchPractices={() => go('b05', {}, true)}
        onOpenQuestion={(id) => go('b01-d', { id })}
        onConfirmPending={(id, text) => {
          updateQuestion(id, { text, status: 'recorded' })
          showToast('已记录到「我的问题」')
        }}
        onGoChat={() => go('chat', { focus: true })}
      />
    )
  } else if (route.name === 'b01-d') {
    const q = getQuestion(route.id)
    const linkedDraft = q?.conversationId && notebook.chatDrafts.findLast(
      (d) => d.conversationId === q.conversationId && d.practiceId
    )
    const linked = getPractice(q?.linkedPracticeId || linkedDraft?.practiceId)
    screen = q ? (
      <QuestionDetailView
        question={q}
        linkedPractice={linked}
        onBack={back}
        onOpenPractice={(p) => openPracticeByStatus(p)}
        onContinueChat={(question) => {
          if (question.conversationId && question.conversationId !== thread.id) {
            archiveCurrentConversation()
            thread.switchConversation(question.conversationId)
          }
          go('chat', { initialMode: 'c02', questionId: question.id })
        }}
        onRenameQuestion={(id, text) => {
          updateQuestion(id, { text })
          showToast('问题名称已保存')
        }}
        onArchiveQuestion={(id) => {
          archiveQuestion(id)
          back()
          showToast('问题已归档（本地保存，可在筛选→已归档中找回）')
        }}
      />
    ) : null
  } else if (route.name === 'b02') {
    screen = (
      <KanshanBackpackView
        experiences={visibleExperiences}
        seenIds={notebook.seenExperienceIds}
        foxStatus={foxStatus}
        exploreNote={exploreNote}
        exploreError={exploreError}
        onBack={back}
        onOpenTopic={(topic) => go('b02-q', { topic })}
        onStartExplore={handleStartExploreFlow}
        onRetryExplore={() => onRetryExplore?.()}
      />
    )
  } else if (route.name === 'b02-q') {
    screen = (
      <KanshanTopicDetailView
        topic={route.topic || '近期采风话题'}
        experiences={visibleExperiences}
        seenIds={notebook.seenExperienceIds}
        foxStatus={foxStatus}
        undoRemoved={undoRemovedExp}
        onUndoRemove={(id) => {
          clearTimeout(undoTimerRef.current)
          unhideExperience(id)
          setUndoRemovedExp(null)
          showToast('已恢复到经验列表')
        }}
        onBack={() => {
          setUndoRemovedExp(null)
          back()
        }}
        onOpenExperience={(card) => {
          markExperienceSeen(card.id)
          go('b03', { experience: card })
        }}
        onConfirmExploreTopic={(topicText) => {
          handleStartExploreFlow(topicText, { navigateHome: false })
          showToast(`看山出发围绕「${topicText}」采风了`)
        }}
      />
    )
  } else if (route.name === 'b03') {
    const exp = route.experience
    const related = exp
      ? getPractice(exp.practiceId) || notebook.practices.find((p) => p.source?.id === exp.id) || null
      : null
    screen = exp ? (
      <ExperienceDetailView
        experience={exp}
        relatedPractice={related}
        onBack={back}
        onOpenPractice={(p) => openPracticeByStatus(p)}
        onChatWithExperience={(card) => {
          const originId = card.conversationId || findPracticeConversation(card.practiceId || related?.id)
          if (originId && originId !== thread.id) {
            archiveCurrentConversation()
            thread.switchConversation(originId)
          } else if (!originId && !related) {
            archiveCurrentConversation()
            thread.startNew({ keepInput: false })
          }
          go('chat', {
            initialMode: 'c02', source: card, discussExperience: true,
            experiencePracticeId: related?.id, practiceId: originId ? undefined : related?.id,
          })
        }}
        onHideExperience={(cardOrId) => {
          const targetId = typeof cardOrId === 'string' ? cardOrId : cardOrId?.id
          if (!targetId) return
          hideExperience(targetId)
          setUndoRemovedExp(typeof cardOrId === 'object' ? cardOrId : { id: targetId })
          clearTimeout(undoTimerRef.current)
          undoTimerRef.current = setTimeout(() => setUndoRemovedExp(null), 6000)
          back()
        }}
        onShowToast={showToast}
      />
    ) : null
  } else if (route.name === 'e00') {
    screen = (
      <ZhihuImportView
        onBack={goHome}
        onValidateZhihuUrl={onValidateZhihuUrl}
        onImportSource={(src) => {
          addChatDraft(buildDraftFromMessage(src.title, src))
          go('chat', { initialMode: 'e01', source: src })
        }}
      />
    )
  } else if (route.name === 'p05') {
    const practice = getPractice(route.id)
    screen = practice ? (
      <CareChatView
        practice={practice}
        onBack={goHome}
        onContinueOriginal={() => go('p03', { id: practice.id }, true)}
        onFindAdjustment={() =>
          go('chat', { initialMode: 'c02', practiceId: practice.id, focus: true }, true)
        }
        onPausePractice={() => {
          updatePractice(practice.id, { status: 'paused' })
          showToast('实践已暂时搁置，记录均已保留')
          go('p03', { id: practice.id }, true)
        }}
        onEndAndReview={() => go('r01', { id: practice.id }, true)}
        onDeferCare={() => {
          updatePractice(practice.id, { careDeferredUntil: Date.now() + CARE_THRESHOLD_MS })
          setDemoCareForced(false)
          goHome()
          showToast('好的，到下次计划记录时再关心你。')
        }}
        onSendToChat={(text) => {
          go('chat', { initialMode: 'c02', practiceId: practice.id, followUp: { text }, focus: true }, true)
        }}
      />
    ) : null
  } else if (route.name === 'p06') {
    const practice = getPractice(route.id)
    const lastFeedback = practice?.records?.at(-1)?.text?.trim()
    screen = practice ? (
      <PlanAdjustView
        practice={practice}
        proposedAction={route.proposedAction}
        proposedReason={route.proposedReason}
        changeLabel={route.changeLabel}
        analyzing={analyzingExchange}
        canUseExchangeApi={Boolean(exploreId && onRunExchange && lastFeedback)}
        onRequestExchangeApi={async () => {
          setAnalyzingExchange(true)
          try {
            const res = await onRunExchange({
              feedback: lastFeedback,
              attemptedAction: practice.action,
              goal: { question: practice.title, intent: practice.goal },
            })
            showToast('已通过 /api/exchange 获取直答调整建议')
            return res
          } catch (err) {
            showToast(`直答分析失败：${err?.message || '请稍后重试'}`)
            return null
          } finally {
            setAnalyzingExchange(false)
          }
        }}
        onBack={back}
        onAdoptAdjustment={(payload) => {
          applyPracticeAdjustment(practice.id, payload)
          showToast('已采用调整方案（原方案已保留在历史版本）')
          go('p03', { id: practice.id }, true)
        }}
        onShowToast={showToast}
      />
    ) : null
  } else if (route.name === 'chat') {
    const questionContext = route.questionId ? getQuestion(route.questionId) : null
    screen = (
      <ChatView
        key={route.discussExperience ? route.key : practiceChatSlot || 'general'}
        fromHome={fromHome}
        away={away}
        practiceContext={practiceContext}
        practiceHeader={practiceHeader}
        sourceContext={route.source || null}
        discussExperience={route.discussExperience}
        experiencePractice={route.discussExperience ? getPractice(route.experiencePracticeId) : null}
        questionContext={questionContext}
        echoContext={route.echoContext || ''}
        initialMode={route.initialMode || 'normal'}
        thread={chatThread}
        chatDrafts={notebook.chatDrafts}
        pastConversations={notebook.pastConversations}
        conversationTopic={conversationTopic}
        practices={notebook.practices}
        questions={notebook.questions}
        autoFocus={Boolean(route.focus)}
        initialVoiceOpen={Boolean(route.voiceOpen)}
        returningNotice={Boolean(route.returningNotice)}
        onBack={back}
        onStartNewConversation={() => {
          const archived = archiveCurrentConversation()
          if (!archived) clearActiveChatDrafts()
          thread.startNew({ keepInput: false })
          if (route.source) go('chat', {}, true)
          showToast(archived ? '已保存刚才的对话，现在可以聊新话题了' : '已是全新的对话')
        }}
        onResumeConversation={(targetId) => {
          if (thread.id && thread.id !== targetId) {
            archiveCurrentConversation()
          }
          thread.switchConversation(targetId)
          if (route.source) go('chat', {}, true)
          showToast('已切回这段对话')
        }}
        onCreateDraft={(draft) => addChatDraft(draft)}
        onSaveDraftAsReady={(draftId) => {
          const d = getDraft(draftId)
          if (!d) return
          upsertPracticeFromDraft(d, 'ready')
          showToast('计划已保存为「未开始」')
        }}
        onStartDraftAsActive={(draftId) => {
          const d = getDraft(draftId)
          if (!d) return
          const id = upsertPracticeFromDraft(d, 'active')
          startBackgroundExploreForPractice(d, id)
          showToast('实践已开始，看山也出发去知乎为你采风了')
        }}
        onOpenPlanEditor={(draftId) => go('p01', { draftId })}
        onOpenPractice={(id) => openPracticeByStatus(getPractice(id))}
        onOpenExperience={(src) => go('b03', { experience: src })}
        onOpenRecordWithText={(practiceId, prefillText) => {
          if (prefillText) updatePractice(practiceId, { recordDraft: prefillText })
          go('p04', { id: practiceId })
        }}
        onQuickSaveFeedback={(practiceId, text) => {
          const p = getPractice(practiceId)
          if (!p) return
          updatePractice(practiceId, (prev) => ({
            ...prev,
            records: [
              ...(prev.records || []),
              { id: newId(), text, time: Date.now(), version: (prev.versions?.length || 0) + 1 },
            ],
          }))
          showToast('反馈已保存到实践记录')
          go('p03', { id: practiceId })
        }}
        onOpenAdjustDiff={(practiceId, extra) => go('p06', { id: practiceId, ...extra })}
        onSaveQuestion={() => {
          if (!conversationTopic || !thread.id) return
          addQuestion({
            text: conversationTopic.title,
            summary: conversationTopic.summary,
            conversationId: thread.id,
          })
          showToast('已整理收入「我的背包 → 我的问题」')
        }}
        onShowToast={showToast}
        scrollRef={chatScrollRef}
        onChatScroll={event => {
          const el = event.currentTarget
          followChat.current = el.scrollHeight - el.scrollTop - el.clientHeight < 160
        }}
      />
    )
  } else if (route.name === 'b05') {
    screen = (
      <PracticeListView
        practices={notebook.practices}
        onBack={() => go('b00', {}, true)}
        onSwitchQuestions={() => go('b01', {}, true)}
        onOpenPractice={(p) => openPracticeByStatus(p)}
        onGoChat={() => go('chat', { focus: true })}
        onOpenKanshanBag={() => go('b02')}
      />
    )
  } else if (route.name === 'p01') {
    const draft = getDraft(route.draftId)
    screen = draft ? (
      <PlanEditorView
        draft={draft}
        onChangeDraft={(patch) => updateChatDraft(draft.draftId, patch)}
        onBack={back}
        onConfirmStart={() => {
          const id = upsertPracticeFromDraft(draft, 'active')
          startBackgroundExploreForPractice(draft, id)
          go('p03', { id }, true)
          showToast('实践已开始，看山也出发去知乎为你采风了')
        }}
        onSaveReady={() => {
          const id = upsertPracticeFromDraft(draft, 'ready')
          showToast('计划已保存为未开始')
          go('p02', { id }, true)
        }}
        onContinueChat={back}
        onShowToast={showToast}
      />
    ) : null
  } else if (route.name === 'p02') {
    const practice = getPractice(route.id)
    screen = practice ? (
      <PracticeReadyView
        practice={practice}
        onBack={back}
        onStartNow={() => {
          updatePractice(practice.id, { status: 'active', startedAt: practice.startedAt || Date.now() })
          startBackgroundExploreForPractice(practice, practice.id)
          go('p03', { id: practice.id }, true)
          showToast('实践已开始，看山也出发去知乎为你采风了')
        }}
        onContinueChat={() => go('chat', { initialMode: 'c02', practiceId: practice.id })}
        onSaveReminder={(reminder) => updatePractice(practice.id, { reminder })}
        onDeletePractice={() => {
          removePractice(practice.id)
          showToast('未开始的实践已删除')
          back()
        }}
        onShowToast={showToast}
      />
    ) : null
  } else if (route.name === 'p03') {
    const practice = getPractice(route.id)
    const relatedExperiences = practice
      ? visibleExperiences.filter((c) => c.practiceId === practice.id)
      : []
    screen = practice ? (
      <PracticeActiveView
        practice={practice}
        foxStatus={foxStatus}
        relatedExperiences={relatedExperiences}
        unreadExperienceCount={unreadExperiences.length}
        onBack={back}
        onOpenRecord={() => go('p04', { id: practice.id })}
        onOpenChat={() => go('chat', { initialMode: 'c02', practiceId: practice.id })}
        onOpenAdjust={() => go('p06', { id: practice.id })}
        onOpenTimeline={() => go('p03-t', { id: practice.id })}
        onOpenKanshanBag={() => go('b02')}
        onOpenMemo={() => go('memo')}
        onPause={() => {
          updatePractice(practice.id, { status: 'paused' })
          showToast('实践已暂时搁置，记录均已保留')
        }}
        onResume={() => {
          updatePractice(practice.id, { status: 'active' })
          showToast('已恢复这次实践')
        }}
        onOpenReview={() => go('r01', { id: practice.id })}
      />
    ) : null
  } else if (route.name === 'p03-t') {
    const practice = getPractice(route.id)
    screen = practice ? (
      <PracticeTimelineView
        practice={practice}
        onBack={back}
        onOpenVersion={(idx) => go('p03-v', { id: practice.id, versionIndex: idx })}
      />
    ) : null
  } else if (route.name === 'p03-v') {
    const practice = getPractice(route.id)
    screen = practice ? (
      <PracticeVersionView
        practice={practice}
        versionIndex={route.versionIndex || 0}
        onBack={back}
        onShowToast={showToast}
      />
    ) : null
  } else if (route.name === 'p03-e') {
    const practice = getPractice(route.id)
    screen = practice ? (
      <PracticeEndedView
        practice={practice}
        onBack={back}
        onOpenVersion={(idx) => go('p03-v', { id: practice.id, versionIndex: idx })}
        onOpenJournal={() => go('j02', { id: practice.id })}
      />
    ) : null
  } else if (route.name === 'p04') {
    const practice = getPractice(route.id)
    screen = practice ? (
      <PracticeRecordView
        practice={practice}
        onUpdateDraft={(text) => updatePractice(practice.id, { recordDraft: text })}
        onSaveRecord={(record) => {
          updatePractice(practice.id, (prev) => ({
            ...prev,
            records: [...(prev.records || []), record],
            recordDraft: '',
            careDeferredUntil: 0,
          }))
          showToast('记录已保存')
          back()
        }}
        onOpenChat={() => go('chat', { initialMode: 'c02', practiceId: practice.id })}
        onExit={(reason) => {
          if (reason === 'draft-kept') showToast('已保留草稿，下次可继续写')
          else if (reason === 'discarded') showToast('已放弃本次未保存内容')
          back()
        }}
      />
    ) : null
  } else if (route.name === 'r01') {
    const practice = getPractice(route.id)
    screen = practice ? (
      <ReviewView
        practice={practice}
        submitting={submittingReview}
        onBack={back}
        onUpdateReviewDraft={(reviewDraft) => updatePractice(practice.id, { reviewDraft })}
        onSubmitReview={(reviewDraft) => handleSubmitReview(practice, reviewDraft)}
      />
    ) : null
  } else if (route.name === 'r02-ok') {
    const practice = getPractice(route.id)
    screen = practice ? (
      <ReviewDoneView
        practice={practice}
        onBack={() => go('b05', {}, true)}
        onOpenHistory={() => go('p03-e', { id: practice.id })}
        onOpenJournal={() => go('j02', { id: practice.id })}
      />
    ) : null
  } else if (route.name === 'j01') {
    const practiceJournals = notebook.practices.filter((p) => Boolean(p.review))
    screen = (
      <JournalListView
        practiceJournals={practiceJournals}
        legacyJournals={legacyJournal}
        onBackHome={goHome}
        onOpenPracticeJournal={(id) => go('j02', { id })}
        onOpenLegacyJournal={(entry) => go('j02', { legacyEntry: entry })}
        onOpenPractices={() => go('b05')}
      />
    )
  } else if (route.name === 'j02') {
    const practice = route.id ? getPractice(route.id) : null
    screen = (
      <JournalDetailView
        practice={practice}
        legacyEntry={route.legacyEntry || null}
        onBack={back}
        onOpenEndedPractice={() => practice && go('p03-e', { id: practice.id })}
        onOpenShare={() => practice && go('j03', { id: practice.id })}
        onOpenEchoDemo={() => practice && launchPaperPlaneDemo(practice.id)}
        onSaveNote={({ summary, privateNote }) => {
          if (!practice) return
          updatePractice(practice.id, (prev) => ({
            ...prev,
            privateNote,
            review: prev.review ? { ...prev.review, summary } : prev.review,
          }))
        }}
        onDeleteLocal={() => {
          if (!practice) return
          removePractice(practice.id)
          showToast('已从本机移除该实践手帐')
          back()
        }}
        onShowToast={showToast}
      />
    )
  } else if (route.name === 'j03') {
    const practice = getPractice(route.id)
    screen = practice ? (
      <SnowWindowShareView
        practice={practice}
        onBackWithDraft={({ title, body, anonymous }) => {
          updatePractice(practice.id, {
            shareDraft: { title, body },
            shareAnonymous: anonymous,
            ...(practice.sharing === 'private' ? { sharing: 'draft' } : {}),
          })
          back()
          showToast('已保留分享草稿')
        }}
        onCopyAndRecordDemoPublish={({ title, body, anonymous }) => {
          updatePractice(practice.id, {
            shareDraft: { title, body },
            shareAnonymous: anonymous,
            copiedPost: `${title}\n\n${body}`,
            sharing: 'published',
          })
          setPlaneState('publish-fly')
          goHome()
          clearTimeout(planeTimer.current)
          planeTimer.current = setTimeout(() => {
            setPlaneState(null)
          }, 2700)
          showToast('已投递到雪窗，纸飞机正飞往知乎社区～')
        }}
        onShowToast={showToast}
      />
    ) : null
  }

  return (
    <div className="stage hig-stage">
      {storageError ? (
        <div className="hig-toast" role="alert">
          无法写入本地存储，刷新后可能丢失本次修改。
        </div>
      ) : (
        <ToastBanner message={toast} />
      )}
      {screen}
      {returnModal ? (
        <BottomSheet title="看山采风回来了" onClose={() => setReturnModal(null)}>
          <p className="hig-sheet-desc">
            {returnModal.count > 0
              ? `我带回了关于「${returnModal.topic}」的 ${returnModal.count} 条新经验，正在雪屋里翻小背包呢，要不要回雪屋看看？`
              : `我刚围绕「${returnModal.topic}」采风回到雪屋，正准备整理小背包，要不要回雪屋看看？`}
          </p>
          <div className="hig-footer-row" style={{ marginTop: 6 }}>
            <Button variant="secondary" onClick={() => setReturnModal(null)}>
              稍后再说
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setReturnModal(null)
                goHome()
                startReturnAnimation()
              }}
            >
              回雪屋看看
            </Button>
          </div>
        </BottomSheet>
      ) : null}
    </div>
  )
}
