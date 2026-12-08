import { store } from "@/lib/store-instance.mjs";

export function experienceHistory(sessionId: string) {
  const explorations = store.listExplorations(sessionId);
  const links = new Map(store.listExplorationLinks(sessionId).map(link => [link.exploreId, link]));
  const preferences = new Map(store.listNotebookItems(sessionId, "experience").map(item => [item.id, item]));
  const activeTasks = explorations.filter(task => task.status === "exploring").map(task => ({
    exploreId: task.id, createdAt: task.createdAt, practiceId: links.get(task.id)?.practiceId ?? null,
    topic: links.get(task.id)?.topic ?? task.goal.question,
  }));
  const cards = explorations.filter(task => task.status === "returned").flatMap(task =>
    task.cards.fox.map(card => {
      const id = task.id + ":" + card.id;
      return { ...card, id, sourceCardId: card.id, exploreId: task.id, broughtAt: task.updatedAt,
        practiceId: links.get(task.id)?.practiceId ?? null, topic: links.get(task.id)?.topic ?? task.goal.question,
        seen: preferences.get(id)?.seen === true, hidden: preferences.get(id)?.hidden === true };
    })).sort((a, b) => b.broughtAt - a.broughtAt);
  return { cards, activeTasks };
}
