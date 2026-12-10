export const FoxStatus = { IDLE: 'idle', DEPARTING: 'departing', EXPLORING: 'exploring', RETURNED: 'returned', EXCHANGING: 'exchanging', SAVED: 'saved', ERROR: 'error' }
export const Panel = { NONE: null, CHAT: 'chat', NOTE: 'note', BACKPACK: 'backpack', JOURNAL: 'journal', WINDOW: 'window', EXPLORE: 'explore' }
export const Action = { OPEN_PANEL: 'OPEN_PANEL', CLOSE_PANEL: 'CLOSE_PANEL', SET_GOAL: 'SET_GOAL', DEPART: 'DEPART', UPDATE_NOTE: 'UPDATE_NOTE', RETURN: 'RETURN', TOGGLE_CARD: 'TOGGLE_CARD', SET_ANALYSIS: 'SET_ANALYSIS', SAVE_JOURNAL: 'SAVE_JOURNAL', SET_LOADING: 'SET_LOADING', SET_ERROR: 'SET_ERROR', RESET: 'RESET' }
export const initialState = { fox: FoxStatus.IDLE, panel: null, goal: null, exploreId: null, note: null, cardMode: null, cards: { user: [], fox: [] }, selected: { user: [], fox: [] }, analysis: null, journal: [], error: null, loading: false }

export function reducer(state, action) {
  switch (action.type) {
    case Action.OPEN_PANEL: return { ...state, panel: action.panel }
    case Action.CLOSE_PANEL: return { ...state, panel: null }
    case Action.SET_GOAL: return { ...state, goal: action.goal }
    case 'SET_EXPLORE_ID': return { ...state, exploreId: action.exploreId }
    case 'CLEAR_ROUND': return { ...state, cardMode: null, cards: { user: [], fox: [] }, selected: { user: [], fox: [] }, analysis: null, note: null, error: null, fox: FoxStatus.IDLE }
    case 'INVALIDATE_ANALYSIS': return { ...state, analysis: null }
    case 'LOAD_JOURNAL': return { ...state, journal: action.journal }
    case Action.DEPART: return { ...state, fox: FoxStatus.EXPLORING, cardMode: null, error: null, note: { status: 'exploring', location: '准备出发', currentTask: '正在整理', cardsFound: null } }
    case Action.UPDATE_NOTE: return { ...state, note: { ...state.note, ...action.note } }
    case Action.RETURN: return { ...state, fox: FoxStatus.RETURNED, cardMode: action.cardMode ?? null, cards: action.cards || { user: [], fox: [] }, note: { ...state.note, status: 'returned' } }
    case Action.TOGGLE_CARD: {
      const values = state.selected[action.side]
      const next = values.includes(action.id) ? values.filter(id => id !== action.id) : [...values, action.id]
      return { ...state, selected: { ...state.selected, [action.side]: next }, analysis: null }
    }
    case Action.SET_ANALYSIS: return { ...state, fox: FoxStatus.EXCHANGING, analysis: action.analysis }
    case Action.SAVE_JOURNAL: return { ...state, fox: FoxStatus.SAVED, journal: [action.entry, ...state.journal], panel: state.panel === Panel.BACKPACK ? Panel.JOURNAL : state.panel }
    case Action.SET_LOADING: return { ...state, loading: action.loading }
    case Action.SET_ERROR: return { ...state, fox: FoxStatus.ERROR, error: action.error, loading: false, note: state.note ? { ...state.note, status: 'error', currentTask: action.error } : state.note }
    case Action.RESET: return { ...initialState, journal: state.journal }
    default: return state
  }
}
