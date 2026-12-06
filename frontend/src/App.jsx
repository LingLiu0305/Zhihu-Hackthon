import { useCallback, useEffect, useRef, useState } from 'react'
import { useSnowhouse } from './state/store.jsx'
import { Action, Panel } from './state/machine.js'
import { useConversation } from './state/useConversation.js'
import * as api from './services/api.js'
import { listChatPracticeJournal } from './services/conversation.js'
import Scene from './components/Scene.jsx'
import ChatPanel from './components/ChatPanel.jsx'
import ConversationPanel from './components/ConversationPanelRemote.jsx'
import ConversationInput from './components/ConversationInput.jsx'
import NotePanel from './components/NotePanel.jsx'
import BackpackPanel from './components/BackpackPanel.jsx'
import JournalPanel from './components/JournalPanel.jsx'
import WindowPanel from './components/WindowPanel.jsx'
import PracticeSources from './components/PracticeSources.jsx'
import { ChatPracticeDetail, ChatPracticeList, ChatPracticeStart } from './components/ChatPractice.jsx'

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
  try { localStorage.setItem(ACTIVE_EXPLORE_KEY, JSON.stringify(value)) } catch {}
}

export default function App() {
  const { state, dispatch } = useSnowhouse()
  const conversation = useConversation()
  const task = useRef(null)
  const generation = useRef(0)
  const restoreStarted = useRef(false)
  const analysisToken = useRef(0)
  const sendHomeDraftAfterRestore = useRef(false)
  const [stage, setStage] = useState('idle')
  const [goalDraft, setGoalDraft] = useState(null)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [saving, setSaving] = useState(false)
  const [analysisRevision, setAnalysisRevision] = useState(0)
  const [analysisFeedback, setAnalysisFeedback] = useState('')
  const [practiceId, setPracticeId] = useState(() => new URLSearchParams(window.location.search).get('practice'))
  const [view, setView] = useState(practiceId ? 'practice-detail' : 'home')
  const [practiceDraft, setPracticeDraft] = useState(null)
  const [selectedPractice, setSelectedPractice] = useState(null)
  const [bagTab, setBagTab] = useState('questions')
  const [selectedJournal, setSelectedJournal] = useState(null)
  const [practiceJournal, setPracticeJournal] = useState([])
  const [practiceJournalError, setPracticeJournalError] = useState('')
  const journalEntries = [...practiceJournal, ...state.journal.filter(entry => !entry.practiceId)]
    .sort((a, b) => (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0))

  useEffect(() => {
    if (view !== 'journal') return
    const controller = new AbortController()
    listChatPracticeJournal(controller.signal).then(entries => {
      setPracticeJournal(entries)
      setPracticeJournalError('')
    }).catch(error => {
      if (!controller.signal.aborted) setPracticeJournalError(error.message)
    })
    return () => controller.abort()
  }, [view])

  const cancel = () => { task.current?.abort(); task.current = null; generation.current++ }
  const invalidateAnalysis = () => {
    analysisToken.current++
    setAnalysisRevision(value => value + 1)
    setAnalysisFeedback('')
    dispatch({ type: 'INVALIDATE_ANALYSIS' })
    setStage(current => current === 'analyzing' || current === 'analyzed' ? 'returned' : current)
  }
  const updateFeedback = value => {
    if (value !== feedback) { setFeedback(value); invalidateAnalysis() }
  }

  useEffect(() => {
    const abortOnLeave = () => task.current?.abort()
    window.addEventListener('pagehide', abortOnLeave)
    return () => { window.removeEventListener('pagehide', abortOnLeave); task.current?.abort() }
  }, [])

  useEffect(() => {
    let active = true
    api.getJournal().then(async journal => {
      if (!active) return
      dispatch({ type: 'LOAD_JOURNAL', journal })
      if (api.USE_MOCK || restoreStarted.current) return
      const pointer = readActiveExplore()
      if (!pointer) return
      restoreStarted.current = true
      const generationId = ++generation.current
      const controller = new AbortController()
      task.current = controller
      setError('')
      setStage('exploring')
      setGoalDraft({ goal: pointer.goal, tasks: {} })
      dispatch({ type: Action.SET_GOAL, goal: pointer.goal })
      dispatch({ type: 'CLEAR_ROUND' })
      dispatch({ type: Action.DEPART })
      dispatch({ type: Action.OPEN_PANEL, panel: Panel.NOTE })
      try {
        let exploreId = pointer.exploreId
        if (!exploreId) {
          const accepted = await api.postExplore({ goal: pointer.goal, requestId: pointer.requestId })
          if (!active || generationId !== generation.current) return
          exploreId = accepted.exploreId
          writeActiveExplore({ ...pointer, exploreId })
        }
        dispatch({ type: 'SET_EXPLORE_ID', exploreId })
        const result = await api.pollStatus({ exploreId, signal: controller.signal, onStep: note => {
          if (generationId === generation.current) {
            if (note.goal) dispatch({ type: Action.SET_GOAL, goal: note.goal })
            dispatch({ type: Action.UPDATE_NOTE, note })
          }
        } })
        if (!active || generationId !== generation.current) return
        dispatch({ type: Action.RETURN, cards: result.cards, cardMode: result.cardMode })
        dispatch({ type: Action.UPDATE_NOTE, note: { cardsFound: result.cardsFound } })
        setStage('returned')
      } catch (e) {
        if (active && generationId === generation.current && e.name !== 'AbortError') {
          setError(`检索失败：${e.message}`)
          dispatch({ type: Action.SET_ERROR, error: e.message })
          setStage('error')
        }
      } finally {
        if (generationId === generation.current) task.current = null
      }
    }).catch(e => { if (active) setError(`手账读取失败：${e.message}`) })
    return () => { active = false }
  }, [dispatch])

  const startGoal = useCallback(async ({ question, link }) => {
    if (!question.trim() || stage === 'goal-loading') return
    cancel()
    invalidateAnalysis()
    const generationId = ++generation.current
    setError('')
    setStage('goal-loading')
    try {
      const result = await api.postGoal({ question: question.trim(), link })
      if (generationId !== generation.current) return
      setGoalDraft(result)
      setStage('goal-ready')
    } catch (e) {
      if (generationId === generation.current) { setError(`目标确认失败：${e.message}`); setStage('idle') }
    }
  }, [stage])

  const explore = useCallback(async () => {
    if (!goalDraft || stage === 'exploring' || task.current) return
    invalidateAnalysis()
    setAnalysisFeedback('')
    setFeedback('')
    const generationId = ++generation.current
    const controller = new AbortController()
    task.current = controller
    const requestId = crypto.randomUUID()
    const pointer = { version: 1, requestId, exploreId: null, goal: goalDraft.goal }
    if (!api.USE_MOCK) writeActiveExplore(pointer)
    setError('')
    setStage('exploring')
    dispatch({ type: 'CLEAR_ROUND' })
    dispatch({ type: Action.SET_GOAL, goal: goalDraft.goal })
    dispatch({ type: Action.DEPART })
    dispatch({ type: Action.OPEN_PANEL, panel: Panel.NOTE })
    try {
      const { exploreId } = await api.postExplore({ goal: goalDraft.goal, requestId })
      if (generationId !== generation.current) return
      if (!api.USE_MOCK) writeActiveExplore({ ...pointer, exploreId })
      dispatch({ type: 'SET_EXPLORE_ID', exploreId })
      const result = await api.pollStatus({ exploreId, signal: controller.signal, onStep: note => {
        if (generationId === generation.current) dispatch({ type: Action.UPDATE_NOTE, note })
      } })
      if (generationId !== generation.current) return
      dispatch({ type: Action.RETURN, cards: result.cards, cardMode: result.cardMode })
      dispatch({ type: Action.UPDATE_NOTE, note: { cardsFound: result.cardsFound } })
      setStage('returned')
    } catch (e) {
      if (generationId === generation.current && e.name !== 'AbortError') {
        setError(`检索失败：${e.message}`)
        dispatch({ type: Action.SET_ERROR, error: e.message })
        setStage('error')
      }
    } finally {
      if (generationId === generation.current) task.current = null
    }
  }, [goalDraft, stage, dispatch])

  const analyze = async text => {
    if (!text.trim()) return
    const token = ++analysisToken.current
    setFeedback(text)
    setError('')
    setAnalysisFeedback('')
    setAnalysisRevision(value => value + 1)
    setStage('analyzing')
    dispatch({ type: 'INVALIDATE_ANALYSIS' })
    const ids = state.selected.fox.filter(id => state.cards.fox.some(card => card.id === id))
    const userNotes = state.selected.user.map(id => state.cards.user.find(card => card.id === id)).filter(Boolean).map(card => card.note ? `${card.title}：${card.note}` : card.title)
    const feedbackWithCards = [text.trim(), ...(userNotes.length ? [`用户侧卡片补充：${userNotes.join('；')}`] : [])].join('\n')
    try {
      const result = await api.postExchange({ exploreId: state.exploreId, feedback: feedbackWithCards, selectedCardIds: ids, goal: state.goal })
      if (token !== analysisToken.current) return
      setAnalysisFeedback(feedbackWithCards)
      dispatch({ type: Action.SET_ANALYSIS, analysis: { text: result.analysis, suggestion: result.suggestion, reason: result.reason, usedCardIds: result.usedCardIds || [], demo: result.demo === true } })
      setStage('analyzed')
    } catch (e) {
      if (token === analysisToken.current) { setError(`分析失败：${e.message}`); setStage('returned') }
    }
  }

  const save = async entry => {
    if (saving || !entry.next?.trim()) return false
    setSaving(true)
    setError('')
    try {
      await api.postJournal({ entry })
      dispatch({ type: Action.SAVE_JOURNAL, entry })
      setStage('saved')
      return true
    } catch (e) {
      setError(`保存失败：${e.message}`)
      return false
    } finally { setSaving(false) }
  }

  const retry = () => explore()
  useEffect(() => {
    if (state.panel === Panel.CHAT && conversation.state.conversationStatus.status === 'idle') conversation.openConversation()
  }, [state.panel, conversation.state.conversationStatus.status, conversation.openConversation])

  useEffect(() => {
    if (!sendHomeDraftAfterRestore.current || state.panel !== Panel.CHAT) return
    const status = conversation.state.conversationStatus.status
    if (status === 'ready') {
      sendHomeDraftAfterRestore.current = false
      conversation.send()
    } else if (status === 'restore_error') {
      sendHomeDraftAfterRestore.current = false
    }
  }, [state.panel, conversation.state.conversationStatus.status, conversation.send])

  const open = panel => dispatch({ type: Action.OPEN_PANEL, panel })
  const close = () => dispatch({ type: Action.CLOSE_PANEL })
  const openChatView = () => {
    setView('chat')
    if (conversation.state.conversationStatus.status === 'idle') conversation.openConversation()
  }
  const openFromScene = panel => {
    if (panel === Panel.CHAT) openChatView()
    else if (panel === Panel.BACKPACK) setView('backpack')
    else if (panel === Panel.JOURNAL) setView('journal')
    else open(panel)
  }
  const sendHomeDraft = () => {
    const status = conversation.state.conversationStatus.status
    if (status === 'ready') {
      dispatch({ type: Action.OPEN_PANEL, panel: Panel.CHAT })
      conversation.send()
      return
    }
    if (status === 'idle') sendHomeDraftAfterRestore.current = true
    dispatch({ type: Action.OPEN_PANEL, panel: Panel.CHAT })
  }
  const toggleCard = (side, id) => { invalidateAnalysis(); dispatch({ type: Action.TOGGLE_CARD, side, id }) }

  const preparePractice = (conversationId, message) => {
    if (!conversationId) return
    const { plan } = message
    const firstStep = plan.sections[0].steps[0]
    setPracticeDraft({
      returnView: view,
      input: {
        conversationId, messageId: message.messageId, title: plan.title, timing: plan.timing,
        firstAction: [firstStep.label, firstStep.detail].filter(Boolean).join('：').slice(0, 300),
      },
    })
    setView('practice-start')
  }
  const prepareNextPractice = entry => {
    setPracticeDraft({
      returnView: 'journal-detail',
      round: (entry.round || 1) + 1,
      input: { previousPracticeId: entry.practiceId, title: entry.goal, firstAction: entry.next },
    })
    setView('practice-start')
  }
  const openPractice = practice => {
    const url = new URL(window.location.href)
    url.searchParams.set('practice', practice.id)
    window.history.replaceState(window.history.state, '', url)
    close()
    setPracticeDraft(null)
    setSelectedPractice(practice)
    setPracticeId(practice.id)
    setView('practice-detail')
  }
  const openPractices = () => {
    const url = new URL(window.location.href)
    url.searchParams.delete('practice')
    window.history.replaceState(window.history.state, '', url)
    setPracticeId(null)
    setSelectedPractice(null)
    setBagTab('practice')
    setView('backpack')
  }

  const backToHome = () => { setView('home'); setSelectedJournal(null) }
  const openJournal = entry => { setSelectedJournal(entry); setView('journal-detail') }
  const openSavedPracticeJournal = entry => {
    const url = new URL(window.location.href)
    url.searchParams.delete('practice')
    window.history.replaceState(window.history.state, '', url)
    setPracticeId(null)
    setSelectedPractice(null)
    setPracticeJournal(entries => [entry, ...entries.filter(previous => previous.practiceId !== entry.practiceId)])
    openJournal(entry)
  }
  const resetAndHome = () => { cancel(); invalidateAnalysis(); try { localStorage.removeItem(ACTIVE_EXPLORE_KEY) } catch {} dispatch({ type: Action.RESET }); setStage('idle'); setGoalDraft(null); setFeedback(''); backToHome() }

  return <div className="stage">
    {view === 'home' && <><Scene fox={state.fox} onOpen={openFromScene}/>{state.panel === Panel.NONE && <><a className="prototype-preview-link" href="/prototype.html">查看低保真全流程预览</a><div className="home-composer"><ConversationInput inputId="home-conversation-draft" value={conversation.state.conversation.draft} onChange={conversation.setDraft} onSend={sendHomeDraft} sending={['sending', 'confirming'].includes(conversation.state.conversationStatus.status)}/></div></>}</>}
    {view === 'chat' && <ConversationPanel open onClose={backToHome} onStartPractice={preparePractice} {...conversation}/>}
    {view === 'backpack' && <section className="flow-page"><FlowHeader title="双背包" onBack={backToHome}/><div className="flow-content"><div className="tab-row"><button className={bagTab==='questions'?'active':''} onClick={()=>setBagTab('questions')}>我的问题</button><button className={bagTab==='practice'?'active':''} onClick={()=>setBagTab('practice')}>我的实践</button></div>{bagTab==='questions' ? <><p className="flow-hint">{api.USE_MOCK ? '当前为浏览器演示数据。问题历史 API 尚未接入。' : '本轮探索和手帐使用真实后端接口。'}</p><article className="flow-card"><small>本轮探索 · {state.fox === 'exploring' ? '进行中' : '最近记录'}</small><h2>{state.goal?.question || '从一个想解决的问题开始'}</h2><p>{state.goal?.intent || '确认目标后，看山会根据知乎内容整理可参考的经验。'}</p><button className="btn" onClick={()=>open(Panel.EXPLORE)}>开始探索</button></article>{state.cards.fox.map(card=><article className="flow-card" key={card.id}><small>本轮发现 {card.demo?'· 演示':'· 知乎经验'}</small><h3>{card.title}</h3><p>{card.summary}</p>{card.sourceUrl&&<a href={card.sourceUrl} target="_blank" rel="noreferrer">查看知乎原文</a>}</article>)}</> : <><ChatPracticeList onOpen={openPractice}/><article className="flow-card"><button className="btn btn--ghost" onClick={()=>open(Panel.BACKPACK)}>查看本轮探索建议</button></article>{state.journal.length>0&&<article className="flow-card"><small>已保存的手帐记录</small><p>{state.journal.length} 条记录</p><button className="btn btn--ghost" onClick={()=>setView('journal')}>打开手帐</button></article>}</>}</div></section>}
    {view === 'practice-start' && practiceDraft && <section className="flow-page">
      <FlowHeader title={practiceDraft.round ? `开始第 ${practiceDraft.round} 轮` : "开始实践"} onBack={() => { setView(practiceDraft.returnView); setPracticeDraft(null) }}/>
      <div className="flow-content"><ChatPracticeStart draft={practiceDraft.input} onStarted={openPractice}/></div>
    </section>}
    {view === 'practice-detail' && practiceId && <section className="flow-page">
      <FlowHeader title="实践详情" onBack={openPractices}/>
      <div className="flow-content"><ChatPracticeDetail key={practiceId} id={practiceId} initialPractice={selectedPractice} onJournalSaved={openSavedPracticeJournal}/></div>
    </section>}
    {view === 'journal' && <section className="flow-page"><FlowHeader title="我的手帐" onBack={backToHome}/><div className="flow-content"><p className="flow-hint">仅自己可见</p>{practiceJournalError && <p className="flow-hint" role="status">实践手帐读取失败：{practiceJournalError}</p>}{journalEntries.length===0?<article className="flow-card"><h2>还没有保存的记录</h2><p>完成一次探索与反馈后，可以把下一步保存到手帐。</p><button className="btn" onClick={()=>{backToHome();open(Panel.EXPLORE)}}>开始一次探索</button></article>:journalEntries.map((entry,index)=><button className="flow-card flow-card-button" key={`${entry.time}-${index}`} onClick={()=>openJournal(entry)}><small>{entry.practiceId && `第 ${entry.round || 1} 轮 · `}{entry.time ? new Date(entry.time).toLocaleDateString('zh-CN') : '已保存'}</small><h2>{entry.goal||'一次实践记录'}</h2><p>{entry.next}</p><span>查看记录　›</span></button>)}</div></section>}
    {view === 'journal-detail' && selectedJournal && <section className="flow-page"><FlowHeader title="手帐详情" onBack={()=>setView('journal')}/><div className="flow-content"><article className="flow-card"><small>{selectedJournal.practiceId ? `第 ${selectedJournal.round || 1} 轮` : '目标'}</small><h2>{selectedJournal.goal}</h2>{selectedJournal.firstAction && <p><b>这次先做</b><br/>{selectedJournal.firstAction}</p>}<p><b>我试过</b><br/>{selectedJournal.tried}</p><p><b>看山的分析</b><br/>{selectedJournal.analysis}</p><p><b>下一步</b><br/>{selectedJournal.next}</p><PracticeSources sources={selectedJournal.sources}/><small>{selectedJournal.time}</small></article>{selectedJournal.practiceId && <button type="button" className="btn" onClick={() => prepareNextPractice(selectedJournal)}>按这个调整再试一次</button>}<p className="flow-hint">仅自己可见</p></div></section>}
    {view === 'home' && <ConversationPanel open={state.panel === Panel.CHAT} onClose={close} onStartPractice={preparePractice} {...conversation}/>}
    {state.panel === Panel.EXPLORE && <ChatPanel onClose={close} onConfirm={startGoal} loading={stage === 'goal-loading'} exploring={stage === 'exploring'} goalDraft={goalDraft} onExplore={explore} error={error}/>}
    {state.panel === Panel.WINDOW && <WindowPanel onClose={close}/>}
    {state.panel === Panel.NOTE && <NotePanel cardMode={state.cardMode} onClose={close} note={state.note} fox={state.fox} cards={state.cards} error={error} onRetry={retry} mock={api.USE_MOCK} feedback={feedback} onFeedback={updateFeedback} goal={state.goal} onGoBackpack={() => open(Panel.BACKPACK)}/>}
    {state.panel === Panel.BACKPACK && <BackpackPanel cardMode={state.cardMode} onClose={close} fox={state.fox} cards={state.cards} selected={state.selected} onOpenExplore={() => open(Panel.EXPLORE)} analysis={stage === 'analyzed' ? state.analysis : null} analysisRevision={analysisRevision} analysisFeedback={analysisFeedback} loading={stage === 'analyzing'} saving={saving} feedback={feedback} onFeedback={updateFeedback} onToggle={toggleCard} onSubmit={analyze} onSave={save} error={error} goal={state.goal}/>}
    {state.panel === Panel.JOURNAL && <JournalPanel onClose={close} journal={state.journal} onReset={resetAndHome} mock={api.USE_MOCK}/>}
  </div>
}

function FlowHeader({title,onBack}) { return <header className="flow-header"><button className="conversation-nav-button" onClick={onBack} aria-label="返回">‹</button><h1>{title}</h1><span/></header> }
