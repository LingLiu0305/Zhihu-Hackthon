import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { USE_MOCK } from '../services/api.js'
import { confirmChatPlan, listChatPracticeJournal } from '../services/conversation.js'
import ConversationPlanCard from '../components/ConversationPlanCard.jsx'
import { ChatPracticeDetail, ChatPracticeStart } from '../components/ChatPractice.jsx'
import PracticeSources from '../components/PracticeSources.jsx'
import PracticeCompanion from '../components/PracticeCompanion.jsx'
import { practiceCompanion } from '../practiceCompanion.js'
import { Button, Card, Composer, Field, Sheet, Tabs } from './ui.jsx'
import { PlanFields, PracticeDetail, PracticeList, ReviewPage, SharePage, shareLabels } from './PracticePages.jsx'
import useConversation, { useStoredState } from './useConversation.js'
import { useConversation as useMainConversation } from '../state/useConversation.js'
import { adoptAdjustment, appendRecord, careIntervalMs, createPractice, emptyNotebook, finishPractice, prepareJournal, shouldShowCare } from './practice.js'
import usePractices, { PRACTICES_USE_MOCK } from './usePractices.js'
import { newId } from './id.js'
import SnowhouseScene from './SnowhouseScene.jsx'
import { initialWindowPost, SnowWindowEditor, SnowWindowPublic } from './SnowWindowFlow.jsx'
import { highfiAssets } from '../highfiAssets.js'
import './snowhouse.css'

const demoSource = { id: 'reading-demo', title: '阅读和休息', summary: '按内容段落安排休息，而不是固定铃声。', demo: true }
const titles = {
  bags: '双背包', notice: '看山的便签',
  home: '看山雪屋', history: '聊天历史', chat: '和看山聊着', zhihu: '知乎内容', source: '来自知乎的内容', plan: '实践草案',
  bag: '双背包', experience: '知乎经验', practice: '我的实践', record: '记下这次的真实情况',
  follow: '和看山聊着', adjust: '调整这次实践', review: '轻量复盘', done: '我的实践',
  'agent-start': '开始实践', 'agent-practice': '和看山复盘', 'agent-entry': '私人实践手帐',
  journal: '我的手帐', entry: '阅读后的这份手帐', share: '公开经验帖预览',
  window: '雪窗 · 分享经验', 'window-public': '阅读后的这份手帐',
}
const bagTabs = ['我的背包', '看山的背包']
const homePage = { name: 'home', key: 'home' }
const localPracticeFields = ['planDraft', 'recordDraft', 'followDraft', 'followRecordId', 'adjustDraft', 'adjustReasonDraft', 'journalStatus', 'sharing']

export default function Snowhouse({ fox, cards, cardMode, legacy, busy, retrievalError, retryRetrieval, exploreId, retrievalNote }) {
  const remotePractices = usePractices()
  const [localNotebook, save, storageError] = useStoredState('snowhouse-1205-practice-demo', emptyNotebook)
  const [windowPost, saveWindowPost, windowStorageError] = useStoredState('snowhouse-window-share-v1', initialWindowPost)
  const practiceLocked = remotePractices.saving || Boolean(remotePractices.retry)
  const notebook = PRACTICES_USE_MOCK ? localNotebook : { ...localNotebook, practices: remotePractices.items }
  const [savedExperiences, saveExperiences] = useStoredState('snowhouse-1205-experiences-' + (USE_MOCK ? 'demo' : 'live'), [])
  const [pages, setPages] = useState([homePage])
  const [sheet, setSheet] = useState(null)
  const [bag, setBag] = useState(bagTabs[0])
  const [myTab, setMyTab] = useState('我的问题')
  const [filter, setFilter] = useState([])
  const [companionHome, setCompanionHome] = useState(false)
  const [ordinary, setOrdinary] = useState(false)
  const [toast, setToast] = useState('')
  const [agentJournal, setAgentJournal] = useState([])
  const [planConfirming, setPlanConfirming] = useState(false)
  const planConfirmation = useRef(null)
  useEffect(() => {
    return () => { planConfirmation.current?.abort() }
  }, [])
  const [agentJournalError, setAgentJournalError] = useState('')
  const [sourceInput, setSourceInput] = useState('')
  const [sourceNotes, saveSourceNotes] = useStoredState('snowhouse-1205-user-excerpts', {})
  const [feedbackCandidate, setFeedbackCandidate] = useState('')
  const [feedbackPracticeId, setFeedbackPracticeId] = useState('')
  const [recordSaved, setRecordSaved] = useState(false)
  const [includeContext, setIncludeContext] = useState(false)
  const [candidate, setCandidate] = useState('')
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [voiceText, setVoiceText] = useState('')
  const [voiceStatus, setVoiceStatus] = useState('正在听你说，请说话…')
  const voiceRecognition = useRef(null)
  const voiceTranscript = useRef('')
  const voiceWrite = useRef(null)
  useEffect(() => () => voiceRecognition.current?.abort(), [])
  const body = useRef(null)
  const pageRoot = useRef(null)
  const focusPositions = useRef({})
  const positions = useRef({})
  const sendFromHome = useRef(false)
  const seenAnchor = useRef(null)
  const page = pages.at(-1)
  const { name, id, source } = page
  useEffect(() => {
    if (name !== 'journal') return
    const controller = new AbortController()
    listChatPracticeJournal(controller.signal).then(entries => {
      setAgentJournal(entries)
      setAgentJournalError('')
    }).catch(error => {
      if (!controller.signal.aborted) setAgentJournalError(error.message)
    })
    return () => controller.abort()
  }, [name])
  const item = notebook.practices.find(practice => practice.id === id)
  const plan = item ? { ...item, ...item.planDraft } : notebook.drafts.import
  const scopedChat = name === 'chat' && Boolean(item)
  const demoChat = scopedChat && USE_MOCK && !item?.agentLinked
  const remoteConversation = useMainConversation()
  const remoteStatus = remoteConversation.state.conversationStatus
  const remotePending = remoteStatus.pendingMessage
  const normalThread = {
    messages: remoteConversation.state.conversation.messages,
    conversationId: remoteConversation.state.conversation.conversationId,
    harness: remoteConversation.state.conversation.harness,
    setHarness: remoteConversation.setHarness,
    input: remoteConversation.state.conversation.draft,
    write: remoteConversation.setDraft,
    ready: remoteStatus.status === 'ready' || remoteStatus.status === 'send_error',
    error: remoteStatus.error,
    pending: remotePending,
    sending: ['sending', 'confirming', 'loading'].includes(remoteStatus.status),
    loading: ['loading', 'confirming'].includes(remoteStatus.status),
    status: remoteStatus.status,
    errorCode: remoteStatus.errorCode,
    missing: remoteStatus.errorCode === 'CONVERSATION_NOT_FOUND',
    send: (_context, retry = Boolean(remotePending), text) => remoteConversation.send(text, retry),
    reload: () => remoteConversation.openConversation(true),
    startNew: remoteConversation.newConversation,
    readScrollTop: remoteConversation.state.conversation.readScrollTop,
    setReadScrollTop: remoteConversation.setReadScrollTop,
  }
  useEffect(() => {
    if ((name === 'chat' && !scopedChat) || name === 'history') remoteConversation.openConversation()
  }, [name, scopedChat])
  const practiceThread = useConversation(scopedChat, demoChat ? 'demo' : 'live', 'discussion:' + (item?.id || source?.id || 'unscoped'))
  const thread = scopedChat ? practiceThread : normalThread
  const draft = notebook.drafts.import
  const adjustment = item?.adjustDraft ?? ''
  const active = notebook.practices.find(practice => shouldShowCare(practice))
  const away = fox === 'exploring' && !companionHome
  useEffect(() => { if (fox !== 'exploring') setCompanionHome(false) }, [fox])
  useEffect(() => {
    if (!cards.length) return
    const returned = cards.map(card => ({
      exploreId,
      ...card, id: card.id, title: card.title, summary: card.summary || card.note || card.content,
      url: safeSourceUrl(card.sourceUrl || card.url || card.source?.url),
      cardMode: card.cardMode || cardMode || (card.demo === true ? 'demo' : 'source'),
      demo: card.demo === true || USE_MOCK || cardMode === 'demo',
    }))
    const ids = new Set(returned.map(card => card.id))
    saveExperiences(previous => [...returned, ...previous.filter(card => !ids.has(card.id))])
  }, [cards, cardMode, exploreId])
  const experiences = savedExperiences.filter(card => !notebook.hidden.includes(card.id))
  const unread = experiences.filter(card => !notebook.seen.includes(card.id))
  const currentUnread = unread.filter(card => exploreId && card.exploreId === exploreId)
  const noteStatus = fox === 'exploring' && companionHome ? { title: '已回家陪你，探索继续', text: '聊天与后台检索各自进行。' } : away ? { title: '看山出去采风了', text: '1–4 小时是叙事提示，并非倒计时。' }
      : fox === 'returned' && currentUnread.length ? { title: '看山带回新收获', text: currentUnread.length + ' 条本轮经验，去背包看看吧。' }
        : fox === 'error' ? { title: '采风遇到问题', text: '可在看山的背包查看进度。' }
          : { title: '看山在家', text: '想到什么，都可以和我说。' }
  const fromHome = pages.at(-2)?.name === 'home'
  const scrollKey = name === 'bag' ? ['bag', bag, myTab, filter].join('-')
    : name === 'chat' ? ['chat', item?.id, source?.id].join('-')
    : page.key

  function remember() {
    if (body.current) positions.current[scrollKey] = body.current.scrollTop
    if (pageRoot.current?.contains(document.activeElement)) focusPositions.current[page.key] = {
      element: document.activeElement, label: document.activeElement.getAttribute('aria-label'), text: document.activeElement.textContent,
    }
  }
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = positions.current[scrollKey] ?? (name === 'chat' ? thread.readScrollTop || 0 : 0)
  }, [scrollKey])
  useLayoutEffect(() => {
    const previous = focusPositions.current[page.key]
    const restored = previous?.element?.isConnected ? previous.element : previous && [...pageRoot.current.querySelectorAll('button,input,textarea,a')]
      .find(element => previous.label ? element.getAttribute('aria-label') === previous.label : element.textContent === previous.text)
    // The home composer opens chat on focus. Restoring focus after Back would open it again.
    if (name === 'home' && restored?.matches?.('.wf-composer textarea')) return
    if (restored) restored.focus({ preventScroll: true })
    else if (pages.length > 1) pageRoot.current?.querySelector('.wf-nav')?.focus({ preventScroll: true })
  }, [page.key])
  useEffect(() => {
    const onKey = event => {
      if (event.key === 'Escape' && !event.isComposing && !sheet && pages.length > 1) {
        event.preventDefault(); leave()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })
  useLayoutEffect(() => {
    if (name === 'chat' && page.anchor && seenAnchor.current !== page.key) {
      const message = document.getElementById('wf-message-' + page.anchor)
      if (message) {
        seenAnchor.current = page.key
        message.scrollIntoView({ block: 'start' })
      }
      return
    }
    if (name === 'chat' && body.current && thread.messages.length && !thread.error) {
      const view = body.current
      if (view.scrollHeight - view.scrollTop - view.clientHeight < 220) view.scrollTop = view.scrollHeight
    }
  }, [thread.messages.length, name, page.anchor, page.key])

  async function startPlan(message) {
    const { conversationId } = thread
    if (!conversationId || planConfirmation.current) return
    const { plan, planVersion } = message
    if (planVersion && thread.harness?.confirmedVersionId !== planVersion.versionId) {
      const controller = new AbortController()
      planConfirmation.current = controller
      setPlanConfirming(true)
      try {
        const confirmed = await confirmChatPlan(conversationId, planVersion.versionId, controller.signal)
        if (controller.signal.aborted) return
        thread.setHarness(conversationId, confirmed)
      } catch (error) {
        if (!controller.signal.aborted) setToast(error.message)
        return
      } finally {
        planConfirmation.current = null
        if (!controller.signal.aborted) setPlanConfirming(false)
      }
    }
    const first = plan.sections[0].steps[0]
    go('agent-start', { draft: {
      conversationId, messageId: message.messageId, title: plan.title, timing: plan.timing,
      ...(planVersion && { versionId: planVersion.versionId }),
      firstAction: [first.label, first.detail].filter(Boolean).join('：').slice(0, 300),
    } })
  }

  function promptPlanReply(text) {
    if (thread.input.trim()) {
      document.querySelector('.wf-composer textarea')?.focus()
      return
    }
    thread.send('', false, text)
  }

  function addRound(entry) {
    go('agent-start', { title: `开始第 ${(entry.round || 1) + 1} 轮`, draft: {
      previousPracticeId: entry.practiceId, title: entry.goal, firstAction: entry.next,
    } })
  }

  function go(next, data = {}, replace = false) {
    if (next === 'source') next = 'chat'
    if (next === 'record') setRecordSaved(false)
    if (next === 'chat') setIncludeContext(false)
    remember()
    setToast('')
    setSheet(null)
    setPages(previous => [...(replace ? previous.slice(0, -1) : previous), { ...data, name: next, key: newId() }])
  }
  function back() {
    sendFromHome.current = false
    remember()
    setToast('')
    setSheet(null)
    setPages(previous => previous.length > 1 ? previous.slice(0, -1) : previous)
  }
  function returnToPractice(practiceId) {
    const origin = pages.findLastIndex(previous => previous.name === 'practice' && previous.id === practiceId)
    if (origin >= 0) {
      remember()
      setToast('')
      setSheet(null)
      setPages(pages.slice(0, origin + 1))
    } else {
      const follow = pages.findLastIndex(previous => previous.name === 'follow' && previous.id === practiceId)
      remember()
      setToast('')
      setSheet(null)
      setPages([...pages.slice(0, follow >= 0 ? follow : -1), { name: 'practice', id: practiceId, key: newId() }])
    }
  }
  function leave() {
    if (practiceLocked && name !== 'chat') return
    if (name === 'record' && item?.recordDraft.trim()) {
      setSheet({
        title: '离开这条未保存的记录？', text: '可以保留草稿，稍后继续。',
        label: '保留草稿并返回', action: back,
        extra: <Button onClick={() => { editLocal({ recordDraft: '' }); back() }}>丢弃草稿</Button>,
      })
    } else if (name === 'done') returnToPractice(id)
    else {
      if (name === 'agent-practice' || name === 'agent-entry') remotePractices.reload()
      back()
    }
  }
  function changePractice(practiceId, change) {
    return save(previous => ({ ...previous, practices: previous.practices.map(practice =>
      practice.id === practiceId ? change(practice) : practice) }))
  }
  function editLocal(patch) {
    return PRACTICES_USE_MOCK
      ? changePractice(id, practice => ({ ...practice, ...patch }))
      : remotePractices.editLocal(id, patch)
  }
  function persist(practice, change, onSuccess) {
    if (PRACTICES_USE_MOCK) {
      if (changePractice(practice.id, change)) onSuccess?.()
      else setToast('保存未成功，输入仍保留。')
      return
    }
    const next = change(practice)
    remotePractices.save(next, () => {
      const localChanges = Object.fromEntries(localPracticeFields
        .filter(field => next[field] !== practice[field])
        .map(field => [field, next[field]]))
      if (Object.keys(localChanges).length) remotePractices.editLocal(practice.id, localChanges)
      onSuccess?.()
    })
  }
  function edit(patch, onSuccess) {
    persist(item, typeof patch === 'function' ? patch : practice => ({ ...practice, ...patch }), onSuccess)
  }
  function editPlan(patch) {
    return PRACTICES_USE_MOCK ? editLocal(patch) : editLocal({ planDraft: { ...item.planDraft, ...patch } })
  }
  function editDraft(patch) {
    return save(previous => ({ ...previous, drafts: { ...previous.drafts, import: { ...draft, ...patch } } }), true)
  }
  function prepare(selected) {
    const attached = selected.demo ? selected : { ...selected, userExcerpt: sourceNotes[selected.id || selected.url] || '' }
    const existingDraft = draft?.source?.id === attached.id ? draft : null
    const persisted = editDraft({
      id: existingDraft?.id || newId(),
      practiceId: existingDraft?.practiceId || newId(),
      source: attached,
      title: existingDraft?.title ?? (selected.demo ? '找到不打断思路的阅读节奏' : ''),
      action: existingDraft?.action ?? (selected.demo ? '读完一个小节再休息；累了可以提前停。' : ''),
      period: existingDraft?.period ?? (selected.demo ? '12周' : ''),
      frequency: existingDraft?.frequency ?? (selected.demo ? '每次阅读后' : ''),
    })
    if (!persisted) { setToast('本地保存失败，草案留在当前页面；请检查浏览器存储后重试。'); return }
    go('plan')
  }
  function acceptDraft() {
    if (!draft.title.trim() || !draft.action.trim()) return
    const confirmedDraft = { ...draft, id: draft.id || newId(), practiceId: draft.practiceId || newId() }
    if ((!draft.id || !draft.practiceId) && !editDraft(confirmedDraft)) return
    const existing = notebook.practices.find(practice => practice.draftId === confirmedDraft.id)
    const practiceId = existing?.id || confirmedDraft.practiceId
    if (!PRACTICES_USE_MOCK) {
      const finish = () => {
        save(previous => {
          const drafts = { ...previous.drafts }
          if (drafts.import?.id === confirmedDraft.id) delete drafts.import
          return { ...previous, drafts }
        })
        go('practice', { id: practiceId }, true)
      }
      if (existing) finish()
      else remotePractices.save(createPractice(confirmedDraft, practiceId), finish)
      return
    }
    const persisted = save(previous => {
      const drafts = { ...previous.drafts }
      delete drafts.import
      const practices = previous.practices.some(practice => practice.draftId === confirmedDraft.id)
        ? previous.practices
        : [createPractice(confirmedDraft, practiceId), ...previous.practices]
      return { ...previous, drafts, practices }
    })
    if (!persisted) { setToast('保存未成功，草案仍保留；请重试。'); return }
    go('practice', { id: practiceId }, true)
  }
  function enterBag(tab = bagTabs[0], mine = '我的问题', batchId) {
    setBag(tab)
    setMyTab(mine)
    go('bag', { batchId })
  }
  function hideExperience(card) {
    const persisted = save(previous => ({ ...previous, hidden: [...new Set([...previous.hidden, card.id])] }))
    setToast(persisted ? '已移出看山背包；关联实践中的来源保留。' : '本地保存失败，卡片偏好尚未保存。')
    return persisted
  }
  function see(card, next = 'experience') {
    save(previous => ({ ...previous, seen: [...new Set([...previous.seen, card.id])] }))
    go(next, { source: card })
  }
  function chat(context = {}) { go('chat', context) }
  const context = [
    item && ['当前实践：' + item.title, '当前做法：' + item.action, item.records.at(-1)?.text && '最近反馈：' + item.records.at(-1).text].filter(Boolean).join('\n'),
    source && ['讨论来源：' + source.title, source.summary && '经验摘要：' + source.summary, source.url && '原文链接：' + source.url].filter(Boolean).join('\n'),
  ].filter(Boolean).join('\n')
  const questions = notebook.questions.filter(question => !question.archived)
  const lastUser = thread.messages.findLast(message => message.role === 'user')
  const questionText = lastUser ? displayMessage(lastUser.content, scopedChat) : ''
  const canSaveQuestion = Boolean(questionText.trim() && !thread.pending && !thread.sending && !thread.error
    && thread.messages.at(-1)?.role === 'assistant'
    && !notebook.questions.some(question => question.text === questionText.trim()))
  const recordablePractices = notebook.practices.filter(practice => ['active', 'paused'].includes(practice.status))
  const sourceKey = source?.id || source?.url
  function sendMessage() {
    if (fox === 'exploring') setCompanionHome(true)
    thread.send(scopedChat && includeContext ? context : '')
  }
  function startVoice() {
    voiceWrite.current = thread.write
    voiceTranscript.current = ''
    setVoiceText('')
    setVoiceStatus('正在听你说，请说话…')
    setVoiceOpen(true)
    if (name === 'home') chat()
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) { setVoiceStatus('当前浏览器不支持语音转写，请关闭后用文字输入。'); return }
    const recognition = new Recognition()
    recognition.lang = 'zh-CN'
    recognition.continuous = true
    recognition.interimResults = true
    recognition.onresult = event => {
      const text = Array.from(event.results).map(result => result[0]?.transcript || '').join('')
      voiceTranscript.current = text
      setVoiceText(text)
    }
    recognition.onerror = event => setVoiceStatus(event.error === 'not-allowed'
      ? '麦克风权限未开启，请允许后重试。' : '语音转写暂不可用，请改用文字输入。')
    recognition.onend = () => { if (!voiceTranscript.current) setVoiceStatus(previous => previous.startsWith('正在') ? '录音已停止，没有识别到文字。' : previous) }
    voiceRecognition.current = recognition
    try { recognition.start() } catch { setVoiceStatus('无法启动语音转写，请改用文字输入。') }
  }
  function cancelVoice() {
    voiceRecognition.current?.abort()
    voiceRecognition.current = null
    voiceTranscript.current = ''
    setVoiceOpen(false)
  }
  function finishVoice() {
    voiceRecognition.current?.stop()
    voiceRecognition.current = null
    const text = voiceTranscript.current.trim()
    if (text) voiceWrite.current?.([thread.input, text].filter(Boolean).join(' '))
    else setToast('没有识别到文字，可在聊天页手动输入。')
    voiceTranscript.current = ''
    setVoiceOpen(false)
  }
  useEffect(() => {
    if (name !== 'chat' || !sendFromHome.current) return
    if (!thread.ready && !thread.error) return
    sendFromHome.current = false
    if (thread.ready && !thread.pending) sendMessage()
  }, [name, thread.ready, thread.error])

  const composer = <Composer key={name} value={thread.input} write={thread.write}
    onVoice={!thread.sending && !thread.pending ? startVoice : undefined}
    open={name === 'home' ? () => chat({ focus: true }) : undefined} autoFocus={page.focus}
    disabled={name === 'home'
      ? thread.sending || (!thread.input.trim() && !thread.pending)
      : !thread.ready || thread.sending || Boolean(thread.pending) || !thread.input.trim()}
    send={() => {
      if (name === 'home') {
        sendFromHome.current = Boolean(thread.input.trim() && !thread.pending)
        chat()
        return
      }
      sendMessage()
    }}/>
  let actions = null
  const footer = contents => <div className="wf-footer">{contents}</div>
  let contents
  switch (name) {
    case 'home':
      contents = <SnowhouseScene away={away} unread={unread.length} noteStatus={noteStatus}
        onCare={!away && active ? () => go('follow', { id: active.id }) : undefined}
        onOpen={{
          window: () => go('window'),
          memo: () => go('notice'),
          backpack: () => go('bags'),
          journal: () => go('journal'),
        }}/>
      actions = composer
      break
    case 'notice':
      contents = <><h2>{noteStatus.title}</h2><p className="wf-muted">{noteStatus.text}</p><div className="wf-map-wrap"><img className="wf-map" src={highfiAssets.map} alt="探索路线：雪屋出发、雪松林遇见同路人、问答树屋听不同看法、带经验回家"/></div><Card><small>查看便签不会清除经验未读状态。</small>
        {fox === 'exploring' && <p>{retrievalNote?.currentTask || '正在等待后台探索状态。'}</p>}
        {fox === 'returned' && <p>{currentUnread.length ? '本次经验已入包，逐条查看详情后才标为已读。' : '本次任务已完成，暂无本轮未读经验。'}</p>}
        {experiences.length > 0 && <Button primary onClick={() => enterBag(bagTabs[1], '我的问题', currentUnread.length ? exploreId : undefined)}>{currentUnread.length ? '查看本次收获' : '查看历史收获'}</Button>}</Card></>
      break
    case 'bags':
      contents = <><Card><img className="wf-bags-image" src={highfiAssets.backpack} alt=""/><h2>我的背包</h2><p>我的问题与实践</p><Button primary onClick={() => enterBag(bagTabs[0])}>打开我的背包</Button></Card>
        <Card><img className="wf-bags-image wf-bags-image-kanshan" src={highfiAssets.kanshanBackpack} alt=""/><h2>看山的背包</h2><p>带回的知乎经验{unread.length ? ' · ' + unread.length + ' 条未读' : ''}</p><Button primary onClick={() => enterBag(bagTabs[1])}>打开看山的背包</Button></Card></>
      break
    case 'history':
      contents = <>
        {!normalThread.ready && normalThread.error && <p role="alert">{normalThread.error} <Button onClick={normalThread.reload}>重新读取</Button></p>}
        {!normalThread.ready && !normalThread.error && <p role="status">正在读取聊天历史…</p>}
        {normalThread.ready && !normalThread.messages.length && <p className="wf-muted">还没有聊天记录。</p>}
        {normalThread.messages.map(message => <Card key={message.messageId}>
          <small>{message.role === 'user' ? '我' : '看山'}</small>
          <Button className="wf-link wf-history-message" onClick={() => chat({ anchor: message.messageId })}>
            {message.content}
          </Button>
        </Card>)}
      </>
      actions = footer(<Button primary onClick={() => chat()}>{normalThread.messages.length ? '继续聊天' : '和看山聊聊'}</Button>)
      break
    case 'chat':
      contents = <>
        {scopedChat && <Card><small>{demoChat ? '本地模拟对话 · 非真实 AI' : '独立关联会话 · 服务端文字对话'}</small>
          <p>这段对话按当前实践或经验单独保存。服务端对话接口只接收文字，不会自动读取实践数据。</p>
          <label className="wf-choice"><input type="checkbox" checked={includeContext} onChange={event => setIncludeContext(event.target.checked)}/>
            本次发送时附上当前页面的实践/经验名称、方法和最近反馈</label>
        </Card>}
        {(source || item) && <Card>
          <small>{source ? '正在讨论的知乎内容' : '关联实践'}</small>
          <p>{source?.title || item.title}</p>
          {source?.summary && <p>{source.summary}</p>}
          {source && <SourceLink source={source}/>}
          {source && <Button onClick={() => prepare(source)}>依据来源编辑实践草案 · 用户确认后保存</Button>}
          {item && <Button onClick={() => go('practice', { id })}>查看这次实践</Button>}
        </Card>}
        {thread.loading && <p role="status">正在恢复这段对话…</p>}
        {!thread.loading && !thread.messages.length && !thread.pending && <p className="wf-bubble">想到什么，都可以和我说。</p>}
        {thread.messages.map(message => {
          const currentPlan = message.planVersion && thread.harness?.phase === 'PLAN_REVIEW' &&
            thread.harness.version?.versionId === message.planVersion.versionId
          return <article key={message.messageId} id={'wf-message-' + message.messageId} className={'wf-bubble ' + (message.role === 'user' ? 'from-user' : '') + (message.plan ? ' wf-plan-bubble' : '')}>
          {message.content && <div>{message.role === 'user' ? displayMessage(message.content, scopedChat) : message.content}</div>}
          {message.plan && <ConversationPlanCard plan={message.plan} version={message.planVersion}
            confirmed={thread.harness?.confirmedVersionId === message.planVersion?.versionId}
            busy={planConfirming || thread.sending || Boolean(thread.pending)}
            onStart={!PRACTICES_USE_MOCK && thread.conversationId && (!message.planVersion || currentPlan) ? () => startPlan(message) : undefined}
            onRevise={currentPlan ? () => promptPlanReply('我想一起改改这份计划') : undefined}/>}
          {message.sources?.length > 0 && <details className="message-sources">
            <summary>知乎来源（{message.sources.length}）</summary>
            <ul>{message.sources.map(source => <li key={source.sourceId}><a href={source.url}
              target="_blank" rel="noopener noreferrer">{source.title}</a></li>)}</ul>
          </details>}
          </article>
        })}
        {thread.harness?.phase === 'PROPOSAL' && !thread.pending && !thread.sending && <div className="wf-actions">
          <Button onClick={() => promptPlanReply('一起制定')}>一起制定计划</Button>
          <Button onClick={() => promptPlanReply('先聊聊')}>先聊聊</Button>
        </div>}
        {thread.pending && !thread.messages.some(message => message.messageId === thread.pending.optimisticId) &&
          <p className="wf-bubble from-user">{thread.pending.displayContent || thread.pending.content}</p>}
        {thread.sending && !thread.loading && <p role="status">看山正在回复…</p>}
        {thread.status === 'confirming' && <p role="status">正在确认上一条消息…</p>}
        {thread.error && <p role="alert">{thread.error} <Button onClick={() => {
          if (thread.missing || thread.errorCode === 'REQUEST_CONFLICT') thread.startNew()
          else if (thread.ready) thread.send('', true)
          else thread.reload()
        }}>{thread.missing || thread.errorCode === 'REQUEST_CONFLICT' ? '保留原文并开始新聊' : thread.ready ? '用原请求重试' : '重试加载'}</Button></p>}
        {candidate && <Card><h2>要把它整理成一个问题吗？</h2>
          <Field label="问题" value={candidate} onChange={event => setCandidate(event.target.value)}/>
          <Button onClick={() => {
            if (!candidate.trim()) return
            const question = { id: newId(), text: candidate.trim() }
            const persisted = save(previous => ({ ...previous, questions: [question, ...previous.questions] }))
            if (!persisted) { setToast('问题未保存；内容仍留在编辑框。'); return }
            setCandidate(''); setToast('已放入我的背包。')
          }}>确认问题</Button><Button onClick={() => setCandidate('')}>先继续聊</Button>
        </Card>}
        {lastUser && !feedbackCandidate && recordablePractices.length > 0 &&
          !recordablePractices.some(practice => practice.records.some(record => record.sourceMessageId === lastUser.messageId)) &&
          <Button onClick={() => {
            setFeedbackCandidate(questionText)
            setFeedbackPracticeId(item && ['active', 'paused'].includes(item.status) ? item.id : recordablePractices.length === 1 ? recordablePractices[0].id : '')
          }}>将这段话确认为实践反馈</Button>}
        {feedbackCandidate && <Card><h2>确认这条实践反馈</h2>
          <p className="wf-muted">聊天不会自动写入实践。请核对内容和所属实践，再保存到该实践的时间线。</p>
          <Field label="实际反馈" multiline value={feedbackCandidate} onChange={event => setFeedbackCandidate(event.target.value)}/>
          <label className="wf-field">所属实践
            <select value={feedbackPracticeId} onChange={event => setFeedbackPracticeId(event.target.value)}>
              <option value="">请选择实践</option>
              {recordablePractices.map(practice => <option value={practice.id} key={practice.id}>{practice.title}</option>)}
            </select>
          </label>
          <Button primary disabled={!feedbackCandidate.trim() || !feedbackPracticeId} onClick={() => {
            const practice = notebook.practices.find(practice => practice.id === feedbackPracticeId)
            if (!practice || !['active', 'paused'].includes(practice.status) || !feedbackCandidate.trim()) return
            const record = { id: newId(), text: feedbackCandidate.trim(), time: new Date().toISOString(),
              sourceMessageId: lastUser?.messageId, version: practice.versions.length + 1 }
            persist(practice, previous => appendRecord(previous, record), () => {
              setFeedbackCandidate(''); setFeedbackPracticeId(''); setToast('反馈已保存到所选实践。')
            })
          }}>确认并保存反馈</Button><Button onClick={() => { setFeedbackCandidate(''); setFeedbackPracticeId('') }}>取消</Button>
        </Card>}
        {draft && <Card className="wf-plan-card">
          <div className="wf-plan-heading"><h2>{draft.title || '实践草案'}</h2><small className="wf-tag">待确认</small></div>
          <small>手动编辑的草案 · 非模型生成</small>
          <div><small>具体行动</small><p className="wf-pre">{draft.action}</p></div>
          <div className="wf-plan-meta"><div><small>实践周期</small><p>{draft.period || '尚未填写'}</p></div><div><small>记录频率</small><p>{draft.frequency || '尚未填写'}</p></div></div>
          <Button primary onClick={() => go('plan')}>继续编辑实践草案</Button>
        </Card>}
      </>
      actions = composer
      break
    case 'zhihu':
      contents = <>
        <Card><small>知乎站内入口示意 · 演示</small><h2>知乎回答 · 阅读和休息</h2><p>{demoSource.summary}</p><Button primary onClick={() => go('source', { source: demoSource })}>带进看山雪屋</Button></Card>
        <Field label="知乎回答链接" type="url" value={sourceInput} onChange={event => setSourceInput(event.target.value)} placeholder="https://www.zhihu.com/question/…/answer/…"/>
        <Button disabled={!safeZhihu(sourceInput)} onClick={() => go('source', { source: { id: 'url:' + safeZhihu(sourceInput), title: '知乎回答', url: safeZhihu(sourceInput) } })}>查看链接预览</Button>
      </>
      break
    case 'source':
      contents = <><Card><h2>{source.title}</h2><p>{source.summary || '当前无法读取回答全文；原文链接仍保留。'}</p><SourceLink source={source}/></Card>
        {!source.demo && sourceKey && <><Field label="自行补充的原文片段 · 用户提供、未核验" multiline value={sourceNotes[sourceKey] || ''}
          onChange={event => saveSourceNotes(previous => ({ ...previous, [sourceKey]: event.target.value }))}/>
          <small>片段由你提供，尚未经核验。确认方案后，片段会随方案保存。</small></>}
        {source.demo ? <><Card>找到可以尝试的方法：在自然段落结束时休息，而不是固定计时。</Card><Card>实践草案已准备好。确认后才保存，由你决定何时开始。</Card></> : <p className="wf-muted">当前入口无法提取这条回答中的实践方法。你可以依据自己读到的内容手动填写草案。</p>}</>
      actions = source.demo
        ? footer(<><Button primary onClick={() => prepare(source)}>查看并编辑草案</Button><Button onClick={() => chat({ source })}>先和看山聊聊</Button></>)
        : footer(<><Button primary onClick={() => prepare(source)}>手动填写实践草案</Button><Button onClick={() => chat({ source })}>先和看山聊聊</Button></>)
      break
    case 'plan':
      if (!(id ? item : draft)) break
      contents = <><p>{id ? '编辑这份未开始的实践' : '知乎内容演示草案'}<br/>{(id ? item : draft).source?.summary || '来源片段尚未核验'}</p>
        <SourceLink source={(id ? item : draft).source || {}}/><PlanFields draft={plan} edit={id ? editPlan : editDraft}/>
        <Button onClick={() => chat({ id: id || undefined, source: (id ? item : draft).source })}>带着这份草案和看山聊聊</Button></>
      actions = footer(id
        ? <><Button primary disabled={!plan.title.trim() || !plan.action.trim()} onClick={() => edit({ ...item.planDraft, planDraft: undefined }, () => returnToPractice(id))}>保存修改并返回实践</Button><Button onClick={back}>先返回，保留编辑草稿</Button></>
        : <><Button primary disabled={!draft.title.trim() || !draft.action.trim()} onClick={acceptDraft}>确认并保存为未开始</Button>
          <Button onClick={() => pages.at(-2)?.name === 'chat' ? back() : go('chat', { source: draft.source }, true)}>稍后再看，保留在原会话</Button></>)
      break
    case 'bag':
      contents = <>
        <Tabs label="双背包" choices={bagTabs} value={bag} onChange={value => { remember(); setBag(value) }}/>
        {bag === bagTabs[0] ? <>
          <Tabs label="我的背包" choices={['我的问题', '我的实践']} value={myTab} onChange={value => { remember(); setMyTab(value) }}/>
          {myTab === '我的实践' ? <><small>{PRACTICES_USE_MOCK ? '此浏览器中的本地演示实践。' : '服务端实践；输入草稿、手帐和公开预览仍本地保存。'}</small>
            {(PRACTICES_USE_MOCK || remotePractices.ready) && <PracticeList items={notebook.practices} filter={filter} setFilter={value => { remember(); setFilter(value) }} open={id => go('practice', { id })}/>}</> : <>
            {!questions.length && <p className="wf-muted">还没有确认的问题。</p>}
            {questions.map(question => <Card key={question.id}><h2>{question.text}</h2><small className="wf-tag">已确认</small>
              <Button onClick={() => { thread.write(question.text); chat() }}>继续讨论</Button>
              <Button onClick={() => setSheet({ title: '问题管理', text: '归档后从当前列表收起。', label: '归档问题', action: () => {
                const persisted = save(previous => ({ ...previous, questions: previous.questions.map(entry => entry.id === question.id ? { ...entry, archived: true } : entry) }))
                setToast(persisted ? '问题已归档' : '归档未保存，请重试。')
              } })}>管理问题</Button></Card>)}
            {canSaveQuestion && /[？?]|怎么|如何|想试/.test(questionText) && <Card>
              <h2>{questionText}</h2><small className="wf-tag">待整理</small>
              <Button onClick={() => { setCandidate(questionText); chat() }}>确认为问题</Button>
            </Card>}
            <Button aria-expanded={ordinary} onClick={() => setOrdinary(!ordinary)}>普通聊天记录</Button>
            {ordinary && <Card>{normalThread.messages.length ? normalThread.messages.map(message =>
              <Button key={message.messageId} onClick={() => chat({ anchor: message.messageId })}>
                {message.role === 'user' ? '我：' : '看山：'}{message.content}
              </Button>) : '暂无聊天记录'}</Card>}
          </>}
        </> : <>
          {page.batchId && <p>正在查看便签关联批次；本轮经验标为“本次”，历史经验仍保留。</p>}
          <p className="wf-muted">{away ? '看山正在采风，已带回的卡片仍可查看' : fox === 'error' ? '采风失败，已有卡片仍保留' : unread.length ? '未读经验 ' + unread.length + '。逐条查看详情后标记已读' : '暂无未读经验，零结果也可以继续聊天'}</p>
          {fox === 'error' && <Card><p role="alert">{retrievalError || '检索失败，请查看进度并重试。'}</p><Button onClick={retryRetrieval}>重试采风</Button></Card>}
          {[...unread, ...experiences.filter(card => notebook.seen.includes(card.id))].map(card => <Card key={card.id}><h2>{card.title}</h2>
            <small className="wf-tag">{notebook.seen.includes(card.id) ? '已读' : '未读'}{page.batchId && card.exploreId === page.batchId ? ' · 本次' : ''}{card.demo ? ' · 演示' : ''}</small>
            <p>{card.summary}</p><div className="wf-row"><Button onClick={() => see(card)}>详情与原文</Button><Button onClick={() => see(card, 'chat')}>聊聊这条经验</Button></div>
            <Button onClick={() => hideExperience(card)}>不感兴趣</Button>
          </Card>)}
          {away || fox === 'error' ? <Button onClick={() => legacy('note')}>查看采风进度</Button> : null}
          <Button onClick={() => legacy('backpack')}>打开经验交换</Button>
          {!away && <Button onClick={() => legacy('chat')}>和看山商量采风目标</Button>}
        </>}
      </>
      break
    case 'experience': {
      const related = notebook.practices.find(practice => practice.source?.id === source.id)
      contents = <><Card><small>{source.demo ? '来源示例 · 演示' : '来源信息'}</small><h2>{source.title}</h2><p>{source.summary}</p>
        {source.author && <p>作者：{source.author}</p>}{source.condition && <p>适用条件：{source.condition}</p>}{source.reason && <p>推荐理由：{source.reason}</p>}
        {source.cardMode && <p>整理模式：{source.cardMode}</p>}{source.content && <p>内容：{source.content}</p>}{source.note && <p>摘要备注：{source.note}</p>}
        {source.userExcerpt && <p>用户提供、未核验的片段：{source.userExcerpt}</p>}<SourceLink source={source}/></Card>
        {related && <Button onClick={() => go('practice', { id: related.id })}>查看关联实践</Button>}
        {experiences.some(card => card.id === source.id) && <Button onClick={() => { if (hideExperience(source)) { back(); setToast('已移出可见列表；关联实践仍保留来源。') } }}>不感兴趣</Button>}</>
      actions = footer(<Button primary onClick={() => chat({ source, id: related?.id })}>带着这条经验继续聊</Button>)
      break
    }
    case 'agent-start':
      contents = page.draft && <ChatPracticeStart draft={page.draft} onStarted={practice => {
        remotePractices.reload()
        go('agent-practice', { id: practice.id, initialPractice: practice }, true)
      }}/>
      break
    case 'agent-practice':
      contents = <>
        <Button onClick={() => { remotePractices.reload(); go('practice', { id }) }}>在我的实践里打开</Button>
        <ChatPracticeDetail key={id} id={id} initialPractice={page.initialPractice} focusReview={page.focusReview}
          onJournalSaved={entry => go('agent-entry', { entry })}/>
      </>
      break
    case 'agent-entry':
      if (page.entry) {
        const entry = page.entry
        contents = <Card>
          <small>第 {entry.round || 1} 轮 · 仅自己可见</small><h2>{entry.goal}</h2>
          <p><strong>这次行动</strong><br/>{entry.firstAction}</p>
          <p><strong>实际反馈</strong><br/>{entry.tried}</p>
          <p><strong>看山的复盘</strong><br/>{entry.analysis}</p>
          <p><strong>下次想试</strong><br/>{entry.next}</p>
          <p>想再试的话，可以把这一步带到下一轮，开始前也能改成自己的做法。</p>
          <PracticeSources sources={entry.sources}/>
          <Button primary onClick={() => addRound(entry)}>按这个调整再试一次</Button>
        </Card>
      }
      break
    case 'practice':
      if (item) {
        const companion = practiceCompanion({ status: item.status, action: item.action, feedback: item.records.at(-1)?.text })
        const nativeAdjustment = companion?.action === 'review' && !item.agentLinked
        contents = <>
          {companion && <PracticeCompanion prompt={nativeAdjustment ? { ...companion, label: '结合这条记录调整' } : companion} onContinue={() => {
            if (companion.action === 'record') go('record', { id })
            else if (nativeAdjustment) go('follow', { id })
            else go('agent-practice', { id, focusReview: true })
          }}/>}
          {item.agentLinked && item.status === 'ended' &&
            <Button onClick={() => go('agent-practice', { id })}>查看看山的复盘</Button>}
          <PracticeDetail item={item} go={go} edit={edit} openChat={chat} confirm={setSheet} live={!PRACTICES_USE_MOCK} onEdit={() => go('plan', { id })} remove={() => {
          const undo = revision => {
            back()
            setSheet({ title: '实践已删除', text: '如需恢复这份未开始的实践，请点击撤销。', label: '撤销删除', action: () => {
              if (!PRACTICES_USE_MOCK) {
                remotePractices.save({ ...item, revision }, () => setToast('实践已恢复。'))
                return
              }
              const restored = save(previous => ({ ...previous, practices: previous.practices.some(practice => practice.id === item.id) ? previous.practices : [item, ...previous.practices] }))
              setToast(restored ? '实践已恢复。' : '恢复未保存，请重试。')
            } })
          }
          if (!PRACTICES_USE_MOCK) {
            remotePractices.remove(item, data => undo(data.revision))
            return
          }
          const persisted = save(previous => ({ ...previous, practices: previous.practices.filter(practice => practice.id !== id) }))
          if (persisted) undo()
          else setToast('删除未保存，请重试。')
        }} footer={children => <div className="wf-inline-footer">{footer(children)}</div>}/></>
      }
      break
    case 'record':
      if (!item) break
      contents = <><p>关联实践：{item.title}<br/>本次记录、方案与讨论始终保留在同一次实践中。</p>
        {recordSaved && <p role="status">记录已保存</p>}
        <Field label="记下一点真实情况" multiline value={item.recordDraft} onChange={event => { setRecordSaved(false); editLocal({ recordDraft: event.target.value }) }}/>
        <small>写一项观察、感受或困难就好。</small><p><Button onClick={() => chat({ id })}>也可以和看山说说</Button></p></>
      actions = recordSaved ? footer(<>
        {item.agentLinked && <Button primary onClick={() => go('agent-practice', { id, focusReview: true }, true)}>带着这条记录去复盘</Button>}
        <Button primary={!item.agentLinked} onClick={back}>返回这次实践</Button>
      </>) : footer(<><Button primary disabled={!item.recordDraft.trim()} onClick={() => {
        const record = { id: newId(), text: item.recordDraft.trim(), time: new Date().toISOString(), version: item.versions.length + 1 }
        edit(previous => ({ ...appendRecord(previous, record), recordDraft: '', careDeferredUntil: 0 }), () => setRecordSaved(true))
      }}>保存这条记录</Button><Button onClick={leave}>返回，先保留草稿</Button></>)
      break
    case 'follow':
      if (!item) break
      contents = <><p>关联实践：{item.title} · {item.status === 'paused' ? '搁置中，调整不会自动恢复' : '进行中'}</p><p className="wf-bubble">想起你上次在试这件事，后来还顺利吗？</p><small>站内关心入口 · 没有发送通知</small>
        <div className="wf-actions">
          <Button onClick={() => returnToPractice(id)}>继续原方案</Button>
          <Button onClick={() => body.current?.querySelector('textarea')?.focus()}>一起找调整办法</Button>
          {item.status === 'active' && <Button onClick={() => setSheet({ title: '搁置这次实践？', text: '会保留这次实践与已有记录。', action: () => {
            edit({ status: 'paused' }, () => returnToPractice(id))
          } })}>先搁置</Button>}
          <Button onClick={() => go('review', { id })}>结束并复盘</Button>
          <Button onClick={() => { edit({ careDeferredUntil: Date.now() + (careIntervalMs(item.frequency) || 86400000) }, back) }}>晚些再关心我</Button>
        </div>
        <Card><small>带回的经验 · 演示</small><p>读累时先缩小范围，以读完两段为一次尝试。</p></Card>
        <Field label="这次的实际反馈" multiline value={item.followDraft ?? ''} onChange={event => editLocal({ followDraft: event.target.value, followRecordId: null })}/></>
      actions = footer(<><Button primary disabled={!(item.followDraft ?? '').trim() || Boolean(item.followRecordId)} onClick={() => {
        const record = { id: newId(), text: (item.followDraft ?? '').trim(), time: new Date().toISOString(), version: item.versions.length + 1 }
        edit(previous => ({ ...appendRecord(previous, record), followRecordId: record.id, followDraft: record.text, careDeferredUntil: 0 }),
          () => setToast('反馈已保存到这次实践。'))
      }}>{item.followRecordId ? '反馈已保存' : '确认并保存这次反馈'}</Button>
        <Button disabled={!item.followRecordId} onClick={() => {
          if (editLocal({ adjustDraft: item.adjustDraft ?? item.action, adjustReasonDraft: item.followDraft || item.records.at(-1)?.text || '' })) go('adjust', { id })
        }}>查看并编辑改案</Button></>)
      break
    case 'adjust':
      if (!item) break
      contents = <><p>关联实践：{item.title}</p><small>原方案 · 第{item.versions.length + 1}版</small><p>{item.action}</p>
        <h3>拟采用 · 第{item.versions.length + 2}版</h3><Field label="新做法" multiline value={adjustment} onChange={event => editLocal({ adjustDraft: event.target.value })}/>
        <h3>为什么调整</h3><Field label="调整原因" multiline value={item.adjustReasonDraft ?? ''} onChange={event => editLocal({ adjustReasonDraft: event.target.value })}/><small>由你确认的本地方案，不是模型生成。</small></>
      actions = footer(<><Button primary disabled={!adjustment.trim() || adjustment.trim() === item.action || !(item.adjustReasonDraft ?? '').trim()} onClick={() => {
        const reason = (item.adjustReasonDraft ?? '').trim()
        edit(previous => adoptAdjustment(previous, adjustment, reason), () => {
          returnToPractice(id); setToast('已采用调整方案；搁置状态保持不变。')
        })
      }}>确认采用第{item.versions.length + 2}版</Button><Button onClick={back}>取消，保留原方案</Button></>)
      break
    case 'review':
      if (item) contents = <ReviewPage item={item} edit={editLocal} close={back} footer={children => <div className="wf-inline-footer">{footer(children)}</div>} submit={review => {
        edit(previous => finishPractice(previous, review), () => go('done', { id }, true))
      }}/>
      break
    case 'done':
      contents = <Card><h2>这次实践已结束</h2><p>{item?.journalStatus === 'ready' || !item?.journalStatus ? '私人手帐初稿已在此浏览器准备好。' : '复盘已保存，手帐初稿尚未准备；可以单独重试，不会撤销结束状态。'}</p>
        <Button onClick={() => returnToPractice(id)}>查看已结束实践</Button></Card>
      actions = footer(<Button primary onClick={() => {
        if (item?.journalStatus === 'ready' || !item?.journalStatus) { go('entry', { id }); return }
        const { journalStatus, journalCreatedAt } = prepareJournal(item)
        const persisted = editLocal({ journalStatus, journalCreatedAt })
        if (persisted) go('entry', { id })
        else setToast('手帐初稿未保存；实践仍已结束。请重试。')
      }}>{item?.journalStatus === 'ready' || !item?.journalStatus ? '阅读我的手帐' : '生成本地手帐初稿'}</Button>)
      break
    case 'journal':
      contents = <>
        {agentJournalError && <p role="status">私人手帐暂时无法读取：{agentJournalError}</p>}
        {agentJournal.map(entry => <Card key={entry.practiceId}>
          <small>第 {entry.round || 1} 轮 · 私人手帐</small>
          <h2>{entry.goal}</h2><p>{entry.next}</p>
          <Button onClick={() => go('agent-entry', { entry })}>打开复盘手帐</Button>
        </Card>)}
        <small>旧版实践手帐保存在当前浏览器。</small>
        <div className="wf-journal-grid">
        {notebook.practices.filter(practice => practice.review && (practice.journalStatus === 'ready' || !practice.journalStatus)).map(practice => <div key={practice.id} className="wf-journal-item"><div className="wf-row"><img className="wf-cover" src={highfiAssets.cover} alt="实践手帐封面"/><h2>{practice.title}</h2></div>
          <small>私人手帐 · 本地保存</small><p><Button onClick={() => go('entry', { id: practice.id })}>打开手帐</Button></p></div>)}
        </div>
        {!agentJournal.length && !notebook.practices.some(practice => practice.review && (practice.journalStatus === 'ready' || !practice.journalStatus)) && <p className="wf-muted">还没有实践手帐。</p>}
        <Button onClick={() => legacy('journal')}>查看之前的观察手账</Button></>
      break
    case 'entry':
      if (!item?.review || (item.journalStatus && item.journalStatus !== 'ready')) break
      contents = <><h2>{item.title}</h2><small>私人 · 手帐内容与个人感想仅本地保存</small><Card><small>本地拼装的实践回顾 · 非模型整理</small><p>{item.review.summary}</p><p>是否尝试：{item.review.attempted}；适用感受：{item.review.result}；下一步：{item.review.next}</p></Card>
        <Button onClick={() => go('practice', { id })}>查看完整实践与真实记录</Button>
        {item.sharing === 'published' && <small>这是你的自行标记，尚未获得知乎系统核验。</small>}
        <Field label="我的个人感想 · 默认私人" multiline value={item.privateDraft} onChange={event => editLocal({ privateDraft: event.target.value })}/>
        <Button onClick={() => { const persisted = editLocal({ privateNote: item.privateDraft }); setToast(persisted ? '私人手帐已保存' : '保存失败，输入仍保留。') }}>保存私人手帐</Button></>
      actions = footer(<Button primary onClick={() => {
        if (editLocal({ privateNote: item.privateDraft })) go('share', { id })
        else setToast('私人版本尚未保存，原输入仍保留。')
      }}>保存私人版本并预览公开草稿</Button>)
      break
    case 'window':
      contents = <SnowWindowEditor post={windowPost} update={saveWindowPost} storageError={windowStorageError}
        practices={notebook.practices.filter(practice => practice.review && (practice.journalStatus === 'ready' || !practice.journalStatus))}
        openPractice={id => go('share', { id })} openJournal={() => go('journal')}
        publish={() => {
          if (!windowPost.title.trim() || !windowPost.body.trim()) return
          if (!saveWindowPost(previous => ({ ...previous, published: true, publishedAt: new Date().toISOString() }))) {
            setToast('公开状态未能保存，请检查浏览器存储后重试。')
            return
          }
          go('window-public', {}, true)
        }}/>
      break
    case 'window-public':
      contents = <SnowWindowPublic post={windowPost} openJournal={() => go('journal')}
        edit={() => go('window', {}, true)}
        save={() => setToast(saveWindowPost(previous => ({ ...previous, savedAt: new Date().toISOString() })) ? '私人版本已保存到当前浏览器。' : '保存失败，请重试。')}
        unpublish={() => {
          if (!saveWindowPost(previous => ({ ...previous, published: false }))) { setToast('状态未保存，请重试。'); return }
          go('window', {}, true)
        }}/>
      break
    case 'share':
      if (item?.review) contents = <SharePage item={item} edit={editLocal} close={back} footer={children => <div className="wf-inline-footer">{footer(children)}</div>}/>
      break
  }
  const demoMenu = () => setSheet({ title: '演示入口', extra: <>
    <Button onClick={() => go('zhihu')}>模拟从知乎进入实践</Button>
    <Button onClick={() => { setSheet(null); legacy('chat') }}>演示看山采风</Button>
  </> })
  const chatMenu = () => setSheet({ title: '这次交流', extra: <>
    {canSaveQuestion && <Button onClick={() => {
      setSheet(null)
      setCandidate(questionText)
    }}>整理为我的问题</Button>}
    <Button disabled>重新生成上一条看山回复</Button>
    <small>当前对话接口暂未提供重新生成。</small>
    <Button onClick={() => setSheet(null)}>关闭菜单，继续聊天</Button>
  </> })
  const practiceError = remotePractices.error && <div role="alert">
    <p>{remotePractices.error}</p>
    {remotePractices.retry && <Button onClick={remotePractices.retry}>重试上次保存</Button>}
    <Button disabled={remotePractices.loading || Boolean(remotePractices.retry)} onClick={remotePractices.reload}>重新加载实践</Button>
  </div>
  return <main ref={pageRoot} className={`wireframe wf-page-${name}${name === 'home' ? ' wf-art-home' : ''}`}
    role={name === 'home' ? undefined : 'dialog'} aria-modal={name === 'home' ? undefined : true} aria-label={page.title || titles[name]}
    onKeyDown={event => {
      if (name === 'home' || event.key !== 'Tab' || sheet || event.target.closest('dialog')) return
      const controls = [...pageRoot.current.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),select:not(:disabled),summary')]
        .filter(element => element.getClientRects().length && element.tabIndex >= 0)
      const first = controls[0], last = controls.at(-1)
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }}>
    {name === 'chat' && <img className="wf-chat-scene" src={highfiAssets.scene} alt=""/>}
    <header className="wf-header">
      {pages.length > 1 && <button className="wf-nav" disabled={practiceLocked && name !== 'chat'} onClick={leave} aria-label={fromHome ? '返回雪屋' : '返回'}>
        <img src={'/assets/wireframe/' + (fromHome ? 'home' : 'back') + '.svg'} alt=""/>
      </button>}
      <h1>{page.title || titles[name]}</h1>
      {name === 'home' && <button className="wf-mode wf-demo-entry" onClick={demoMenu}>内容演示</button>}
      {name === 'chat' && <div className="wf-mode">{demoChat ? '本地模拟对话' : '服务端文字对话'}</div>}
      {['plan','practice','record','follow','adjust','review'].includes(name) && <div className="wf-mode">{PRACTICES_USE_MOCK ? '本地演示实践' : '服务端实践 · 草稿本地保存'}</div>}
      {['zhihu','done','entry','share'].includes(name) && <div className="wf-mode">本地草稿 / 内容演示</div>}
      {name === 'chat' && <button className="wf-more" onClick={chatMenu} aria-label="更多操作" aria-haspopup="dialog">···</button>}
    </header>
    <div className={'wf-body wf-body-' + name} ref={body} onScroll={event => {
      positions.current[scrollKey] = event.currentTarget.scrollTop
      if (name === 'chat') thread.setReadScrollTop?.(event.currentTarget.scrollTop)
    }}>
      {remotePractices.loading && ((name === 'bag' && myTab === '我的实践') || name === 'plan') && <p role="status">正在加载实践…</p>}
      {remotePractices.saving && <p role="status">正在保存实践…</p>}
      {!sheet && practiceError}
      <div style={{ display: 'contents' }} inert={practiceLocked ? '' : undefined}>
        {(storageError || practiceThread.storageError || remotePractices.storageError || toast) &&
          <p role={storageError || practiceThread.storageError || remotePractices.storageError ? 'alert' : 'status'}>{storageError || practiceThread.storageError || remotePractices.storageError ? '无法写入本地存储，输入仍留在页面；请检查浏览器存储后重试。' : toast}</p>}
        {id && !item && ['practice', 'plan', 'record', 'follow', 'adjust', 'review', 'done', 'entry', 'share'].includes(name)
          ? <p role="status">这次实践已不在当前列表。</p> : contents}
      </div>
    </div>
    <div style={{ display: 'contents' }} inert={practiceLocked ? '' : undefined}>{actions}</div>
    {busy && <span className="wf-sr" role="status">看山正在采风</span>}
    {sheet && <Sheet title={sheet.title} close={() => setSheet(null)}>
      {practiceError}
      <div style={{ display: 'contents' }} inert={practiceLocked ? '' : undefined}>
        {sheet.text && <p>{sheet.text}</p>}{sheet.extra}
        {sheet.action && <Button primary onClick={() => { setSheet(null); sheet.action() }}>{sheet.label || '确认'}</Button>}
      </div>
    </Sheet>}
    {voiceOpen && <Sheet title="语音输入" close={cancelVoice}>
      <p role="status">{voiceText || voiceStatus}</p>
      {voiceText && <p className="wf-muted">结束录音后，识别文字会填入聊天输入框，由你决定是否发送。</p>}
      <Button onClick={cancelVoice}>取消</Button>
      <Button primary onClick={finishVoice}>结束录音</Button>
    </Sheet>}
  </main>
}

function safeZhihu(value) {
  try {
    const url = new URL(value)
    if (url.origin === 'https://www.zhihu.com' && /^\/(?:question\/\d+\/answer|answer)\/\d+\/?$/.test(url.pathname)) return url.origin + url.pathname
  } catch {}
  return ''
}

function safeSourceUrl(value) {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && (url.hostname === 'zhihu.com' || url.hostname.endsWith('.zhihu.com'))) return url.href
  } catch {}
  return ''
}

function displayMessage(content, scoped) {
  return scoped && content.includes('\n\n用户补充：') ? content.split('\n\n用户补充：').slice(1).join('\n\n用户补充：') : content
}

function SourceLink({ source }) {
  if (source.url) return <a href={source.url} target="_blank" rel="noreferrer">查看原文 ↗</a>
  return source.demo ? <small>知乎来源示例</small> : null
}
