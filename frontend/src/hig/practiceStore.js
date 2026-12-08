import { newId } from '../wireframe/id.js'
import { useStoredState } from '../wireframe/useConversation.js'

export const PRACTICE_STORAGE_KEY = 'kanshan-1207-notebook-v1'

export const STATUS_META = {
  ready: { label: '未开始', tone: 'neutral' },
  active: { label: '进行中', tone: 'brand' },
  paused: { label: '已搁置', tone: 'neutral' },
  ended: { label: '已结束', tone: 'neutral' },
}

export const QUESTION_STATUS_META = {
  recorded: { label: '已记录', tone: 'brand' },
  pending: { label: '待整理', tone: 'warm' },
  archived: { label: '已归档', tone: 'neutral' },
}

export const REVIEW_QUESTIONS = [
  { key: 'attempted', label: '你尝试过这个方法吗？', choices: ['尝试过', '还没尝试'] },
  { key: 'result', label: '这个方法对你有帮助吗？', choices: ['有一点帮助', '暂时无法判断'] },
  { key: 'next', label: '这套做法对你来说？', choices: ['值得留着，以后再用', '不太适合，换个方向'] },
]

export const DEMO_ZHIHU_SOURCE = {
  id: 'zhihu-demo-reading',
  title: '阅读和休息 · 按内容段落安排休息',
  shortTitle: '按内容段落安排休息',
  summary: '读完一个小节后再休息，避免铃声打断刚建立的思路。',
  reason: '你提到刚进入阅读状态，就会被计时铃声打断。',
  url: null,
  demo: true,
}

export const DEFAULT_DEMO_DRAFT = {
  title: '阅读与休息',
  goal: '读懂论文，也能自然地休息。',
  action: '1. 读完一小节，再自然休息。\n2. 累了可以提前停，不必等到计时结束。',
  period: '12 周',
  frequency: '每次阅读后',
  source: DEMO_ZHIHU_SOURCE,
  stages: null,
}

export const MULTI_STAGE_TEMPLATE = {
  title: '考前复习',
  goal: '四周内梳理重点，留出模拟与复盘时间。',
  action: '按三阶段推进：梳理范围 → 针对练习 → 模拟与复盘。',
  period: '4 周',
  weekly: '4 次',
  sessionDuration: '约 45 分钟',
  frequency: '每次练习后',
  source: null,
  stages: [
    { name: '梳理范围', span: '第1周', detail: '梳理考试范围，找出薄弱章节。' },
    { name: '针对练习', span: '第2—3周', detail: '每次选一个薄弱点，先回忆，再练题。' },
    { name: '模拟与复盘', span: '第4周', detail: '做两次限时模拟，按错题调整复习。' },
  ],
}

export function formatShortDate(ts) {
  if (!ts) return '今天'
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return '今天'
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

export function formatTimeHM(ts) {
  if (!ts) return '刚刚'
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return '刚刚'
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `今天 ${hh}:${mm}`
}

export function formatReminderLabel(reminder) {
  if (!reminder || !reminder.date) return ''
  const [, m, day] = reminder.date.split('-')
  return `${Number(m)}月${Number(day)}日 ${reminder.time || '20:00'}`
}

export function safeZhihuAnswerUrl(value) {
  try {
    const url = new URL(String(value || '').trim())
    if (
      url.protocol === 'https:' &&
      url.hostname === 'www.zhihu.com' &&
      /^\/(?:question\/\d+\/answer|answer)\/\d+\/?$/.test(url.pathname)
    ) {
      return `${url.origin}${url.pathname.replace(/\/$/, '')}`
    }
  } catch {}
  return ''
}

export function buildDraftFromMessage(text, sourceOverride = null) {
  const clean = (text || '').trim()
  if (/考|复习|备考|刷题|模拟/.test(clean) && !sourceOverride) {
    return {
      ...MULTI_STAGE_TEMPLATE,
      draftId: newId(),
      originPrompt: clean,
    }
  }
  if (/熬夜|睡前|刷手机|入睡|晚睡/.test(clean) && !sourceOverride) {
    return {
      draftId: newId(),
      title: '睡前减少刷屏',
      goal: '逐步减少睡前刷屏，让入睡更轻松。',
      action: '1. 今晚 12 点把手机放到床够不到的地方。\n2. 睡前 15 分钟改看纸质书或听轻音乐。',
      period: '2 周',
      frequency: '每天睡醒后',
      source: {
        id: 'zhihu-demo-sleep',
        title: '睡前减少屏幕干扰',
        shortTitle: '睡前减少屏幕干扰',
        summary: '物理隔离设备，降低睡前继续刷屏的机会。',
        url: null,
        demo: true,
      },
      stages: null,
      originPrompt: clean,
    }
  }
  return {
    ...DEFAULT_DEMO_DRAFT,
    draftId: newId(),
    ...(sourceOverride ? { source: sourceOverride } : {}),
    ...(clean && clean.length >= 4 && !/阅读|论文|铃声/.test(clean) && !sourceOverride
      ? {
          title: clean.replace(/[。？！?!，,]+$/g, '').slice(0, 14),
          goal: `围绕「${clean.slice(0, 32)}」找到一个轻负担的小做法。`,
          action: '1. 先选一个最小可执行的动作，每天试一次。\n2. 做完后简单记下哪里顺、哪里卡住。',
          source: null,
        }
      : {}),
    originPrompt: clean,
  }
}

export function getPracticeReviewSummary(practice, review = practice.review) {
  const saved = review?.summary?.trim()
  if (saved) {
    const firstAction = practice.versions?.[0]?.action?.split('\n')[0]
    const currentAction = practice.action?.split('\n')[0]
    const legacyOpening = typeof firstAction === 'string'
      ? `先尝试「${firstAction}」，后来调整为「${currentAction}」。`
      : `本次尝试了「${currentAction}」。`
    const legacyFeedback = practice.records?.at(-1)?.text || '目前还没有额外反馈记录，可以补充你自己的真实感受。'
    if (saved !== `${legacyOpening}\n${legacyFeedback}`.trim()) return saved
  }

  const actualAction = review?.actualAction?.trim()
  const allRecords = (practice.records || []).filter(record => record.text?.trim())
  const records = allRecords.length > 3 ? [allRecords[0], ...allRecords.slice(-2)] : allRecords
  const actual = actualAction || (
    review?.attempted === '还没尝试' ? '你在复盘里选择了「还没尝试」。'
      : records.length ? ''
      : review?.attempted === '尝试过' ? '你确认尝试过，具体做法还没记录。'
      : '还没有记录这次实际做了什么。'
  )
  return [
    actual && `实际做了什么\n${actual}`,
    records.length > 0 && `${allRecords.length > 3 ? '实践记录节选' : '实践中的记录'}\n${records.map(record => {
      const note = record.text.trim().replace(/\s+/g, ' ')
      const date = record.time ? formatShortDate(record.time) : ''
      return `${date ? date + ' · ' : ''}${note.length > 160 ? note.slice(0, 160) + '…' : note}`
    }).join('\n')}`,
    review?.result && `你的判断\n${review.result}`,
    review?.next && `下一步\n${review.next}`,
  ].filter(Boolean).join('\n\n')
}

export function getPublicShareEvidence(practice) {
  const { review } = practice
  const records = (practice.records || []).map(record => record.text?.trim()).filter(Boolean)
  return {
    topic: practice.title,
    goal: practice.goal,
    actualAction: review?.actualAction?.trim() || '',
    records: (records.length > 4 ? [records[0], ...records.slice(-3)] : records).map(record => record.slice(0, 400)),
    assessment: review?.result || '',
    attempted: review?.attempted || '',
  }
}

export function buildPublicShareDraft(practice) {
  const evidence = getPublicShareEvidence(practice)
  const { review, shareDraft } = practice
  const oldTitle = `${practice.title}：我的一次真实实践尝试`
  const templateTitle = `${practice.title}｜我的实践回顾`
  const oldBody = [
    `目标：${practice.goal}`,
    `实际做法：${practice.action?.replace(/\n/g, ' ') || ''}`,
    review?.summary && `实践回顾：${review.summary}`,
    review?.next && `后续想法：${review.result || ''}，${review.next}。这是一次个人真实尝试，还不能判断长期效果。`,
  ].filter(Boolean).join('\n\n')
  const templateBody = [
    `实践目标\n${practice.goal}`,
    review && getPracticeReviewSummary(practice),
  ].filter(Boolean).join('\n\n')
  const body = shareDraft?.body?.trim()
  const savedTitle = shareDraft?.title?.trim()
  const hasCustomTitle = Boolean(savedTitle && ![oldTitle, templateTitle].includes(savedTitle))
  const hasEvidence = Boolean(evidence.actualAction || evidence.records.length)
  const keepSaved = body && (
    practice.sharing === 'published' || ![oldBody, templateBody].includes(body)
  )
  return {
    title: keepSaved && savedTitle || (hasCustomTitle ? savedTitle : templateTitle),
    body: keepSaved ? body : '',
    shouldGenerate: !keepSaved && hasEvidence,
    hasCustomTitle,
  }
}

export function createInitialNotebook() {
  return {
    version: 2,
    practices: [],
    chatDrafts: [],
    pastConversations: [],
    questions: [],
    experiences: [],
    seenExperienceIds: [],
    hiddenExperienceIds: [],
    lastExploreMeta: null,
    activeDraftId: null,
    hiddenLegacyIds: [],
  }
}

export function usePracticeStore() {
  const [rawNotebook, setNotebook, storageError] = useStoredState(PRACTICE_STORAGE_KEY, createInitialNotebook())
  const notebook = {
    ...createInitialNotebook(),
    ...rawNotebook,
    practices: rawNotebook?.practices || [],
    chatDrafts: rawNotebook?.chatDrafts || [],
    pastConversations: rawNotebook?.pastConversations || [],
    questions: rawNotebook?.questions || [],
    experiences: rawNotebook?.experiences || [],
    seenExperienceIds: rawNotebook?.seenExperienceIds || [],
    hiddenExperienceIds: rawNotebook?.hiddenExperienceIds || [],
  }

  function upsertPracticeFromDraft(draft, targetStatus = 'ready') {
    const now = Date.now()
    let targetId = draft.practiceId || null

    setNotebook((prevRaw) => {
      const prev = { ...createInitialNotebook(), ...prevRaw }
      const existing = prev.practices.find(
        (p) => (targetId && p.id === targetId) || (draft.draftId && p.draftId === draft.draftId)
      )

      if (existing) {
        targetId = existing.id
        const nextPractice = {
          ...existing,
          title: draft.title.trim() || existing.title,
          goal: draft.goal.trim() || existing.goal,
          action: draft.action.trim() || existing.action,
          period: draft.period.trim() || existing.period,
          frequency: draft.frequency.trim() || existing.frequency,
          weekly: draft.weekly ?? existing.weekly,
          sessionDuration: draft.sessionDuration ?? existing.sessionDuration,
          stages: draft.stages ?? existing.stages,
          source: draft.source ?? existing.source,
          conversationId: draft.conversationId ?? existing.conversationId ?? null,
          status: targetStatus === 'active' ? 'active' : existing.status,
          startedAt: targetStatus === 'active' ? (existing.startedAt || now) : existing.startedAt,
          updatedAt: now,
        }
        return {
          ...prev,
          practices: prev.practices.map((p) => (p.id === existing.id ? nextPractice : p)),
          chatDrafts: prev.chatDrafts.map((d) =>
            d.draftId === draft.draftId ? { ...d, ...draft, practiceId: existing.id, status: nextPractice.status } : d
          ),
        }
      }

      const newPracticeId = newId()
      targetId = newPracticeId
      const created = {
        id: newPracticeId,
        draftId: draft.draftId || newId(),
        title: draft.title.trim(),
        goal: draft.goal.trim(),
        action: draft.action.trim(),
        period: draft.period.trim() || '12 周',
        frequency: draft.frequency.trim() || '每次实践后',
        weekly: draft.weekly || null,
        sessionDuration: draft.sessionDuration || null,
        stages: draft.stages || null,
        source: draft.source || null,
        conversationId: draft.conversationId || null,
        status: targetStatus,
        createdAt: now,
        updatedAt: now,
        startedAt: targetStatus === 'active' ? now : null,
        reminder: null,
        records: [],
        versions: [],
        recordDraft: '',
        reviewDraft: null,
        review: null,
        journalEntryId: null,
        journalSynced: false,
        privateNote: '',
        sharing: 'private', // private | draft | copied | published
        shareDraft: null,
        shareAnonymous: false,
        copiedPost: '',
        careDeferredUntil: 0,
        justAdjustedNote: '',
      }

      return {
        ...prev,
        practices: [created, ...prev.practices],
        chatDrafts: prev.chatDrafts.map((d) =>
          d.draftId === created.draftId ? { ...d, ...draft, practiceId: newPracticeId, status: targetStatus } : d
        ),
      }
    })

    return targetId
  }

  function addChatDraft(draft) {
    const withId = { ...draft, draftId: draft.draftId || newId(), status: 'draft', createdAt: Date.now() }
    setNotebook((prevRaw) => {
      const prev = { ...createInitialNotebook(), ...prevRaw }
      if (prev.chatDrafts.some(existing => existing.draftId === withId.draftId)) return prevRaw
      return {
        ...prev,
        activeDraftId: withId.draftId,
        chatDrafts: [...prev.chatDrafts, withId],
      }
    })
    return withId
  }

  function updateChatDraft(draftId, patch) {
    setNotebook((prevRaw) => {
      const prev = { ...createInitialNotebook(), ...prevRaw }
      return {
        ...prev,
        chatDrafts: prev.chatDrafts.map((d) => (d.draftId === draftId ? { ...d, ...patch } : d)),
      }
    })
  }

  function updatePractice(practiceId, updater) {
    setNotebook((prevRaw) => {
      const prev = { ...createInitialNotebook(), ...prevRaw }
      let updatedPractice = null
      const practices = prev.practices.map((p) => {
        if (p.id !== practiceId) return p
        const next = typeof updater === 'function' ? updater(p) : { ...p, ...updater }
        updatedPractice = { ...next, updatedAt: Date.now() }
        return updatedPractice
      })
      const chatDrafts = updatedPractice
        ? prev.chatDrafts.map((d) =>
            d.practiceId === practiceId || d.draftId === updatedPractice.draftId
              ? { ...d, status: updatedPractice.status, title: updatedPractice.title, goal: updatedPractice.goal, action: updatedPractice.action }
              : d
          )
        : prev.chatDrafts
      return { ...prev, practices, chatDrafts }
    })
  }

  // P06 采用调整：原地归档旧版本，绝不新建实践
  function applyPracticeAdjustment(practiceId, { newAction, reason, changeSummary }) {
    const now = Date.now()
    updatePractice(practiceId, (prev) => {
      const nextVersionNum = (prev.versions?.length || 0) + 2
      return {
        ...prev,
        status: 'active',
        versions: [
          ...(prev.versions || []),
          {
            action: prev.action,
            reason: reason || '根据真实反馈调整了行动方案。',
            replacedAt: now,
          },
        ],
        action: newAction.trim(),
        justAdjustedNote: changeSummary || `已采用第 ${nextVersionNum} 版方案 · 目标不变`,
      }
    })
  }

  function removePractice(practiceId) {
    setNotebook((prevRaw) => {
      const prev = { ...createInitialNotebook(), ...prevRaw }
      return {
        ...prev,
        practices: prev.practices.filter((p) => p.id !== practiceId),
        chatDrafts: prev.chatDrafts.filter((d) => d.practiceId !== practiceId),
      }
    })
  }

  // ---- Questions (B01 / C01-Q / B01-M 归档) ----
  function addQuestion({ text, summary = '', status = 'recorded', originMessage = '', conversationId = null, linkedPracticeId = null }) {
    const clean = (text || '').trim()
    if (!clean) return null
    const id = newId()
    const item = {
      id,
      text: clean,
      summary: summary || originMessage || clean,
      status, // recorded | pending | archived
      originMessage: originMessage || clean,
      conversationId,
      linkedPracticeId,
      createdAt: Date.now(),
    }
    setNotebook((prevRaw) => {
      const prev = { ...createInitialNotebook(), ...prevRaw }
      if (prev.questions.some((q) => conversationId ? q.conversationId === conversationId : q.text === clean)) return prev
      return { ...prev, questions: [item, ...prev.questions] }
    })
    return item
  }

  function updateQuestion(questionId, patch) {
    setNotebook((prevRaw) => {
      const prev = { ...createInitialNotebook(), ...prevRaw }
      return {
        ...prev,
        questions: prev.questions.map((q) => (q.id === questionId ? { ...q, ...patch } : q)),
      }
    })
  }

  function archiveQuestion(questionId) {
    updateQuestion(questionId, { status: 'archived', archivedAt: Date.now() })
  }

  // ---- Experiences (B02 / B03 / /api/status sync) ----
  function mergeExperiences(cards, meta = null) {
    if (!Array.isArray(cards) || cards.length === 0) {
      if (meta) {
        setNotebook((prevRaw) => ({ ...createInitialNotebook(), ...prevRaw, lastExploreMeta: meta }))
      }
      return
    }
    setNotebook((prevRaw) => {
      const prev = { ...createInitialNotebook(), ...prevRaw }
      const incoming = cards.map((card) => ({
        id: card.id || newId(),
        title: card.title || '知乎经验',
        summary: card.summary || card.note || card.content || '',
        condition: card.condition || '',
        reason: card.reason || '结合你近期的关注话题整理。',
        url: safeZhihuAnswerUrl(card.sourceUrl || card.url),
        demo: card.demo === true,
        cardMode: card.cardMode || null,
        practiceId: card.practiceId || meta?.practiceId || null,
        conversationId: card.conversationId || meta?.conversationId || null,
        exploreId: card.exploreId || null,
        topic: card.topic || meta?.topic || null,
        broughtAt: Date.now(),
      }))
      const ids = new Set(incoming.map((c) => c.id))
      return {
        ...prev,
        experiences: [...incoming, ...prev.experiences.filter((c) => !ids.has(c.id))],
        lastExploreMeta: meta || prev.lastExploreMeta,
      }
    })
  }

  function markExperienceSeen(expId) {
    setNotebook((prevRaw) => {
      const prev = { ...createInitialNotebook(), ...prevRaw }
      if (prev.seenExperienceIds.includes(expId)) return prev
      return { ...prev, seenExperienceIds: [...prev.seenExperienceIds, expId] }
    })
  }

  function hideExperience(expId) {
    setNotebook((prevRaw) => {
      const prev = { ...createInitialNotebook(), ...prevRaw }
      return { ...prev, hiddenExperienceIds: [...new Set([...prev.hiddenExperienceIds, expId])] }
    })
  }

  function unhideExperience(expId) {
    setNotebook((prevRaw) => {
      const prev = { ...createInitialNotebook(), ...prevRaw }
      return {
        ...prev,
        hiddenExperienceIds: prev.hiddenExperienceIds.filter((id) => id !== expId),
      }
    })
  }

  function bindUntaggedDraftsToConversation(conversationId) {
    if (!conversationId) return
    setNotebook((prevRaw) => {
      const prev = { ...createInitialNotebook(), ...prevRaw }
      const changed = prev.chatDrafts.some((d) => !d.conversationId)
      if (!changed) return prev
      return {
        ...prev,
        chatDrafts: prev.chatDrafts.map((d) =>
          d.conversationId ? d : { ...d, conversationId }
        ),
      }
    })
  }

  function clearActiveChatDrafts() {
    setNotebook((prevRaw) => {
      const prev = { ...createInitialNotebook(), ...prevRaw }
      return { ...prev, chatDrafts: [], activeDraftId: null }
    })
  }

  function recordPastConversation({ id, preview }) {
    if (!id) return
    setNotebook((prevRaw) => {
      const prev = { ...createInitialNotebook(), ...prevRaw }
      const item = {
        id,
        preview: (preview || '上一段对话').slice(0, 36),
        updatedAt: Date.now(),
      }
      const next = [item, ...prev.pastConversations.filter((c) => c.id !== id)].slice(0, 12)
      return { ...prev, pastConversations: next }
    })
  }

  return {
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
  }
}
