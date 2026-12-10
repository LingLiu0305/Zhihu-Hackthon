const FoxStatus = { IDLE: 'idle', EXPLORING: 'exploring', RETURNED: 'returned', SAVED: 'saved', ERROR: 'error' }
export const Action = { SET_GOAL: 'SET_GOAL', DEPART: 'DEPART', UPDATE_NOTE: 'UPDATE_NOTE', RETURN: 'RETURN', SAVE_JOURNAL: 'SAVE_JOURNAL', SET_ERROR: 'SET_ERROR' }
export const initialState = { fox: FoxStatus.IDLE, goal: null, exploreId: null, note: null, cardMode: null, cards: { user: [], fox: [] }, journal: [], error: null }

export function reducer(state, action) {
  switch (action.type) {
    case Action.SET_GOAL: return { ...state, goal: action.goal }
    case 'SET_EXPLORE_ID': return { ...state, exploreId: action.exploreId }
    case 'CLEAR_ROUND': return { ...state, cardMode: null, cards: { user: [], fox: [] }, note: null, error: null, fox: FoxStatus.IDLE }
    case 'LOAD_JOURNAL': return { ...state, journal: action.journal }
    case Action.DEPART: return { ...state, fox: FoxStatus.EXPLORING, cardMode: null, error: null, note: { status: 'exploring', location: '准备出发', currentTask: '正在整理', cardsFound: null } }
    case Action.UPDATE_NOTE: return { ...state, note: { ...state.note, ...action.note } }
    case Action.RETURN: return { ...state, fox: FoxStatus.RETURNED, cardMode: action.cardMode ?? null, cards: action.cards || { user: [], fox: [] }, note: { ...state.note, status: 'returned' } }
    case Action.SAVE_JOURNAL: return { ...state, fox: FoxStatus.SAVED, journal: [action.entry, ...state.journal] }
    case Action.SET_ERROR: return { ...state, fox: FoxStatus.ERROR, error: action.error, note: state.note ? { ...state.note, status: 'error', currentTask: action.error } : state.note }
    default: return state
  }
}
