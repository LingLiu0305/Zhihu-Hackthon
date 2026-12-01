import { useCallback, useEffect, useRef, useState } from 'react'
import { useSnowhouse } from './state/store.jsx'
import { Action, Panel, FoxStatus } from './state/machine.js'
import * as api from './services/api.js'
import Scene from './components/Scene.jsx'
import ChatPanel from './components/ChatPanel.jsx'
import NotePanel from './components/NotePanel.jsx'
import BackpackPanel from './components/BackpackPanel.jsx'
import JournalPanel from './components/JournalPanel.jsx'

const ACTIVE_EXPLORE_KEY = 'kanshan-active-exploration-v1'
function readActiveExplore() {
 try { const value=JSON.parse(localStorage.getItem(ACTIVE_EXPLORE_KEY)||'null'); return value?.version===1&&value.goal&&typeof value.requestId==='string'?value:null } catch { return null }
}
function writeActiveExplore(value) {
 try { localStorage.setItem(ACTIVE_EXPLORE_KEY,JSON.stringify(value)) } catch {}
}

export default function App() {
 const { state, dispatch } = useSnowhouse(); const task = useRef(null); const generation = useRef(0); const restoreStarted = useRef(false)
 const [stage, setStage] = useState('idle'); const [goalDraft, setGoalDraft] = useState(null); const [error, setError] = useState(''); const [feedback, setFeedback] = useState(''); const [saving, setSaving] = useState(false)
 const cancel = () => { task.current?.abort(); task.current = null; generation.current++ }
 useEffect(() => {
  const abortOnLeave = () => task.current?.abort()
  window.addEventListener('pagehide', abortOnLeave)
  return () => { window.removeEventListener('pagehide', abortOnLeave); task.current?.abort() }
 }, [])
 useEffect(() => {
  let active=true
  api.getJournal().then(async journal => {
   if(!active)return
   dispatch({type:'LOAD_JOURNAL',journal})
   if(api.USE_MOCK||restoreStarted.current)return
   const pointer=readActiveExplore()
   if(!pointer)return
   restoreStarted.current=true
   const g=++generation.current,controller=new AbortController();task.current=controller
   setError('');setStage('exploring');setGoalDraft({goal:pointer.goal,tasks:{}});dispatch({type:Action.SET_GOAL,goal:pointer.goal});dispatch({type:'CLEAR_ROUND'});dispatch({type:Action.DEPART});dispatch({type:Action.OPEN_PANEL,panel:Panel.NOTE})
   try {
    let exploreId=pointer.exploreId
    if(!exploreId){const accepted=await api.postExplore({goal:pointer.goal,requestId:pointer.requestId});if(!active||g!==generation.current)return;exploreId=accepted.exploreId;writeActiveExplore({...pointer,exploreId})}
    dispatch({type:'SET_EXPLORE_ID',exploreId})
    const result=await api.pollStatus({exploreId,signal:controller.signal,onStep:n=>{if(g===generation.current){if(n.goal)dispatch({type:Action.SET_GOAL,goal:n.goal});dispatch({type:Action.UPDATE_NOTE,note:n})}}})
    if(!active||g!==generation.current)return
    dispatch({type:Action.RETURN,cards:result.cards});setStage('returned')
   }catch(e){if(active&&g===generation.current&&e.name!=='AbortError'){setError(`检索失败：${e.message}`);dispatch({type:Action.SET_ERROR,error:e.message});setStage('error')}}finally{if(g===generation.current)task.current=null}
  }).catch(e=>{if(active)setError(`手账读取失败：${e.message}`)})
  return()=>{active=false}
 }, [dispatch])
 const startGoal = useCallback(async ({question,link}) => { if (!question.trim() || stage==='goal-loading') return; cancel(); const g=++generation.current; setError(''); setStage('goal-loading'); try { const res=await api.postGoal({question:question.trim(),link}); if(g!==generation.current)return; setGoalDraft(res); setStage('goal-ready') } catch(e){if(g===generation.current){setError(`目标确认失败：${e.message}`);setStage('idle')}} },[stage])
 const explore = useCallback(async () => { if(!goalDraft||task.current)return; const g=++generation.current; const controller=new AbortController();task.current=controller; const requestId=crypto.randomUUID();const pointer={version:1,requestId,exploreId:null,goal:goalDraft.goal};if(!api.USE_MOCK)writeActiveExplore(pointer); setError('');setStage('exploring');dispatch({type:Action.SET_GOAL,goal:goalDraft.goal});dispatch({type:'CLEAR_ROUND'});dispatch({type:Action.DEPART});dispatch({type:Action.OPEN_PANEL,panel:Panel.NOTE}); try { const {exploreId}=await api.postExplore({goal:goalDraft.goal,requestId}); if(g!==generation.current)return; if(!api.USE_MOCK)writeActiveExplore({...pointer,exploreId}); dispatch({type:'SET_EXPLORE_ID',exploreId}); const result=await api.pollStatus({exploreId,signal:controller.signal,onStep:n=>{if(g===generation.current)dispatch({type:Action.UPDATE_NOTE,note:n})}});if(g!==generation.current)return;dispatch({type:Action.RETURN,cards:result.cards});setStage('returned') }catch(e){if(g===generation.current&&e.name!=='AbortError'){setError(`检索失败：${e.message}`);dispatch({type:Action.SET_ERROR,error:e.message});setStage('error')}}finally{if(g===generation.current)task.current=null} },[goalDraft,dispatch])
 const retry=()=>explore()
 const analyze=async text=>{if(!text.trim())return;setFeedback(text);setError('');setStage('analyzing');dispatch({type:'INVALIDATE_ANALYSIS'});const ids=state.selected.fox.filter(id=>state.cards.fox.some(c=>c.id===id));const userNotes=state.selected.user.map(id=>state.cards.user.find(c=>c.id===id)).filter(Boolean).map(c=>c.note?`${c.title}：${c.note}`:c.title);const feedbackWithCards=[text.trim(),...(userNotes.length?[`用户侧卡片补充：${userNotes.join('；')}`]:[])].join('\n');try{const res=await api.postExchange({exploreId:state.exploreId,feedback:feedbackWithCards,selectedCardIds:ids,goal:state.goal});dispatch({type:Action.SET_ANALYSIS,analysis:{text:res.analysis,suggestion:res.suggestion,reason:res.reason,usedCardIds:res.usedCardIds||[],demo:res.demo===true}});setStage('analyzed')}catch(e){setError(`分析失败：${e.message}`);setStage('returned')}}
 const save=async entry=>{if(saving)return;setSaving(true);setError('');try{await api.postJournal({entry});dispatch({type:Action.SAVE_JOURNAL,entry});setStage('saved')}catch(e){setError(`保存失败：${e.message}`)}finally{setSaving(false)}}
 const open=p=>dispatch({type:Action.OPEN_PANEL,panel:p}); const close=()=>dispatch({type:Action.CLOSE_PANEL}); const toggleCard=(side,id)=>{dispatch({type:Action.TOGGLE_CARD,side,id});dispatch({type:'INVALIDATE_ANALYSIS'});setStage('returned')}
 return <div className="stage"><div className="status-bar">{api.USE_MOCK?'模拟模式':'已连接后端（服务可能返回演示数据）'}{state.loading?' · 处理中':''}</div><Scene fox={state.fox} onOpen={open}/>
 {state.panel===Panel.CHAT&&<ChatPanel onClose={close} onConfirm={startGoal} loading={stage==='goal-loading'} goalDraft={goalDraft} onExplore={explore} error={error}/>}
 {state.panel===Panel.NOTE&&<NotePanel onClose={close} note={state.note} fox={state.fox} cards={state.cards} error={error} onRetry={retry} mock={api.USE_MOCK} feedback={feedback} onFeedback={setFeedback} onGoBackpack={()=>open(Panel.BACKPACK)}/>}
 {state.panel===Panel.BACKPACK&&<BackpackPanel onClose={close} fox={state.fox} cards={state.cards} selected={state.selected} analysis={stage==='analyzed'?state.analysis:null} loading={stage==='analyzing'} saving={saving} feedback={feedback} onFeedback={value=>{if(value!==feedback){setFeedback(value);dispatch({type:'INVALIDATE_ANALYSIS'});setStage('returned')}}} onToggle={toggleCard} onSubmit={analyze} onSave={save} error={error} goal={state.goal}/>}
 {state.panel===Panel.JOURNAL&&<JournalPanel onClose={close} journal={state.journal} onReset={()=>{cancel();try{localStorage.removeItem(ACTIVE_EXPLORE_KEY)}catch{};dispatch({type:Action.RESET});setStage('idle');setGoalDraft(null)}} mock={api.USE_MOCK}/>}
 </div>
}
