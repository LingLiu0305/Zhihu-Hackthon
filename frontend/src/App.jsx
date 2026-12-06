import { useCallback, useEffect, useRef, useState } from 'react'
import { useSnowhouse } from './state/store.jsx'
import { Action, Panel } from './state/machine.js'
import { useConversation } from './state/useConversation.js'
import * as api from './services/api.js'
import Scene from './components/Scene.jsx'
import ChatPanel from './components/ChatPanel.jsx'
import ConversationPanel from './components/ConversationPanelRemote.jsx'
import ConversationInput from './components/ConversationInput.jsx'
import NotePanel from './components/NotePanel.jsx'
import BackpackPanel from './components/BackpackPanel.jsx'
import JournalPanel from './components/JournalPanel.jsx'
import WindowPanel from './components/WindowPanel.jsx'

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
  const [view, setView] = useState('home')
  const [bagTab, setBagTab] = useState('questions')
  const [selectedJournal, setSelectedJournal] = useState(null)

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

  const backToHome = () => { setView('home'); setSelectedJournal(null) }
  const openJournal = entry => { setSelectedJournal(entry); setView('journal-detail') }
  const resetAndHome = () => { cancel(); invalidateAnalysis(); try { localStorage.removeItem(ACTIVE_EXPLORE_KEY) } catch {} dispatch({ type: Action.RESET }); setStage('idle'); setGoalDraft(null); setFeedback(''); backToHome() }

  return <div className="stage">
    {view === 'home' && <><Scene fox={state.fox} onOpen={openFromScene}/>{state.panel === Panel.NONE && <><a className="prototype-preview-link" href="/prototype.html">查看低保真全流程预览</a><div className="home-composer"><ConversationInput inputId="home-conversation-draft" value={conversation.state.conversation.draft} onChange={conversation.setDraft} onSend={sendHomeDraft} sending={['sending', 'confirming'].includes(conversation.state.conversationStatus.status)}/></div></>}</>}
    {view === 'chat' && <ConversationPanel open onClose={backToHome} {...conversation}/>}
    {view === 'backpack' && <section className="flow-page"><FlowHeader title="双背包" onBack={backToHome}/><div className="flow-content"><div className="tab-row"><button className={bagTab==='questions'?'active':''} onClick={()=>setBagTab('questions')}>我的问题</button><button className={bagTab==='practice'?'active':''} onClick={()=>setBagTab('practice')}>我的实践</button></div><p className="flow-hint">{api.USE_MOCK ? '当前为浏览器演示数据。问题与实践历史 API 尚未接入。' : '问题与实践历史 API 尚未接入；本轮探索和手帐仍使用真实后端接口。'}</p>{bagTab==='questions' ? <><article className="flow-card"><small>本轮探索 · {state.fox === 'exploring' ? '进行中' : '最近记录'}</small><h2>{state.goal?.question || '从一个想解决的问题开始'}</h2><p>{state.goal?.intent || '确认目标后，看山会根据知乎内容整理可参考的经验。'}</p><button className="btn" onClick={()=>open(Panel.EXPLORE)}>开始探索</button></article>{state.cards.fox.map(card=><article className="flow-card" key={card.id}><small>本轮发现 {card.demo?'· 演示':'· 知乎经验'}</small><h3>{card.title}</h3><p>{card.summary}</p>{card.sourceUrl&&<a href={card.sourceUrl} target="_blank" rel="noreferrer">查看知乎原文</a>}</article>)}</> : <><article className="flow-card"><h2>我的实践</h2><p>开始一个实践会从当前目标和建议创建；实践列表持久化接口尚未接入。</p><button className="btn" onClick={()=>open(Panel.BACKPACK)}>查看本轮建议</button></article>{state.journal.length>0&&<article className="flow-card"><small>已保存的手帐记录</small><p>{state.journal.length} 条记录</p><button className="btn btn--ghost" onClick={()=>setView('journal')}>打开手帐</button></article>}</>}</div></section>}
    {view === 'journal' && <section className="flow-page"><FlowHeader title="我的手帐" onBack={backToHome}/><div className="flow-content"><p className="flow-hint">{api.USE_MOCK?'浏览器演示记录':'由当前匿名会话的服务端接口读取'}</p>{state.journal.length===0?<article className="flow-card"><h2>还没有保存的记录</h2><p>完成一次探索与反馈后，可以把下一步保存到手帐。</p><button className="btn" onClick={()=>{backToHome();open(Panel.EXPLORE)}}>开始一次探索</button></article>:state.journal.map((entry,index)=><button className="flow-card flow-card-button" key={`${entry.time}-${index}`} onClick={()=>openJournal(entry)}><small>{entry.time ? new Date(entry.time).toLocaleDateString('zh-CN') : '已保存'}</small><h2>{entry.goal||'一次实践记录'}</h2><p>{entry.next}</p><span>查看记录　›</span></button>)}</div></section>}
    {view === 'journal-detail' && selectedJournal && <section className="flow-page"><FlowHeader title="手帐详情" onBack={()=>setView('journal')}/><div className="flow-content"><article className="flow-card"><small>目标</small><h2>{selectedJournal.goal}</h2><p><b>我试过</b><br/>{selectedJournal.tried}</p><p><b>看山的分析</b><br/>{selectedJournal.analysis}</p><p><b>下一步</b><br/>{selectedJournal.next}</p><small>{selectedJournal.time}</small></article><p className="flow-hint">发布、匿名和公开状态接口尚未接入；此记录保持私人。</p></div></section>}
    {view === 'home' && <ConversationPanel open={state.panel === Panel.CHAT} onClose={close} {...conversation}/>}
    {state.panel === Panel.EXPLORE && <ChatPanel onClose={close} onConfirm={startGoal} loading={stage === 'goal-loading'} exploring={stage === 'exploring'} goalDraft={goalDraft} onExplore={explore} error={error}/>}
    {state.panel === Panel.WINDOW && <WindowPanel onClose={close}/>}
    {state.panel === Panel.NOTE && <NotePanel cardMode={state.cardMode} onClose={close} note={state.note} fox={state.fox} cards={state.cards} error={error} onRetry={retry} mock={api.USE_MOCK} feedback={feedback} onFeedback={updateFeedback} goal={state.goal} onGoBackpack={() => open(Panel.BACKPACK)}/>}
    {state.panel === Panel.BACKPACK && <BackpackPanel cardMode={state.cardMode} onClose={close} fox={state.fox} cards={state.cards} selected={state.selected} onOpenExplore={() => open(Panel.EXPLORE)} analysis={stage === 'analyzed' ? state.analysis : null} analysisRevision={analysisRevision} analysisFeedback={analysisFeedback} loading={stage === 'analyzing'} saving={saving} feedback={feedback} onFeedback={updateFeedback} onToggle={toggleCard} onSubmit={analyze} onSave={save} error={error} goal={state.goal}/>}
    {state.panel === Panel.JOURNAL && <JournalPanel onClose={close} journal={state.journal} onReset={resetAndHome} mock={api.USE_MOCK}/>}
  </div>
}

function FlowHeader({title,onBack}) { return <header className="flow-header"><button className="conversation-nav-button" onClick={onBack} aria-label="返回">‹</button><h1>{title}</h1><span/></header> }
