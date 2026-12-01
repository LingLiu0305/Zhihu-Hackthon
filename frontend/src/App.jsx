import { useCallback, useEffect, useRef, useState } from 'react'
import { useSnowhouse } from './state/store.jsx'
import { Action, Panel, FoxStatus } from './state/machine.js'
import * as api from './services/api.js'
import Scene from './components/Scene.jsx'
import ChatPanel from './components/ChatPanel.jsx'
import NotePanel from './components/NotePanel.jsx'
import BackpackPanel from './components/BackpackPanel.jsx'
import JournalPanel from './components/JournalPanel.jsx'

export default function App() {
 const { state, dispatch } = useSnowhouse(); const task = useRef(null); const generation = useRef(0); const analysisToken = useRef(0)
 const [stage, setStage] = useState('idle'); const [goalDraft, setGoalDraft] = useState(null); const [error, setError] = useState(''); const [feedback, setFeedback] = useState(''); const [saving, setSaving] = useState(false); const [analysisRevision, setAnalysisRevision] = useState(0); const [analysisFeedback, setAnalysisFeedback] = useState('')
 const cancel = () => { task.current?.abort(); task.current = null; generation.current++ }
 const invalidateAnalysis = () => { analysisToken.current++; setAnalysisRevision(value => value + 1); setAnalysisFeedback(''); dispatch({ type:'INVALIDATE_ANALYSIS' }); setStage(current => current === 'analyzing' || current === 'analyzed' ? 'returned' : current) }
 const updateFeedback = value => { if (value !== feedback) { setFeedback(value); invalidateAnalysis() } }
 useEffect(() => {
  const abortOnLeave = () => task.current?.abort()
  window.addEventListener('pagehide', abortOnLeave)
  return () => { window.removeEventListener('pagehide', abortOnLeave); task.current?.abort() }
 }, [])
 useEffect(() => { api.getJournal().then(journal => dispatch({ type:'LOAD_JOURNAL', journal })).catch(e=>setError(`手账读取失败：${e.message}`)) }, [dispatch])
 const startGoal = useCallback(async ({question,link}) => { if (!question.trim() || stage==='goal-loading') return; cancel(); invalidateAnalysis(); const g=++generation.current; setError(''); setStage('goal-loading'); try { const res=await api.postGoal({question:question.trim(),link}); if(g!==generation.current)return; setGoalDraft(res); setStage('goal-ready') } catch(e){if(g===generation.current){setError(`目标确认失败：${e.message}`);setStage('idle')}} },[stage])
 const explore = useCallback(async () => {
  // Keep a synchronous lock as well as the rendered loading state so two rapid
  // clicks cannot start duplicate explore requests before React rerenders.
  if (!goalDraft || stage === 'exploring' || task.current) return
  cancel()
  invalidateAnalysis()
  setAnalysisFeedback('')
  setFeedback('')
  const g = ++generation.current
  const controller = new AbortController()
  task.current = controller
  setError('')
  setStage('exploring')
  dispatch({ type: 'CLEAR_ROUND' })
  dispatch({ type: Action.SET_GOAL, goal: goalDraft.goal })
  dispatch({ type: Action.DEPART })
  // Give the request immediate, visible feedback; closing this panel does not abort it.
  dispatch({ type: Action.OPEN_PANEL, panel: Panel.NOTE })
  try {
   const { exploreId } = await api.postExplore({ goal: goalDraft.goal })
   if (g !== generation.current) return
   dispatch({ type: 'SET_EXPLORE_ID', exploreId })
   const result = await api.pollStatus({ exploreId, signal: controller.signal, onStep: n => {
    if (g === generation.current) dispatch({ type: Action.UPDATE_NOTE, note: n })
   } })
   if (g !== generation.current) return
   dispatch({ type: Action.RETURN, cards: result.cards, cardMode: result.cardMode })
   dispatch({ type: Action.UPDATE_NOTE, note: { cardsFound: result.cardsFound } })
   setStage('returned')
  } catch (e) {
   if (g === generation.current && e.name !== 'AbortError') {
    setError(`检索失败：${e.message}`)
    dispatch({ type: Action.UPDATE_NOTE, note: { status: 'error', currentTask: e.message } })
    dispatch({ type: Action.SET_ERROR, error: e.message })
    setStage('error')
   }
  } finally {
   if (g === generation.current) task.current = null
  }
 }, [goalDraft, stage, dispatch])
 const retry=()=>explore()
 const analyze=async text=>{if(!text.trim())return;const token=++analysisToken.current;setFeedback(text);setError('');setAnalysisFeedback('');setAnalysisRevision(value=>value+1);setStage('analyzing');dispatch({type:'INVALIDATE_ANALYSIS'});const ids=state.selected.fox.filter(id=>state.cards.fox.some(c=>c.id===id));const userNotes=state.selected.user.map(id=>state.cards.user.find(c=>c.id===id)).filter(Boolean).map(c=>c.note?`${c.title}：${c.note}`:c.title);const feedbackWithCards=[text.trim(),...(userNotes.length?[`用户侧卡片补充：${userNotes.join('；')}`]:[])].join('\n');try{const res=await api.postExchange({exploreId:state.exploreId,feedback:feedbackWithCards,selectedCardIds:ids,goal:state.goal});if(token!==analysisToken.current)return;setAnalysisFeedback(feedbackWithCards);dispatch({type:Action.SET_ANALYSIS,analysis:{text:res.analysis,suggestion:res.suggestion,reason:res.reason}});setStage('analyzed')}catch(e){if(token===analysisToken.current){setError(`分析失败：${e.message}`);setStage('returned')}}}
 const save=async entry=>{if(saving||!entry.next?.trim())return false;setSaving(true);setError('');try{await api.postJournal({entry});dispatch({type:Action.SAVE_JOURNAL,entry});setStage('saved');return true}catch(e){setError(`保存失败：${e.message}`);return false}finally{setSaving(false)}}
 const open=p=>dispatch({type:Action.OPEN_PANEL,panel:p}); const close=()=>dispatch({type:Action.CLOSE_PANEL}); const toggleCard=(side,id)=>{invalidateAnalysis();dispatch({type:Action.TOGGLE_CARD,side,id})}
 return <div className="stage"><div className="status-bar">{api.USE_MOCK?'模拟模式':'已连接后端（服务可能返回演示数据）'}{state.loading?' · 处理中':''}</div><Scene fox={state.fox} onOpen={open}/>
 {state.panel===Panel.CHAT&&<ChatPanel onClose={close} onConfirm={startGoal} loading={stage==='goal-loading'} exploring={stage==='exploring'} goalDraft={goalDraft} onExplore={explore} error={error}/>}
 {state.panel===Panel.NOTE&&<NotePanel cardMode={state.cardMode} onClose={close} note={state.note} fox={state.fox} error={error} onRetry={retry} mock={api.USE_MOCK} feedback={feedback} onFeedback={updateFeedback} goal={state.goal} onGoBackpack={()=>open(Panel.BACKPACK)}/>}
 {state.panel===Panel.BACKPACK&&<BackpackPanel cardMode={state.cardMode} onClose={close} fox={state.fox} cards={state.cards} selected={state.selected} analysis={stage==='analyzed'?state.analysis:null} analysisRevision={analysisRevision} analysisFeedback={analysisFeedback} loading={stage==='analyzing'} saving={saving} feedback={feedback} onFeedback={updateFeedback} onToggle={toggleCard} onSubmit={analyze} onSave={save} error={error} goal={state.goal}/>}
 {state.panel===Panel.JOURNAL&&<JournalPanel onClose={close} journal={state.journal} onReset={()=>{cancel();invalidateAnalysis();dispatch({type:Action.RESET});setStage('idle');setGoalDraft(null);setFeedback('')}} mock={api.USE_MOCK}/>}
 </div>
}
