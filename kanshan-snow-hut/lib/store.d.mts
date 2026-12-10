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

export type ConversationPlan = {
  title: string
  timing: string
  followUp: string
  sections: { title: string; steps: { label: string; detail: string }[] }[]
}

export type PlanVersion = {
  planId: string
  versionId: string
  number: number
  parentVersionId: string | null
  sourceMessageId: string
}

export type HarnessState = {
  phase: 'DISCOVERY' | 'PROPOSAL' | 'PLAN_REVIEW' | 'PRACTICING'
  revision: number
  facts: Partial<Record<'goal' | 'constraint' | 'firstStep' | 'failedAttempt', { quote: string; messageId: string }>>
  version: PlanVersion | null
  confirmedVersionId: string | null
  exploration?: { versionId: string; exploreId?: string; reason?: "busy" | "sensitive" }
}

export type SuggestedAction = {
  type: 'create_plan' | 'adjust_plan' | 'save_question' | 'save_feedback'
  label: string
  payload?: { text: string }
}

export type ConversationKnowledge = {
  knowledgeStatus?: 'skipped' | 'used' | 'no_match' | 'unavailable'
  sources?: { title: string; url: string; quote?: string; sourceId?: string; attribution?: { advice: string; quote: string } }[]
  practiceDecision?: { kind: 'clarify'; question: string } | { kind: 'offer' | 'draft'; firstAction: string }
  conversationTopic?: { title: string; summary: string }
}

export type ConversationMessage<Role extends 'user' | 'assistant'> = {
  messageId: string
  role: Role
  content: string
  createdAt: string
  plan?: ConversationPlan
  planVersion?: PlanVersion
  harnessAction?: string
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

export type AgentMemory = {
  id: string
  type: 'goal' | 'preference' | 'constraint' | 'experience' | 'feedback'
  topic: string
  content: string
  sourceMessageId: string
  createdAt: number
  updatedAt: number
}

export type AgentMemoryChange = Pick<AgentMemory, 'type' | 'topic' | 'content'> & {
  key: string
  replacesId?: string
}

export type AgentSummary = Record<'goal' | 'discussed' | 'attempts' | 'feedback' | 'openQuestions' | 'nextSteps', string>

export type PracticeSource = { id: string; title: string; url: string }
export type PracticeReview = { analysis: string; next: string; sources?: PracticeSource[] }

export type PracticeJournalEntry = PracticeReview & {
  practiceId: string
  round?: number
  goal: string
  firstAction: string
  tried: string
  time: string
}

export type ConversationPractice = {
  id: string
  conversationId: string
  messageId: string
  title: string
  timing: string
  firstAction: string
  plan: ConversationPlan | null
  feedback: string
  status: 'ready' | 'active' | 'paused' | 'ended'
  startedAt: number
  feedbackAt: number | null
  feedbackRevision: number
  review: PracticeReview | null
  exploreId: string | null
  selectedCardIds: string[]
  round: number
  previousPracticeId: string | null
  previous: PracticeJournalEntry | null
  planVersion?: PlanVersion
  journalEntry?: PracticeJournalEntry
}
export type NotebookItem = { id: string; [key: string]: unknown }
type NotebookKind = 'practice' | 'question' | 'experience'
type NotebookMutation = { item: NotebookItem | null; journal?: { entryId: string; [key: string]: unknown } }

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
  getAgentSummary(sessionId: string, conversationId: string): { throughPosition: number; data: AgentSummary } | null
  getAgentSummaryWork(sessionId: string, conversationId: string, afterPosition: number): (ConversationTurn & { position: number })[]
  saveAgentSummary(sessionId: string, conversationId: string, throughPosition: number, previousPosition: number, summary: AgentSummary): boolean
  getAgentMemoryEpoch(sessionId: string): number
  listAgentMemories(sessionId: string, limit?: number): AgentMemory[]
  saveAgentMemories(sessionId: string, requestId: string, messageId: string, expectedEpoch: number, memories: AgentMemoryChange[]): Pick<AgentMemory, 'id' | 'type' | 'topic' | 'content'>[]
  clearAgentMemories(sessionId: string): number
  stageAgentMessage(sessionId: string, requestId: string, conversationId: string | undefined, message: ConversationMessage<'user'>): { completed: ConversationTurn } | { pending: ConversationMessage<'user'> }
  getHarness(sessionId: string, conversationId: string): HarnessState | null
  getPlanVersion(sessionId: string, conversationId: string, versionId: string): ConversationMessage<'assistant'> | null
  confirmPlan(sessionId: string, conversationId: string, versionId: string): HarnessState | null
  startConversationPractice(input: Pick<ConversationPractice, 'conversationId' | 'messageId' | 'title' | 'timing' | 'firstAction'> & {
    sessionId: string; requireConfirmation?: boolean
  }): ConversationPractice | null
  startNextConversationPractice(sessionId: string, previousPracticeId: string, firstAction: string): ConversationPractice | null
  preparePracticeReview(sessionId: string, id: string): ConversationPractice | null
  getConversationPractice(sessionId: string, id: string): ConversationPractice | null
  listConversationPractices(sessionId: string): ConversationPractice[]
  startPracticeExploration(sessionId: string, id: string, topic: string): ConversationPractice | null
  selectPracticeCards(sessionId: string, id: string, exploreId: string, ids: string[]): ConversationPractice | null
  saveConversationPracticeFeedback(sessionId: string, id: string, feedback: string): ConversationPractice | null
  saveConversationPracticeReview(sessionId: string, id: string, feedbackRevision: number, review: PracticeReview): ConversationPractice | null
  saveConversationPracticeJournal(sessionId: string, id: string, feedbackRevision: number, review: PracticeReview, finish?: boolean): {
    practice: ConversationPractice | null
    entry: PracticeJournalEntry | null
  }
  getConversationTurn(sessionId: string, requestId: string): ConversationTurn | null
  listConversationTurns(sessionId: string, conversationId: string, limit?: number): ConversationTurn[]
  appendConversationTurn(input: { sessionId: string; previousMessageId: string | null; turn: ConversationTurn; agent?: boolean; harness?: HarnessState }): ConversationTurn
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
}

export function defaultDatabasePath(env?: Record<string, string | undefined>): string
export function createStore(databasePath?: string): Store
