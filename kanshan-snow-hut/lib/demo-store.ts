export type SharedGoal = {
  question: string;
  intent: string;
};

export type KnowledgeCard = {
  id: string;
  title: string;
  summary: string;
  condition: string;
  reason: string;
  sourceUrl: string | null;
  demo: boolean;
};

export type UserCard = {
  id: string;
  title: string;
  note?: string;
  demo: boolean;
};

export type JournalEntry = {
  goal: string;
  tried: string;
  analysis: string;
  next: string;
  time: string;
};

export type ExploreRecord = {
  goal: SharedGoal;
  cards: { user: UserCard[]; fox: KnowledgeCard[] };
};

type DemoStore = {
  explorations: Map<string, ExploreRecord>;
  journalsBySession: Map<string, JournalEntry[]>;
};

type GlobalWithDemoStore = typeof globalThis & {
  __kanshanDemoStoreStage2?: DemoStore;
};

const globalWithStore = globalThis as GlobalWithDemoStore;

export const demoStore =
  (globalWithStore.__kanshanDemoStoreStage2 ??= {
    explorations: new Map<string, ExploreRecord>(),
    journalsBySession: new Map<string, JournalEntry[]>(),
  });
