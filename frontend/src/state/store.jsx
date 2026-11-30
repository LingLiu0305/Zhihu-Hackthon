// src/state/store.jsx
// 把状态机包成 Context，全局共享。组件用 useSnowhouse() 读 state 和 dispatch。
import { createContext, useContext, useReducer } from 'react'
import { reducer, initialState } from './machine.js'

const SnowhouseContext = createContext(null)

export function SnowhouseProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState)
  return (
    <SnowhouseContext.Provider value={{ state, dispatch }}>
      {children}
    </SnowhouseContext.Provider>
  )
}

export function useSnowhouse() {
  const ctx = useContext(SnowhouseContext)
  if (!ctx) throw new Error('useSnowhouse 必须在 SnowhouseProvider 内使用')
  return ctx
}
