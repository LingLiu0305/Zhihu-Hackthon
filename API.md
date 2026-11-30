# 看山雪屋 · 前后端接口契约（D ↔ E）

> 本文件是前端（D）与后端（E）的接口约定。字段与前端 `src/services/api.js`、`src/services/mock.js` 完全一致。
> E 按本文件实现后，前端把 `src/services/api.js` 顶部 `USE_MOCK` 改为 `false` 即可联调。

## 全局约定

- **协议**：HTTP + JSON，`Content-Type: application/json`，UTF-8 编码。
- **前缀**：所有接口以 `/api` 开头。Vite 已把 `/api` 代理到 E 的 `http://localhost:8787`。
- **统一返回包**：

  ```json
  { "ok": true, "data": { }, "error": null }
  ```

  失败时：

  ```json
  { "ok": false, "data": null, "error": { "code": "RETRIEVE_FAILED", "message": "没找好，再试一次" } }
  ```

- **demo 标记（硬性要求）**：任何没有真实知乎来源的卡片必须带 `demo: true`，前端会打「演示」标；
  有真实来源的卡片 `demo: false` 且必须带 `sourceUrl`。不得把示例当成知乎检索结果。
- **cardsFound / 便签数字**：来自真实检索结果，不编造进度或返回时间。

---

## 接口总览

| # | 方法 | 路径 | 作用 |
|---|---|---|---|
| 1 | POST | `/api/goal` | 确认共同目标 |
| 2 | POST | `/api/explore` | 启动检索 |
| 3 | GET | `/api/status?id=` | 轮询便签状态 |
| 4 | POST | `/api/exchange` | 提交反馈+选中卡片换回分析 |
| 5 | POST / GET | `/api/journal` | 保存 / 读取手账 |

---

## 1. POST /api/goal — 确认共同目标

**请求**

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `question` | string | 是 | 用户的问题 / 困惑 |
| `link` | string | 否 | 粘贴的知乎链接，可空 |

**返回 `data`**

| 字段 | 类型 | 说明 |
|---|---|---|
| `goal` | object | `{ question, intent }` 确认后的共同目标 |
| `goal.question` | string | 规整后的问题 |
| `goal.intent` | string | 用户想达成什么 |
| `tasks` | object | `{ user, fox }` 双方各自任务描述 |

```json
{ "ok": true, "data": {
  "goal": { "question": "番茄工作法不适合读长文怎么办？", "intent": "今晚读课程论文，难进入状态" },
  "tasks": { "user": "现实试一次番茄钟并记录问题", "fox": "去知乎找长文阅读与计时经验" }
}}
```

---

## 2. POST /api/explore — 启动检索

**请求**

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `goal` | object | 是 | 上一步返回的 goal 对象 |

**返回 `data`**

| 字段 | 类型 | 说明 |
|---|---|---|
| `exploreId` | string | 本次检索任务 ID，后续轮询状态用 |

```json
{ "ok": true, "data": { "exploreId": "exp_20261130_001" } }
```

---

## 3. GET /api/status?id={exploreId} — 轮询便签状态

前端轮询，直到 `status === "returned"` 或 `"error"`。

**返回 `data`**

| 字段 | 类型 | 说明 |
|---|---|---|
| `status` | string | `exploring` / `returned` / `idle` / `error` |
| `location` | string | 检索类型名（经验森林 / 观点山谷 / 知识图书馆） |
| `currentTask` | string | 当前在做什么 |
| `cardsFound` | number | 已找到卡片数，来自真实结果 |
| `cards` | object | 仅 `status=returned` 时返回，`{ user: [], fox: [] }` |
| `message` | string | 仅 `status=error` 时的失败原因 |

```json
{ "ok": true, "data": {
  "status": "exploring", "location": "经验森林",
  "currentTask": "寻找阅读经验", "cardsFound": 2
}}
```

---

## 4. POST /api/exchange — 提交反馈 + 选中卡片，换回分析

**请求**

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `feedback` | string | 是 | 用户反馈原话（如「刚看懂就被铃声打断」） |
| `selectedCardIds` | string[] | 是 | 用户选中的卡片 id 列表 |
| `goal` | object | 否 | 带上本次目标，便于 AI 结合分析 |

**返回 `data`**

| 字段 | 类型 | 说明 |
|---|---|---|
| `analysis` | string | AI 对本次情况的分析 |
| `suggestion` | string | 下一步具体建议 |
| `reason` | string | 给出该建议的理由 |

> 验收硬点：两种不同反馈必须得到不同的 analysis / suggestion。
> 「被打断」→ 读完眼前小节再停；「没开始」→ 先读摘要降低门槛。

```json
{ "ok": true, "data": {
  "analysis": "你已进入阅读状态，突然停止可能不适合这次任务。",
  "suggestion": "下次读完眼前的小节再停。",
  "reason": "保持理解连续性"
}}
```

---

## 5. POST / GET /api/journal — 保存 / 读取手账

**保存（POST）请求**：`{ "entry": { } }`

| `entry` 字段 | 类型 | 说明 |
|---|---|---|
| `goal` | string | 本次目标 |
| `tried` | string | 试了什么 |
| `analysis` | string | AI 分析 |
| `next` | string | 下一次怎么改 |
| `time` | string | 时间戳 |

**保存返回**：`{ "ok": true, "data": { "ok": true } }`

**读取（GET /api/journal）返回**：`{ "ok": true, "data": { "history": [ entry, ... ] } }`

> 私人记录默认不发布；可选整理成「我试过」草稿，由用户决定是否发回知乎。

---

## 知识卡（card）结构 — 两个接口共用，必须统一

`cards.fox[]` 中每张知识卡：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 卡片唯一 id |
| `title` | string | 是 | 卡片标题 |
| `summary` | string | 是 | 内容摘要 |
| `condition` | string | 是 | 适用条件 |
| `reason` | string | 是 | 选中理由 |
| `sourceUrl` | string \| null | 是 | 原文链接；无真实来源则为 null 且 demo=true |
| `demo` | boolean | 是 | 是否为演示卡 |

`cards.user[]`（用户侧反馈卡）：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 唯一 id |
| `title` | string | 是 | 反馈标题 |
| `note` | string | 否 | 补充说明 |
| `demo` | boolean | 是 | 是否为演示 |

示例：

```json
{
  "fox": [
    {
      "id": "f1",
      "title": "读完自然段落再休息",
      "summary": "以内容的自然段落为停顿点，而不是固定计时。",
      "condition": "适用于需要连续理解的长文",
      "reason": "减少理解中断",
      "sourceUrl": "https://www.zhihu.com/question/xxx/answer/yyy",
      "demo": false
    }
  ],
  "user": [
    { "id": "u1", "title": "铃声打断了我的思路", "note": "刚看懂就被打断", "demo": true }
  ]
}
```

---

## 错误码约定（建议）

| code | 场景 |
|---|---|
| `RETRIEVE_FAILED` | 检索失败，前端显示「没找好，再试一次」+ 重试 |
| `AUTH_REQUIRED` | 知乎授权未开通，先用标注 demo 的样例数据联调 |
| `BAD_REQUEST` | 请求字段缺失或格式错误 |
| `SERVER_ERROR` | 后端内部错误 |

## 安全

- E 的密钥放服务端环境变量，不进 Git。
- 若知乎授权暂未开通，先用明确标 `demo:true` 的样例卡联调，之后替换为真实数据，不宣称已实时接入。
