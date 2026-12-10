import type { ConversationPlan, HarnessState } from "@/lib/store.mjs";

export const initialHarness: HarnessState = { phase: "DISCOVERY", revision: 0, facts: {}, version: null, confirmedVersionId: null };
export const modelActions = ["reply", "ask_question", "propose_plan", "generate_plan", "revise_plan"] as const;
type Action = typeof modelActions[number];
type Fact = keyof HarnessState["facts"];

const postpone = /(?:暂时|现在|今天|先|还是)?(?:别|不要|不用|不想|不需要|不打算|不急着)(?:再|现在|给我|帮我|马上|直接|急着)*\s*(?:做|定|制定|生成|出|给|开始|看)(?:这份|一份|一个)?(?:计划|方案|草案)/u;
const decline = /^(?:暂时|现在|今天|还是)?(?:先)?(?:不用(?:了|做|制定|出)?|不要(?:了|做|制定|出)?|不需要|不同意|算了|先聊聊|继续聊|先别|拒绝|不了)(?:[^。！？!?]*(?:计划|方案|聊))?[。！？!?\s]*$/u;
const ordinals = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二", "十三", "十四", "十五"];

export function latestUserText(content: string) {
  const separator = "\n\n用户补充：";
  return /^(?:当前实践|讨论来源)：/u.test(content) && content.includes(separator)
    ? content.slice(content.lastIndexOf(separator) + separator.length) : content;
}

export function reviseStep(previous: ConversationPlan, updated: ConversationPlan, ordinal: number, remove: boolean) {
  let position = 0;
  for (const [sectionIndex, section] of previous.sections.entries()) {
    const index = ordinal - position - 1;
    if (index >= 0 && index < section.steps.length) {
      const step = updated.sections[sectionIndex]?.steps[index];
      if (remove ? previous.sections.flatMap(section => section.steps).length === 1 : !step) return;
      return {
        ...previous,
        sections: previous.sections.map((group, groupIndex) => groupIndex !== sectionIndex ? group : {
          ...group,
          steps: remove ? group.steps.filter((_, i) => i !== index) : group.steps.map((old, i) => i === index ? step : old),
        }).filter(group => group.steps.length),
      };
    }
    position += section.steps.length;
  }
}

export function decideTurn(input: {
  state: HarnessState; content: string; userMessageId: string; versionId: string;
  action: Action; suggestedFacts: { kind: Fact; quote: string }[]; plan?: ConversationPlan; currentPlan?: ConversationPlan;
}) {
  const { state, action, content, userMessageId, versionId } = input;
  const latest = latestUserText(content).normalize("NFKC").trim();
  const facts = { ...state.facts };
  for (const { kind, quote } of input.suggestedFacts) {
    if (quote.length >= 2 && quote.length <= 180 && latestUserText(content).includes(quote)) {
      facts[kind] = { quote, messageId: userMessageId };
    }
  }
  const next = { ...state, revision: state.revision + 1, facts };

  if ((state.phase === "PROPOSAL" && decline.test(latest)) || postpone.test(latest)) {
    return { state: { ...next, phase: "DISCOVERY" as const, version: null, confirmedVersionId: null, exploration: undefined },
      actual: "reply", blocked: input.plan ? "USER_DECLINED" : null };
  }

  const revision = action === "revise_plan";
  if (action === "generate_plan" || revision) {
    if (!input.plan || (revision && (!state.version || !input.currentPlan))) {
      return { state: next, actual: "reply", blocked: "INVALID_PLAN_DRAFT" };
    }
    let plan = input.plan;
    if (revision && input.currentPlan) {
      const requested = [...latest.matchAll(/第\s*(\d+|[一二三四五六七八九十]+)\s*步/gu)];
      if (requested.length === 1) {
        const ordinal = requested[0][1];
        const step = /^\d+$/u.test(ordinal) ? Number(ordinal) : ordinals.indexOf(ordinal) + 1;
        const remove = /(?:去掉|删除).{0,8}第|第.{0,8}步.{0,5}(?:去掉|删除)/u.test(latest);
        const revised = reviseStep(input.currentPlan, plan, step, remove);
        if (!revised) return { state: next, actual: "reply", blocked: "INVALID_REVISION_TARGET" };
        plan = revised;
      }
    }
    const parent = revision ? state.version : null;
    const version = {
      planId: parent?.planId ?? versionId, versionId, number: (parent?.number ?? 0) + 1,
      parentVersionId: parent?.versionId ?? null, sourceMessageId: userMessageId,
    };
    return { state: { ...next, phase: "PLAN_REVIEW" as const, version, confirmedVersionId: null, exploration: undefined },
      actual: action, blocked: null, plan };
  }

  if (action === "propose_plan" && !state.version) {
    return { state: { ...next, phase: "PROPOSAL" as const }, actual: action, blocked: null };
  }
  return { state: next, actual: action, blocked: null };
}
