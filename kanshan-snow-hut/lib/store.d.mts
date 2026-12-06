import type { PracticeDocument, PracticeInput } from "./practice";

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

export type ConversationMessage<Role extends 'user' | 'assistant'> = {
  messageId: string
  role: Role
  content: string
  createdAt: string
}

export type ConversationTurn = {
  conversationId: string
  requestId: string
  startsConversation: boolean
  userMessage: ConversationMessage<'user'>
  assistantMessage: ConversationMessage<'assistant'>
}

export type Store = {
  path: string
  close(): void
  listPractices(sessionId: string): PracticeDocument[]
  savePractice(sessionId: string, practice: PracticeInput, expected: number): PracticeDocument
  deletePractice(sessionId: string, id: string, expected: number): number
  createExploration(input: {
    id?: string
    sessionId: string
    requestId?: string | null
    goal: SharedGoal
    originalAnswerUrl?: string | null
    now?: number
  }): { created: boolean; record: ExploreRecord }
  getExploration(sessionId: string, id: string): ExploreRecord | null
  getExplorationById(id: string): ExploreRecord | null
  listExplorations(sessionId: string): ExploreRecord[]
  claimNext(options?: { now?: number; leaseMs?: number; maxAttempts?: number; maxQueueAgeMs?: number }): (ExploreRecord & { leaseToken: string }) | null
  finishExploration(input: { id: string; leaseToken: string; cards: KnowledgeCard[]; cardMode?: CardMode; now?: number }): boolean
  failExploration(input: { id: string; leaseToken: string; message: string; now?: number }): boolean
  addJournalEntry(input: { sessionId: string; entryId?: string; exploreId?: string | null; entry: Record<string, string>; now?: number }): string
  listJournal(sessionId: string): Record<string, string>[]
  getConversationTurn(sessionId: string, requestId: string): ConversationTurn | null
  listConversationTurns(sessionId: string, conversationId: string, limit?: number): ConversationTurn[]
  appendConversationTurn(input: { sessionId: string; previousMessageId: string | null; turn: ConversationTurn }): ConversationTurn
}

export function defaultDatabasePath(env?: Record<string, string | undefined>): string
export function createStore(databasePath?: string): Store
