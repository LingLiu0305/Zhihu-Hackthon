import { isRecord } from "@/lib/api-response";

const statuses = ["ready", "active", "paused", "ended"] as const;
type Status = typeof statuses[number];
type PracticeRecord = { id: string; text: string; time: string; version: number; sourceMessageId?: string };
type PracticeVersion = { version: number; from: string; to: string; reason: string; time: string };
type Review = { attempted: string; result: string; next: string; summary: string };
type Source = { id: string; title: string; url?: string; summary?: string; userExcerpt?: string; demo?: boolean };

export type PracticeInput = {
  id: string;
  draftId?: string;
  title: string;
  action: string;
  period?: string;
  frequency?: string;
  source?: Source;
  status: Status;
  records: PracticeRecord[];
  versions: PracticeVersion[];
  startedAt?: string;
  resumedAt?: string;
  endedAt?: string;
  reminder?: string;
  careDeferredUntil?: number;
  review?: Review;
};

export type PracticeDocument = PracticeInput & { revision: number; agentLinked?: boolean; agentJournalSaved?: boolean };

function text(value: unknown, field: string, max: number, blank = false) {
  if (typeof value !== "string" || value.length > max || (!blank && !value.trim())) {
    throw new Error(`${field} 必须是${blank ? "" : "非空"}字符串，最多 ${max} 个字符。`);
  }
  return value;
}

function timestamp(value: unknown, field: string) {
  const date = text(value, field, 40);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(date) || !Number.isFinite(Date.parse(date))) {
    throw new Error(`${field} 必须是有效的 ISO 日期时间。`);
  }
  return date;
}

export function practiceId(value: unknown) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(value)) {
    throw new Error("id 必须由 1 至 80 个字母、数字、下划线或连字符组成。");
  }
  return value;
}

export function practiceRevision(value: unknown, minimum = 0) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum || value >= Number.MAX_SAFE_INTEGER) {
    throw new Error(`revision 必须是大于或等于 ${minimum} 的安全整数。`);
  }
  return value;
}

export function parsePractice(value: unknown): PracticeInput {
  if (!isRecord(value)) throw new Error("practice 必须是对象。");
  const status = statuses.find(status => status === value.status);
  if (!status) throw new Error("practice.status 无效。");
  if (!Array.isArray(value.records) || value.records.length > 500 ||
      !Array.isArray(value.versions) || value.versions.length > 100) {
    throw new Error("records 和 versions 必须是数组，分别最多 500 和 100 项。");
  }
  const history = value.versions;
  const recordIds = new Set<string>();
  const sourceMessageIds = new Set<string>();
  const records = value.records.map((record: unknown): PracticeRecord => {
    if (!isRecord(record)) throw new Error("records 中的记录必须是对象。");
    const id = practiceId(record.id);
    const version = practiceRevision(record.version, 1);
    const sourceMessageId = record.sourceMessageId === undefined ? undefined : text(record.sourceMessageId, "sourceMessageId", 200);
    if (recordIds.has(id) || (sourceMessageId && sourceMessageIds.has(sourceMessageId)) ||
        version > history.length + 1) {
      throw new Error("记录 ID 或来源消息重复，或记录关联了不存在的版本。");
    }
    recordIds.add(id);
    if (sourceMessageId) sourceMessageIds.add(sourceMessageId);
    return { id, text: text(record.text, "record.text", 8000), time: timestamp(record.time, "record.time"), version, sourceMessageId };
  });
  const versions = history.map((version: unknown, index): PracticeVersion => {
    if (!isRecord(version) || version.version !== index + 1) throw new Error("历史版本必须从 1 开始连续编号。");
    return { version: index + 1, from: text(version.from, "version.from", 8000),
      to: text(version.to, "version.to", 8000), reason: text(version.reason, "version.reason", 8000),
      time: timestamp(version.time, "version.time") };
  });
  if (versions.some((version, index) => version.to !== (versions[index + 1]?.from ?? value.action))) {
    throw new Error("历史方案必须连续，最后一次调整必须指向当前做法。");
  }
  const practice: PracticeInput = {
    id: practiceId(value.id), title: text(value.title, "title", 200),
    action: text(value.action, "action", 8000), status, records, versions,
  };
  if (value.draftId !== undefined) practice.draftId = practiceId(value.draftId);
  for (const field of ["period", "frequency", "reminder"] as const) {
    if (value[field] !== undefined) practice[field] = text(value[field], field, 200, true);
  }
  for (const field of ["startedAt", "resumedAt", "endedAt"] as const) {
    if (value[field] !== undefined) practice[field] = timestamp(value[field], field);
  }
  if (value.careDeferredUntil !== undefined) {
    practice.careDeferredUntil = practiceRevision(value.careDeferredUntil);
  }
  if (value.source !== undefined) {
    const source = value.source;
    if (!isRecord(source)) throw new Error("source 必须是对象。");
    practice.source = { id: text(source.id, "source.id", 2200), title: text(source.title, "source.title", 500) };
    for (const field of ["summary", "userExcerpt"] as const) {
      if (source[field] !== undefined) practice.source[field] = text(source[field], `source.${field}`, 8000, true);
    }
    if (source.url !== undefined && source.url !== "") {
      let url: URL;
      try {
        url = new URL(text(source.url, "source.url", 2048));
      } catch {
        throw new Error("source.url 必须是 HTTPS 知乎来源链接。");
      }
      if (url.protocol !== "https:" || (url.hostname !== "zhihu.com" && !url.hostname.endsWith(".zhihu.com")) ||
          url.username || url.password || url.port) {
        throw new Error("source.url 必须是 HTTPS 知乎来源链接。");
      }
      practice.source.url = url.href;
    }
    if (source.demo === true) practice.source.demo = true;
  }
  if (status === "ready" && (records.length || versions.length || practice.startedAt)) {
    throw new Error("未开始的实践不能包含已开始的时间、反馈或历史版本。");
  }
  if (status !== "ready" && !practice.startedAt) throw new Error("已开始实践需要 startedAt。");
  if (status === "ended") {
    const review = value.review;
    if (!isRecord(review) || !practice.endedAt) throw new Error("结束实践需要 endedAt 和完整复盘。");
    practice.review = { attempted: text(review.attempted, "review.attempted", 200),
      result: text(review.result, "review.result", 200), next: text(review.next, "review.next", 200),
      summary: text(review.summary, "review.summary", 8000) };
  } else if (value.review !== undefined || practice.endedAt) {
    throw new Error("只有已结束的实践可以包含复盘和 endedAt。");
  }
  return practice;
}
