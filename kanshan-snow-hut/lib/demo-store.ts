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
  status: "exploring" | "returned" | "error";
  message?: string;
  cardsFound: number;
  cards: { user: UserCard[]; fox: KnowledgeCard[] };
};
