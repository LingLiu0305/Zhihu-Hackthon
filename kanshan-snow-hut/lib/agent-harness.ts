import type { ConversationPlan, HarnessState } from "@/lib/store.mjs";

export const initialHarness: HarnessState = { phase: "DISCOVERY", revision: 0, facts: {}, version: null, confirmedVersionId: null };
export const modelActions = ["reply", "ask_question", "propose_plan", "generate_plan", "revise_plan"] as const;
type Action = typeof modelActions[number];
type Fact = keyof HarnessState["facts"];

const direct = /^(?:(?:那|现在|请|直接|先|就|能不能|可以|麻烦你|你能|你可以|我想要|我想请你|我想让你)\s*[，,、：:]?\s*)*(?:(?:帮我|给我|为我|替我)\s*)?(?:做|制定|安排|订|拟|写|排|列|出|生成|设计).{0,30}(?:计划|方案|时间表|草案|安排|一版)/u;
const giveDraft = /^(?:(?:不用问|跳过提问|别追问)[，,、\s]*)?(?:请)?(?:直接|先)?给我(?:看)?(?:一|个|份).{0,15}(?:计划|草案|方案|版)/u;
const accept = /^(?:好[的呀啊吧]?|可以[呀啊的吧]?|行[呀啊吧]?|同意|愿意|做吧|开始吧|一起(?:定|制定|做)(?:吧|一份计划)?|给我做吧|按这个来)[。！？!?.\s]*$/u;
const postpone = /(?:暂时|现在|今天|先|还是)?(?:别|不要|不用|不想|不需要|不打算|不急着)(?:再|现在|给我|帮我|马上|直接|急着)*\s*(?:做|定|制定|生成|出|给|开始|看)(?:这份|一份|一个)?(?:计划|方案|草案)/u;
const decline = /^(?:暂时|现在|今天|还是)?(?:先)?(?:不用(?:了|做|制定|出)?|不要(?:了|做|制定|出)?|不需要|不同意|算了|先聊聊|继续聊|先别|拒绝|不了)(?:[^。！？!?]*(?:计划|方案|聊))?[。！？!?\s]*$/u;
const revise = /(?:改成|改为|换成|换为|调成|调整为|缩短|延长|减少|增加|去掉|删除|延后|提前|降低|提高|重做|重写|重新安排|修改|调整|改一下|改一改|改改|一起改)/u;
const ordinals = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二", "十三", "十四", "十五"];

export function latestUserText(content: string) {
  const separator = "\n\n用户补充：";
  return /^(?:当前实践|讨论来源)：/u.test(content) && content.includes(separator)
    ? content.slice(content.lastIndexOf(separator) + separator.length) : content;
}

export function turnPolicy(state: HarnessState, content: string) {
  const text = latestUserText(content).normalize("NFKC").trim();
  if ((state.phase === "PROPOSAL" && decline.test(text)) || postpone.test(text)) {
    return { mode: "decline" as const, step: null };
  }
  if (text.split(/[。！？!?；;\n]/u).some(part => direct.test(part.trim()) || giveDraft.test(part.trim()))
    || (state.phase === "PROPOSAL" && accept.test(text))) {
    return { mode: "generate" as const, step: null };
  }
  if (state.phase === "PLAN_REVIEW" && state.version && revise.test(text)) {
    const requested = [...text.matchAll(/第\s*(\d+|[一二三四五六七八九十]+)\s*步/gu)];
    const ordinal = requested[0]?.[1];
    const step = ordinal ? (/^\d+$/.test(ordinal) ? Number(ordinal) : ordinals.indexOf(ordinal) + 1) : null;
    const detail = /(?:改成|改为|换成|换为|调成|调整为|缩短|延长|减少|增加|延后|提前|降低|提高)\s*[^。！？!?\s]{2,}/u.test(text);
    if (requested.length === 1 && step && (detail || /去掉|删除/u.test(text))) {
      return { mode: "revise" as const, step };
    }
    if (requested.length === 0 && /(?:整个|整份|全部|整体).*(?:改成|改为|换成|重做|重写|重新安排)|(?:重做|重写|重新安排).+(?:改成|改为|换成)/u.test(text)) {
      return { mode: "revise" as const, step: null };
    }
    return { mode: "clarify_revision" as const, step: null };
  }
  return { mode: "chat" as const, step: null };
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

function expressesWillingness(quote: string) {
  if (/(?:不愿意|不想|不能接受|接受不了|不太能|做不到|没法|坚持不下)/u.test(quote)) return false;
  if (/(?:愿意|可以接受|能接受|能做到|想先|打算|可以先|能先|先试试|不超过|我可以|我能|可行)/u.test(quote)) return true;
  return /[0-9一二两三四五六七八九十半百]+\s*(?:分钟|小时|页|道|公里|米|次|天|秒|组|段)(?:以内|以下|左右)?(?:就好|就行|就够|也行)[。！!]?$/u.test(quote)
    || /^[0-9一二两三四五六七八九十半百]+\s*(?:分钟|小时|页|道|公里|米|次|天|秒|组|段)(?:以内|以下)[。！!]?$/u.test(quote);
}

const shortAdjustment = /^(?:(?:我觉得|我选|先试|就选|那就)\s*)?(?:(?:每天|每周|每次)\s*)?[\d零一二两三四五六七八九十半百]+\s*(?:个\s*)?(?:分钟|小时|页|道|公里|米|次|天|秒|组|段)(?:左右|以内|以下)?(?:就好|就行|就够|也行|吧|可以|好了)?[。！!]*$/u;

function answersAdjustmentQuestion(latest: string, previousReply?: string) {
  if (!shortAdjustment.test(latest.normalize("NFKC"))) return false;
  const questions = previousReply?.normalize("NFKC").match(/[^。！!?\n]+\?/gu);
  const question = questions?.at(-1);
  if (!question) return false;
  const asksForAmount = /(?:多少|多大|多长|多久|哪(?:一)?个|哪种|还是|几(?:个|分钟|小时|页|道|公里|米|次|天|秒|组|段))/u.test(question)
    && /(?:接受|愿意|想先|先试|容易|从.+开始|能做到)/u.test(question);
  const checksSuggestedAmount = /(?:幅度|先试|先从).*(?:怎么样|如何|可以吗|行吗|合适吗|可行吗)/u.test(question);
  return asksForAmount || checksSuggestedAmount;
}

export function decideTurn(input: {
  state: HarnessState; content: string; userMessageId: string; versionId: string;
  action: Action; suggestedFacts: { kind: Fact; quote: string }[]; plan?: ConversationPlan; currentPlan?: ConversationPlan;
  previousReply?: string;
}) {
  const { state, action, content, userMessageId, versionId } = input;
  const policy = turnPolicy(state, content);
  const facts = { ...state.facts };
  const latest = latestUserText(content);
  for (const { kind, quote } of input.suggestedFacts) {
    if (quote.length < 2 || quote.length > 180 || !latest.includes(quote)) continue;
    if (kind === "firstStep" && !expressesWillingness(quote)) continue;
    facts[kind] = { quote, messageId: userMessageId };
  }
  if (state.phase === "DISCOVERY" && policy.mode === "chat" && facts.goal && facts.constraint
    && answersAdjustmentQuestion(latest, input.previousReply)) {
    facts.firstStep = { quote: latest, messageId: userMessageId };
  }
  const next = { ...state, revision: state.revision + 1, facts };
  if (policy.mode === "decline") return { state: { ...next, phase: "DISCOVERY" as const, deferredFirstStep: facts.firstStep?.quote, version: null, confirmedVersionId: null, exploration: undefined }, actual: "reply", blocked: action === "reply" ? null : "USER_DECLINED" };
  if (input.plan || action === "generate_plan" || action === "revise_plan") {
    const revision = policy.mode === "revise";
    const authorized = (policy.mode === "generate" && action === "generate_plan") || (revision && action === "revise_plan");
    if (!input.plan || !authorized) return { state: next, actual: "reply", blocked: "PLAN_NOT_AUTHORIZED" };
    const plan = revision && policy.step !== null
      ? input.currentPlan && reviseStep(input.currentPlan, input.plan, policy.step, /(?:去掉|删除).{0,8}第|第.{0,8}步.{0,5}(?:去掉|删除)/u.test(content))
      : input.plan;
    if (!plan) return { state: next, actual: "reply", blocked: "INVALID_REVISION_TARGET" };
    const parent = revision ? state.version : null;
    const version = {
      planId: parent?.planId ?? versionId, versionId, number: (parent?.number ?? 0) + 1,
      parentVersionId: parent?.versionId ?? null, sourceMessageId: userMessageId,
    };
    return { state: { ...next, phase: "PLAN_REVIEW" as const, version, confirmedVersionId: null, exploration: undefined, deferredFirstStep: undefined }, actual: action, blocked: null, plan };
  }
  const ready = facts.goal && facts.constraint && facts.firstStep &&
    facts.firstStep.quote !== state.deferredFirstStep;
  if (state.phase === "DISCOVERY" && policy.mode === "chat" && ready) {
    return { state: { ...next, phase: "PROPOSAL" as const }, actual: "propose_plan", blocked: null };
  }
  if (action === "propose_plan") {
    return { state: next, actual: "ask_question", blocked: "PROPOSAL_NOT_ALLOWED" };
  }
  return { state: next, actual: action, blocked: null };
}
