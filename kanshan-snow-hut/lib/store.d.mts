export type SharedGoal = {
  question: string
  intent: string
  originalAnswerUrl?: string | null
}

export type KnowledgeCard = {
  id: string
  title: string
  summary: string
  condition: string
  reason: string
  sourceUrl: string | null
  sourceExcerpt?: string
  demo: boolean
}

export type UserCard = { id: string; title: string; note?: string; demo: boolean }
export type CardMode = 'model' | 'search_excerpt' | null

export type ExploreRecord = {
  id: string
  sessionId: string
  requestId: string | null
  goal: SharedGoal
  originalAnswerUrl: string | null
  status: 'exploring' | 'returned' | 'error'
  cards: { user: UserCard[]; fox: KnowledgeCard[] }
  cardsFound: number
  cardMode: CardMode
  message?: string
  attempts: number
  leaseToken?: string
  leaseUntil?: number
  createdAt: number
  updatedAt: number
}

export type SuggestedAction = {
  type: 'create_plan' | 'adjust_plan' | 'save_question' | 'save_feedback'
  label: string
  payload?: { text: string }
}

export type ConversationKnowledge = {
  knowledgeStatus?: 'skipped' | 'used' | 'no_match' | 'unavailable'
  sources?: { title: string; url: string; quote: string }[]
  practiceDecision?: { kind: 'clarify'; question: string } | { kind: 'offer' | 'draft'; firstAction: string }
  conversationTopic?: { title: string; summary: string }
}

export type ConversationMessage<Role extends 'user' | 'assistant'> = {
  messageId: string
  role: Role
  content: string
  createdAt: string
  requestId?: string
  suggestedActions?: SuggestedAction[]
} & ConversationKnowledge

export type ConversationTurn = {
  conversationId: string
  requestId: string
  startsConversation: boolean
  userMessage: ConversationMessage<'user'>
  assistantMessage: ConversationMessage<'assistant'>
}

export type NotebookItem = { id: string; [key: string]: unknown }
type NotebookKind = 'practice' | 'question' | 'experience'
type NotebookMutation = { item: NotebookItem | null; journal?: { entryId: string; [key: string]: unknown } }

export type Store = {
  path: string
  close(): void
  createExploration(input: {
    id?: string
    sessionId: string
    requestId?: string | null
    goal: SharedGoal
    originalAnswerUrl?: string | null
    practiceId?: string | null
    topic?: string | null
    now?: number
  }): { created: boolean; record: ExploreRecord }
  getExploration(sessionId: string, id: string): ExploreRecord | null
  getExplorationById(id: string): ExploreRecord | null
  listExplorations(sessionId: string): ExploreRecord[]
  claimNext(options?: { now?: number; leaseMs?: number; maxAttempts?: number; maxQueueAgeMs?: number; minimumDelayMs?: number }): (ExploreRecord & { leaseToken: string }) | null
  finishExploration(input: { id: string; leaseToken: string; cards: KnowledgeCard[]; cardMode?: CardMode; now?: number }): boolean
  failExploration(input: { id: string; leaseToken: string; message: string; now?: number }): boolean
  addJournalEntry(input: { sessionId: string; entryId?: string; exploreId?: string | null; entry: Record<string, unknown>; now?: number }): { entryId: string; entry: Record<string, unknown>; created: boolean }
  listJournal(sessionId: string): Record<string, unknown>[]
  updateJournalEntry(sessionId: string, id: string, patch: Record<string, string>): Record<string, unknown> | null
  deleteJournalEntry(sessionId: string, id: string): boolean
  listConversations(sessionId: string, limit: number, offset: number): { conversationId: string; title: string; preview: string; turnCount: number; updatedAt: string }[]
  getRegeneration(sessionId: string, requestId: string): ConversationTurn | null
  replaceConversationReply(sessionId: string, requestId: string, turn: ConversationTurn, previousMessageId: string): ConversationTurn
  getNotebookItem(sessionId: string, kind: NotebookKind, id: string): NotebookItem | null
  listNotebookItems(sessionId: string, kind: NotebookKind): NotebookItem[]
  changeNotebookItem(sessionId: string, kind: NotebookKind, id: string, change: (previous: NotebookItem | null) => NotebookMutation | undefined): NotebookMutation | null
  consumePlanDraft(sessionId: string, now: number): boolean
  listExplorationLinks(sessionId: string): { exploreId: string; practiceId: string | null; topic: string | null }[]
  getConversationTurn(sessionId: string, requestId: string): ConversationTurn | null
  listConversationTurns(sessionId: string, conversationId: string, limit?: number): ConversationTurn[]
  appendConversationTurn(input: { sessionId: string; previousMessageId: string | null; turn: ConversationTurn }): ConversationTurn
}

export function defaultDatabasePath(env?: Record<string, string | undefined>): string
export function createStore(databasePath?: string): Store
