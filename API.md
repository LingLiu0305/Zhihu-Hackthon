# 看山雪屋前后端 API 契约（D ↔ E）

> 本文记录 D/E 双方确认的目标契约，不表示后端已完成实现或已部署。新增的 exchange 字段、匿名会话隔离与持久化方案须由 E 核对当前实现。

## 全局约定

- HTTP + JSON，UTF-8，`Content-Type: application/json`。成功与失败均使用 `{ "ok", "data", "error" }` 返回包。
- 成功示例：`{ "ok": true, "data": {}, "error": null }`。业务失败示例：`{ "ok": false, "data": null, "error": { "code": "BAD_REQUEST", "message": "请求无效" } }`。
- 开发环境 Vite 将 `/api` 代理到 `http://localhost:8787`；部署时 H5 与 `/api` 同源，以便使用服务端匿名会话 Cookie。
- 无真实来源的卡片必须 `demo: true`，不得宣传为真实知乎检索或真实 AI 结果。`demo: true` 卡不计入真实 `cardsFound`。

## V6.1 文字对话

### `GET /api/conversation` — 初始化会话或恢复对话

打开聊天时，若本地有 `conversationId`，请求 `GET /api/conversation?id={conversationId}`。成功时 `data` 返回 `{ conversationId, messages }`，消息按发送顺序排列。未知或不属于当前匿名会话的对话均返回 HTTP 404 / `CONVERSATION_NOT_FOUND`。

没有本地对话 ID 时，请求 `GET /api/conversation`，等待浏览器收到匿名会话 Cookie，再允许首次发送。此请求返回 `{ "conversationId": null, "messages": [] }`。这样首次发送超时、浏览器没有收到发送回执时，仍可在同一匿名会话里安全重试。接口走同源 `/api`，浏览器自动携带 Cookie。

### `POST /api/conversation` — 发一条文字消息并获取回复

首条消息省略 `conversationId`：

```json
{ "requestId": "一条消息对应一个 UUID", "content": "我最近发现自己很喜欢下雨天。" }
```

追问时带上首次响应的 `conversationId`，为新消息生成新的 `requestId`：

```json
{ "conversationId": "conv_服务端返回的UUID", "requestId": "另一条消息的 UUID", "content": "你也喜欢这种声音吗？" }
```

成功时 `data` 返回 `{ conversationId, requestId, userMessage, assistantMessage }`。两条消息各有 `{ messageId, role, content, createdAt }`，角色分别为 `user` 和 `assistant`，时间为 ISO 8601 UTC；`userMessage` 另带本轮 `requestId`。`GET /api/conversation?id=...` 恢复的每条用户消息也包含其 `requestId`，供前端刷新后核对待确认发送是否已提交。回复为正文字符串，前端按文本渲染。服务端保存整轮消息后才返回成功，对话存在 SQLite，前端可保存 ID 以恢复历史。模型每次接收最近 6 个已完成的往返和当前消息，历史消息送入模型时每条最多 2000 个字符。

- `content` 去首尾空白后为 1–2000 个字符，`requestId` 为 1–128 个字符。每条新消息使用新 ID，同一条消息重试原样重发，包括首次请求仍省略对话 ID。成功的请求重复发送会返回原来的消息 ID。
- 同一对话逐条发送。HTTP 409 / `CONVERSATION_CHANGED` 表示另一条消息已写入，先 GET 最新对话，再用原请求重试。HTTP 409 / `REQUEST_CONFLICT` 表示同一请求 ID 被用于其他内容或对话。编辑失败消息后再次发送时，生成新请求 ID。
- 遇到网络或模型错误保留用户文本并提供重试。HTTP 404 时允许开始新对话，并保留待发文本。关闭聊天浮层时保留草稿、对话 ID 和阅读位置。
- 体验验收可用「我想聊下雨天」接「你也喜欢这种声音吗？」来检查回复是否承接前文，并刷新确认两轮消息仍在。目标确认、知识检索、选卡和手账都独立于文字对话。

### 基础 Agent MVP（开关启用时）

服务端配置 `KANSHAN_AGENT_ENABLED=true` 后，经典版入口（`?view=classic`）按需调用真实知乎搜索，使用会话摘要和同一匿名用户的相关记忆生成回复。原 GET/POST 请求及响应字段继续可用。`assistantMessage.sources` 是可选的数组，每项包含 `sourceId`、`title`、`url`。其 URL 由服务端按本次知乎搜索结果映射。可选 `attribution: { advice, quote }` 将正文中的建议与该搜索摘要内的原话关联，服务端逐字核对两个片段。没有通过校验时只保留真实来源链接。H5 在对应建议的段落下显示可点击的知乎标题；通过校验的摘要片段可展开查看。旧记录的来源标题显示在回复末尾。早期保存的回复正文可能带有重复的来源尾部，H5 会在读取时去除该尾部。

当 Agent 生成可执行计划时，`assistantMessage.plan` 包含标题、用时、分组步骤和可选追问，随聊天持久化。正文提供简短导语。普通聊天继续使用 `content`，无需读取计划字段。旧版特定的 Markdown 计划列表在 H5 恢复时会转为卡片。

```json
{
  "plan": {
    "title": "考前复习计划",
    "timing": "每天 40 分钟",
    "sections": [{"title":"每日安排","steps":[{"label":"闭卷回忆","detail":"用 10 分钟写出三个知识点。"}]}],
    "followUp": ""
  }
}
```

请求仍为 `POST /api/conversation`，配合同源匿名 Cookie。首轮示例：

```json
{"requestId":"learn-001","content":"如何用主动回忆提高学习效率？请参考知乎。"}
```

成功响应 `data.assistantMessage` 的来源字段形状如下，其中 URL 仅为结构示意，实际由搜索返回：

```json
{"sources":[{"sourceId":"src_123","title":"来源标题","url":"https://www.zhihu.com/question/123/answer/456"}]}
```

- 继续对话时传入上轮的 `conversationId`。在相同 Cookie 下省略它即可新建对话并复用相关长期记忆。
- `GET /api/conversation/memory` 返回当前 Cookie 下的 `{ memories: [...] }`。条目含 `id`、`type`、`topic`、`content`、`sourceMessageId`、`createdAt` 和 `updatedAt`。时间为 Unix 毫秒。
- `DELETE /api/conversation/memory` 删除当前匿名用户的长期记忆，返回 `{"deleted":1}`。历史消息与会话摘要仍保留，旧会话仍可按其原有上下文继续对话。
- 仅在 Next.js 开发模式下对新提交发送 `X-Kanshan-Agent-Debug: 1`，可在 `data.debug` 查看匿名标签、检索状态与词条、候选来源、实际选择的记忆、写入的记忆、摘要状态及模型调用耗时。重放仍返回原回答和来源。生产响应无调试字段。
- 搜索失败或无结果时，回复说明检索状态且不附虚构来源。模型失败时返回既有结构化错误，未完成消息不进入 GET 历史。同一条消息超时后使用原 `requestId` 重试。

### 从计划卡开始实践

- `POST /api/conversation/practice` 接收 `conversationId`、`messageId` 和用户确认的 `firstAction`（1–300 字）。旧计划可同时传 `title` 和 `timing`。使用当前匿名 Cookie 校验助手消息归属，同一消息重复提交返回同一条 `{ practice }`。
- `GET /api/conversation/practice` 返回当前用户的 `{ practices }`，传 `?id=<practiceId>` 读取单条。在 H5 中可从「双背包 → 我的实践」返回详情。
- `PATCH /api/conversation/practice` 接收 `{ id, feedback }`，更新这次实践的记录并返回 `{ practice }`。实践包含首次行动、启动时间、原计划快照（新消息）和可更新的反馈。SQLite v6 新增聊天实践表。

### 根据手帐开始下一轮

手帐中的「按这个调整再试一次」调用 `POST /api/conversation/practice`，提交 `{ previousPracticeId, firstAction }`。行动可在确认前编辑，最多 400 字。上一轮必须已保存私人手帐。同一上一轮重复提交返回已创建的下一轮。下一轮沿用原目标，独立保存自己的行动、反馈、知识卡与手帐。

实践响应增加 `round`、`previousPracticeId` 和只读 `previous`（启动时的上一轮手帐快照）。下一次生成复盘时使用该快照对照前后行动和反馈。SQLite v9 保留原实践、反馈、复盘和选卡数据，已有实践计为第一轮。

### 为实践探索知乎经验

- `POST /api/conversation/practice/explore` 接收 `{ id, topic }`，将用户确认的主题加入现有探索队列，并返回含 `exploreId` 的 `{ practice }`。进行中和已有知识卡的任务会复用，失败或空结果可以改主题重试。实践反馈不随这个搜索请求发送。
- H5 通过现有 `GET /api/status?id=<exploreId>` 读取状态和知识卡。API 和 Worker 需使用同一 SQLite 文件。
- `PUT /api/conversation/practice/explore` 接收 `{ id, exploreId, selectedCardIds }`，保存当前实践可用于复盘的最多三张真实卡。服务端核对匿名会话、实践、探索任务和卡片归属。选卡变化会使旧复盘失效。
- SQLite v8 保存任务关联和选卡。复盘和手帐的 `sources` 只来自实际被引用的已选卡，保存为 `{ id, title, url }` 快照。普通未选卡复盘仍可生成。

### 实践复盘和私人手帐

- `POST /api/conversation/practice/review` 接收 `{ id }`。使用已保存的实践反馈生成 `practice.review = { analysis, next }`，返回 `{ practice }`。同一版反馈及选卡复用已生成草稿。若反馈或选卡在生成期间更新，返回 `409 PRACTICE_CHANGED`。
- `PUT /api/conversation/practice/review` 接收 `{ id, feedbackRevision, analysis, next }`，将用户确认的文字和该版反馈保存进现有私人手帐，返回 `{ practice, entry }`。同一实践使用同一手帐 ID。手帐记录可通过现有 `GET /api/journal` 读取，新增 `practiceId` 和 `firstAction`。
- SQLite v7 增加反馈版本和复盘草稿。历史反馈可直接复盘。更改反馈会清除待确认的草稿，已保存的手帐保留上次确认的内容，直到用户再次确认保存。

## 1206 新版实践

新版雪屋通过 `/api/practices` 读写实践。Agent 创建实践时写入同一条记录，两边使用同一个 ID。Agent 的探索、复盘和轮次保留额外关联，实际行动、状态和反馈以新版实践时间线为准。主线接口说明见 [1205 新版实践联调](docs/e-1205-practice-api.md)。

SQLite v10 通过实际表名兼容两个旧 v4 分支，保留已有记录，并把 Agent 实践迁到新版实践表，继续使用原 ID。新版 UI 和后台 Worker 连接同一 API 与 SQLite。

## 双方确认的目标契约

### 1. `POST /api/goal` — 确认共同目标

请求：`{ "question": "string", "link": "string（可选）" }`。

成功响应 `data` 包含 `goal: { question: string, intent: string, originalAnswerUrl: string | null }` 和 `tasks: { user: string, fox: string }`。可选链接仅接受 HTTPS `www.zhihu.com` 回答地址：`/question/{id}/answer/{id}` 或 `/answer/{id}`；服务端清除查询参数和片段。空链接返回 `null`，不支持的问题页、文章或短链返回 `BAD_REQUEST`。服务同时初始化 30 天匿名会话 Cookie。用户确认服务返回的目标与双方任务后，前端才启动探索。

### 2. `POST /api/explore` — 启动新一轮探索

请求：`{ "goal": { "question": "string", "intent": "string", "originalAnswerUrl": "string | null" }, "requestId": "string（可选）" }`。目标问题与意图最多各 500 字符，请求体最多 16 KiB。

成功响应：`{ "ok": true, "data": { "exploreId": "exp_..." }, "error": null }`。服务先将任务写入 SQLite，再立即返回 ID；独立 worker 在后台检索。`exploreId` 唯一标识本轮目标及本轮卡片。相同会话重放相同 `requestId` 和目标会复用 ID；相同 `requestId` 用于不同目标时返回 HTTP 409 / `REQUEST_CONFLICT`。每会话最多 3 个未完成探索，超限返回 HTTP 429 / `RATE_LIMITED`。没有 `requestId` 的旧请求仍可创建任务，但不具备请求重放幂等性。

### 3. `GET /api/status?id={exploreId}` — 获取本轮状态

正常完成时（包括零结果）必须返回 `status: "returned"`；响应可包含探索任务的 `createdAt`（Unix 毫秒），供 H5 跨刷新计算陪伴叙事归来时间；上游失败返回 `status: "error"`，并提供可展示的 `message`。前端在 `returned` 或 `error` 后停止轮询，`error` 时允许用户重试。前端轮询超时明确显示超时，不得当作成功；新一轮探索、离开应用页面或应用卸载时取消旧轮询，单独关闭屋内浮层不取消轮询。

`data` 字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `status` | string | `exploring` / `returned` / `error`（兼容状态可含 `idle`） |
| `createdAt` | number | 探索任务创建时间，Unix 毫秒；用于跨刷新恢复陪伴叙事归来时间 |
| `location` | string | 当前探索位置，可为空 |
| `currentTask` | string | 当前任务描述 |
| `cardsFound` | number | 本轮真实检索卡片数，不含演示卡 |
| `cards` | object | 完成时返回 `{ "user": [], "fox": [] }`；零结果仍返回空数组 |
| `cardMode` | string \| null | `model` 表示外部模型整理卡，`search_excerpt` 表示知乎搜索摘要卡；零结果为 `null`。旧客户端可忽略此可选字段 |
| `message` | string | `status: "error"` 时的失败原因 |
| `goal` | object | 恢复页面时返回已保存的本轮目标 |
| `originalAnswerUrl` | string \| null | 用户最初带入的知乎回答链接 |

返回演示卡示例（真实检索数量为 0）：

```json
{
  "ok": true,
  "data": {
    "status": "returned",
    "location": "雪屋",
    "currentTask": "资料已整理",
    "cardsFound": 0,
    "cards": {
      "user": [],
      "fox": [{
        "id": "f1",
        "title": "睡前减少屏幕干扰",
        "summary": "降低睡前继续刷屏的机会。",
        "condition": "适用于睡前容易继续使用设备时",
        "reason": "对应本轮反馈中的屏幕使用问题",
        "sourceUrl": null,
        "demo": true
      }]
    }
  },
  "error": null
}
```

零结果示例：

```json
{
  "ok": true,
  "data": {
    "status": "returned",
    "location": "雪屋",
    "currentTask": "探索完成",
    "cardsFound": 0,
    "cards": { "user": [], "fox": [] }
  },
  "error": null
}
```

零结果也可继续提交反馈分析，不要求选中知识卡。演示卡可以随 `cards.fox` 返回，但不计入 `cardsFound`。

### 4. `POST /api/exchange` — 根据本轮反馈和卡片生成分析

双方确认的请求：

```json
{
  "exploreId": "exp_...",
  "feedback": "用户实际反馈",
  "selectedCardIds": ["f1"],
  "attemptedAction": "把手机放到床够不到的地方",
  "goal": {
    "question": "尝试改变熬夜习惯",
    "intent": "逐步减少睡前刷屏并改善入睡时间"
  }
}
```

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `exploreId` | string | 是 | 本轮 `/api/explore` 返回的 ID |
| `feedback` | string | 是 | 用户实际反馈；用户侧选卡内容由前端整理进反馈文本，不放入 `selectedCardIds` |
| `selectedCardIds` | string[] | 是 | 仅 `cards.fox` 中本轮看山卡片的选中 ID，可为空数组 `[]` |
| `attemptedAction` | string | 否 | 用户实际尝试的行动，最多 500 个字符；传给直答作为复盘背景 |
| `goal` | object | 否 | `{ "question": "string", "intent": "string" }`；后端以 `exploreId` 对应的本轮目标与卡片为准 |

后端须验证 `exploreId` 有效，并校验每个卡片 ID 属于该轮任务。不属于本轮的卡片或无效任务应返回明确业务错误（例如 `INVALID_EXPLORE_ID`、`CARD_NOT_IN_EXPLORE`），不可静默使用其他轮次的数据。

成功响应 `data`：

```json
{
  "analysis": "根据实际反馈分析本次情况。",
  "suggestion": "今晚先设定收尾时间，并把手机放到床够不到的地方。",
  "reason": "建议应对应用户反馈和本轮实际引用的知识卡。",
  "usedCardIds": ["f1"],
  "demo": false
}
```

`analysis`、`suggestion`、`reason`、`usedCardIds: string[]` 必须返回；`usedCardIds` 仅包含实际引用的本轮已选看山卡片 ID，无引用或空选卡时返回 `[]`。可选响应字段 `demo: boolean` 标记结果来源。A/B 演示反馈需分别产生针对换设备继续刷、作业收尾的分析和建议；演示规则不是大模型结论。

### 5. `GET /api/journal`、`POST /api/journal` — 读取与保存手账

仅用户明确接受或确认下一步后，前端才 POST 保存。保存请求保留现有字段：

```json
{
  "entryId": "一条手账对应一个 UUID",
  "exploreId": "exp_...",
  "usedCardIds": ["f1"],
  "entry": {
    "goal": "尝试改变熬夜习惯",
    "tried": "放远手机后换平板继续刷",
    "analysis": "手机放远后改用平板，分心入口转移到了另一台设备。",
    "next": "今晚12点把手机和平板都放到床够不到的地方。",
    "time": "2026-12-01T13:00:00.000Z"
  }
}
```

`goal` 是共同目标，不是 `feedback`；`tried` 保存真实反馈；`analysis` 保存分析；`next` 保存用户确认或编辑后的建议；`time` 为 ISO 8601 字符串。

POST 可选接收 `entryId`、`exploreId` 和 `usedCardIds`。同一 `entryId` 与相同内容重放返回原成功结果，内容不同返回 HTTP 409 / `REQUEST_CONFLICT`。当提供 `exploreId` 时，服务端验证该会话已完成的探索，并从探索记录快照补入 `originalAnswerUrl` 与 `references`。`usedCardIds` 必须属于该轮 `cards.fox`。

POST 成功：`{ "ok": true, "data": { "ok": true, "entry": {} }, "error": null }`。

GET 成功：`{ "ok": true, "data": { "history": [ { "entryId": "...", "goal": "...", "tried": "...", "analysis": "...", "next": "...", "time": "2026-12-01T13:00:00.000Z", "originalAnswerUrl": null, "references": [] } ] }, "error": null }`。

目标契约是由服务端匿名会话 Cookie 隔离同一浏览器的记录，并在刷新后通过 GET 恢复。后端 SQLite 文件持久化探索与手账；开发默认位于 `kanshan-snow-hut/data/kanshan.sqlite`，自托管时 API 和 worker 必须挂载同一持久卷并配置相同的绝对 `KANSHAN_DB_PATH`。浏览器模拟模式的 localStorage 记录只留在浏览器，不自动上传后端。

## 熬夜习惯统一演示案例

- 初始尝试方法：**“今晚12点把手机放到床够不到的地方”。**
- 反馈 A：**“放远手机后换平板继续刷”。**建议应针对换设备继续刷，例如将手机和平板都放到床够不到的地方。
- 反馈 B：**“没刷手机，但作业做到凌晨一点”。**建议应针对作业收尾，例如设置停止时间并将剩余任务安排到次日。
- 模拟卡片必须标 `demo: true`，模拟便签和记录须清楚标为模拟；不得称为真实知乎检索或真实 AI。模拟手账留在当前浏览器。

## 卡片结构

`cards.fox[]`：`id: string`、`title: string`、`summary: string`、`condition: string`、`reason: string`、`sourceUrl: string | null`、`demo: boolean`。无真实来源卡片 `sourceUrl` 应为 `null` 且 `demo: true`；真实来源卡片应提供原文 URL 并标记 `demo: false`。

`cards.user[]` 是用户侧反馈卡，字段为 `id: string`、`title: string`、可选 `note: string`、`demo: boolean`。用户侧选卡内容由前端并入 `feedback`，不作为看山卡 ID 发送。

## 错误响应

HTTP 错误或统一包 `ok: false` 时前端显示 `error.message`；错误码包括 `BAD_REQUEST`、`RETRIEVE_FAILED`、`INVALID_EXPLORE_ID`、`CARD_NOT_IN_EXPLORE`、`AUTH_REQUIRED`、`REQUEST_CONFLICT`、`RATE_LIMITED`、`EXPLORE_NOT_READY`、`SERVER_ERROR`。轮询收到 `status: "error"` 后停止并提供重试。交换反馈最多 2,000 个字符；探索和交换按匿名会话隔离，跨会话与不存在的探索统一返回 `INVALID_EXPLORE_ID`。本轮仍在探索或已失败时交换返回 HTTP 409 / `EXPLORE_NOT_READY`。

## 当前本地实现状态

- `/api/explore` 先将任务写入 SQLite 并立即返回 `exploreId`；`npm run worker` 独立进程按序读取任务并调用知乎搜索 API。worker 领取任务使用 120 秒租约，崩溃后租约过期可恢复，最多尝试两次；超过 5 分钟仍未领取的排队任务标为失败。
- 搜索先保留最多 5 条去重候选。独立的知识卡模型整理 0–3 张真实知乎卡；服务端校验本轮候选 ID 后补回真实原文链接，`cardsFound` 只计真实卡。
- `/api/status` 的可选 `cardMode` 为 `model`（外部模型整理卡）、`search_excerpt`（外部模型整理失败后使用搜索摘要）或 `null`（无卡）。搜索摘要卡的适用条件标为「原文未说明」。
- 知识卡整理使用独立外部模型配置，与 `/api/exchange` 的知乎直答配置分开。模型卡标题最多 16 字，方法摘要最多 60 字；模型只返回本轮候选来源 ID，链接由后端回填。接口适配器当前按 OpenAI 兼容 Chat Completions 实现，默认请求 JSON Schema；服务失败、输出不合格或来源 ID 无效时使用 `search_excerpt`。
- 搜索正常但零结果时，`/api/status` 返回 `status: "returned"`、`cardsFound: 0` 和空卡片数组。未配置凭据、上游失败或响应格式异常时返回 `status: "error"` 和中文 `message`，不会编造演示检索进度或卡片。
- 服务端从 `kanshan-snow-hut/.env.local` 的 `ZHIHU_ACCESS_SECRET` 读取知乎凭据。不得提交 `.env.local` 或在日志、界面中暴露凭据。
- `/api/exchange` 默认调用知乎直答 `zhida-fast-1p5`，读取本轮目标、反馈和已选卡片；通过 `ZHIHU_ZHIDA_MODEL` 配置模型。`ZHIHU_ZHIDA_MODE=demo` 才会启用规则样例，返回 `demo: true`；真实服务失败不会回退到样例。
- 服务端在 `kanshan-snow-hut/.env.local` 读取 `ZHIHU_ACCESS_SECRET`；可用 `ZHIHU_ZHIDA_MODEL` 切换模型、`ZHIHU_ZHIDA_MODE=demo` 显式打开规则样例。前端本地样例模式仍由 `frontend/.env.local` 的 `VITE_USE_MOCK` 控制。
- 匿名会话 Cookie 有效期 30 天；SQLite 按会话隔离探索和手账。服务重启后数据保留，匿名会话无法访问其他会话的探索或手账。
- 前端在请求前保存 requestId 和目标，取得 exploreId 后保存恢复指针。重新打开页面或页面等待超时后重试时，继续查询原任务。服务端明确返回失败或任务失效后，重试才用原目标提交新任务。页面关闭不取消服务端 worker。
- SQLite 需要 Node 24 长驻 API、worker 和共同持久卷。部署使用短生命周期函数或临时文件系统时，当前方案不能提供持久化保证。

## Agent Harness V0.1

Agent 开关启用时，已创建会话的聊天 GET/POST 成功响应可包含 `harness`，含 `phase`、`revision`、`facts`、`version`、`confirmedVersionId`。阶段包括 `DISCOVERY`、`PROPOSAL`、`PLAN_REVIEW`、`PRACTICING`。`facts` 保存可从用户消息逐字核实的证据及消息 ID。阶段用于恢复计划和展示操作。模型根据对话判断何时直接建议、追问、邀请或生成计划草案。

- 模型给出计划草案时，助手消息可包含 `plan` 和 `planVersion`。草案随会话保存，确认计划和开始实践使用各自的用户操作。其字段为 `planId`、`versionId`、`number`、`parentVersionId`、`sourceMessageId`。V1 的消息 ID 即计划 ID，各版本的消息 ID 即版本 ID。改版追加新消息，保留旧版本。
- `POST /api/conversation/practice` 支持 `{"action":"confirm_plan","conversationId":"…","versionId":"…"}`，返回当前 `harness`。确认只接受当前版本，可重复调用。
- 确认后，向同一路径提交 `{"conversationId":"…","versionId":"…","firstAction":"…"}` 创建实践。重复开始返回同一实践。版本过期或尚未确认返回 `409 PLAN_VERSION_CONFLICT`，他人版本返回 404。既有客户端使用 `messageId` 提交开始时，当前受控计划的确认和创建同一事务提交；旧会话兼容路径继续可用。
- SQLite v11 仅新增 `agent_harness`。原聊天、实践、探索、手账继续使用原表。旧会话读取默认初始阶段，历史计划仍按原契约读取。
- 开发环境通过 `x-kanshan-agent-debug: 1` 查看建议行为、执行行为、阶段、版本、拦截原因、检索状态、来源 ID、记忆 ID 和模型耗时。诊断不返回原始检索词或记忆正文。

### 高保真采风和实践复盘

- 确认计划只保存版本。确认开始实践后，`harness.exploration` 记录计划版本及 `exploreId`，并关联到同一实践。重复开始复用原任务。达到会话上限时返回 `reason: "busy"`，实践仍正常创建，用户可以稍后重试采风。
- 2026-12-06 的陪伴节奏修订将后台检索完成与雪屋叙事归来拆开：真实知乎卡片在前端暂存，按 `exploreId` 稳定计算 1–4 小时的归来时间；归来前雪屋、便签、背包和实践知识卡页不展示本轮收获。API 状态仍反映实际检索完成情况。归来时间计算、门控判断与计时心跳统一收敛到 `frontend/src/wireframe/practiceExploration.js`，前端 51 项测试（含归来门控 9 条边界）与 `vite build` 已通过。仅开发环境可加 `?devTools=1&returnPacing=fast|now` 压缩等待以便验收，页面会显式标注加速状态；正式默认 1–4 小时不变。改动仍未提交。
- `POST /api/conversation/practice` 接收 `{"action":"prepare_review","id":"…"}`，让已有服务端实践进入真实复盘页面，沿用原实践 ID 和反馈。
- `PUT /api/conversation/practice/review` 可加 `"finish": true`。事务内同时保存私人手账和结束实践，重复提交同一确认可恢复原结果。原先仅保存手账的调用仍可继续使用。

### 前端输入与归来提醒（2026-12-06 新增）

- 聊天输入新增可选语音识别：使用浏览器 `SpeechRecognition` / `webkitSpeechRecognition`，`lang=zh-CN`，识别结果合并进现有草稿而不是覆盖。不支持的浏览器隐藏麦克风按钮，文字输入链路不变；权限拒绝、无语音、网络失败、设备缺失均给出可操作提示。纯函数与错误映射位于 `frontend/src/services/speechInput.js`，生命周期在 `frontend/src/wireframe/useSpeechInput.js`。麦克风权限与中文识别效果需真机浏览器验收，尚未在浏览器中实测。
- 归来提醒为页内定时提示：仅在后台 `status: returned` 且到达故事归来时间时触发，按 `exploreId` 在本浏览器去重，跨刷新不重复；用户已授权时可附带一条浏览器系统通知，不主动索取权限，也没有外部推送服务。逻辑见 `frontend/src/wireframe/returnReminder.js`。

## 未实现与受限模块（能力边界）

以下能力不在当前交付范围内，不得把本地演示描述成已上线服务：

| 模块 | 当前状态 | 接入前置条件 |
|---|---|---|
| 知乎 OAuth / 正式账号 | 未实现。现有匿名 HttpOnly Cookie（30 天）仅做会话隔离，不等同于账号或知乎授权。 | 知乎开放平台应用 client_id/secret、备案回调域名、授权码 + `state` 防 CSRF、token 加密存储与刷新、会话绑定与退出。凭据只能放服务端本地环境，不得进 Git 或下发给浏览器。 |
| 自动发布到知乎 | 未实现。现有「公开经验帖预览」只做本地草稿、复制到剪贴板与打开知乎创作页，并明确标注「发布未确认 / 自报未核验」。 | 用户 OAuth 授权 + 知乎内容发布 API 权限；发布结果须以接口回执为准，不能由前端自报推断成功。 |
| 生产部署与线上监控 | 未完成。本机 `vite` + `next dev` 预览不代表部署或持久化。 | 独立部署与反向代理、持久化 SQLite 卷、`/api/health` 之外的指标/日志/告警、备份与回滚。 |
| 全量浏览器验收 | 未完成。 | 多 viewport、麦克风权限、通知授权、归来加速开关与实际等待、异常链路、不同匿名会话隔离的实机验收。 |

部署前可运行 `npm run check:config`（`kanshan-snow-hut/scripts/check-config.mjs`）自检必需环境变量、占位值、`KANSHAN_DB_PATH` 绝对路径与目录可写性；脚本只报告是否就绪，不打印任何凭据值，自检通过也不代表已部署或已上线。`--strict` 可用于 CI 门禁。
## HIG 前端联调接口

这些接口沿用统一响应包和当前浏览器的匿名 Cookie。所有对话、实践、问题和手帐均按匿名会话隔离。换设备或清除 Cookie 后，服务端无法找回原匿名会话。浏览器已有的本地数据需要前端另行迁移。

### 对话与计划

| 方法与路径 | 请求与响应 |
|---|---|
| `GET /api/conversations` | 按最后回复时间倒序返回 `conversations[{conversationId,title,preview,turnCount,updatedAt}]`。有对话主题时，`title` 和 `preview` 分别为主题标题和摘要。旧记录缺少主题时使用首条用户消息。支持 `limit`（默认 30，上限 100）和 `offset`，返回 `nextOffset` 或 `null`。 |
| `POST /api/conversation/regenerate` | 传 `{conversationId,requestId}`。保留最新一轮的用户消息，替换看山回复并返回这一轮。重复提交相同请求 ID 返回同一次生成结果，对话已更新时返回 409。 |
| `POST /api/conversation/experience` | 传 `{conversationId?,experience:{id?,exploreId?,title?,summary?},practice?}`。从当前会话的原对话和选中经验生成开场解读，返回 `{content,basis}`，`basis` 为 `excerpt` 或 `summary`。解读供打开经验时显示，不写入正式聊天轮次，也不修改实践。 |
| `POST /api/conversation` | 原 JSON 契约继续可用。传 `includeSuggestedActions: true` 让模型根据上下文返回 `suggestedActions`，每项含 `type`、`label`，问题或反馈带 `payload.text`。可传当前 `practiceId`，启用与该实践相关的反馈及调整建议。可用类型为 `create_plan`、`adjust_plan`、`save_question`、`save_feedback`。没有明确意图或识别服务不可用时返回空数组。建议不会自动保存数据。 |
| `POST /api/plan-draft` | 传 `{mode,messages,practice?,multiStage?,firstAction?}`。取最近 10 条对话，优先使用已配置的结构化模型。`create` 返回 `{title,goal,action,period,frequency}`。单阶段缺少周期或记录时机时，默认先试一次、尝试后记录。`multiStage: true` 时也返回 `stages[{name,goal,action,period}]`。`adjust` 需传已有 `practice.action`，返回 `{action,reason,changeLabel}`。每个匿名会话每分钟最多 8 次，超限返回 429。 |

新版 HIG 是默认入口，发送聊天消息时带 `useZhihuKnowledge: true`，使用独立于经典版 Agent Harness 的对话流程。可检索的问题会先根据上下文提炼通用关键词，查找知乎摘录，再结合相关内容回答。`assistantMessage.sources` 仅保存本轮采用且能在摘录中验证的 `{title,url,quote}`。`assistantMessage.knowledgeStatus` 为 `used`、`skipped`、`no_match` 或 `unavailable`，与消息一起保存并可从历史恢复。

`assistantMessage.conversationTopic` 为可选的 `{title,summary}`，基于上下文与上一次主题整理，随回复保存。HIG 的对话历史和「记为我的问题」共用此主题。新记录保存会话 ID，可从问题详情继续原对话。

`assistantMessage.practiceDecision` 可选。`{kind:"clarify",question}` 引导看山在回复里问一个关键问题。`{kind:"offer",firstAction}` 表示当前信息足够试一小步，前端可在回复完成后展示整理入口。`{kind:"draft",firstAction}` 表示用户已明确要求制定计划，前端自动调用 `/api/plan-draft` 生成待确认卡。两种入口均可传入 `firstAction`，由用户确认后才开始实践。

对话发送使用 `Accept: text/event-stream` 时，逐段收到 `event: delta`，数据为 `{type:"delta",delta}`。成功由 `event: done` 返回完整消息与标准响应包，失败由 `event: error` 返回 `status` 和 `envelope`。流式 HTTP 状态为 200，前端需读取终态事件判断成败。若模型只返回完整 JSON，则收到一个包含完整文本的 delta。使用 `Accept: application/x-ndjson` 时，逐行返回累计文本 `preview` 和带响应包的 `final`。两种流协议都支持 `stage` 事件（`searching` / `writing`）；检索依据核验通过后开始传输正文。中途取消会停止本次生成，恢复对话时以已保存的最终消息为准。

### 实践与手帐

`POST /api/share-draft` 接收 `{topic,goal,actualAction,records,assessment,attempted}`，产出可编辑的第一人称分享标题和正文 `{title,body}`。仅使用列出的实践字段，要求至少有一条实际做法或实践记录。接口只生成草稿。

| 方法与路径 | 请求与响应 |
|---|---|
| `GET /api/practices` | 返回 `{practices}`，可按 `?status=ready\|active\|paused\|ended` 筛选。 |
| `POST /api/practices` | 传 `{title,goal,action,period?,frequency?,status?,source?,conversationId?,stages?,id?}`，返回 `{practice}`。状态默认 `ready`，也可直接设为 `active`。带稳定的 `id` 可安全重试创建。 |
| `PATCH /api/practices/:id` | 更新标题、目标、周期、频率、提醒、草稿，或开始、搁置、继续实践。已开始的行动方案通过 `adjust` 修改，结束通过 `review`。 |
| `DELETE /api/practices/:id` | 删除未开始的实践，返回 `{deleted:true}`。 |
| `POST /api/practices/:id/records` | 传 `{text,version?,id?}`，返回 `{practice,record}`。以同一反馈 ID 重试不会追加重复记录。 |
| `POST /api/practices/:id/adjust` | 传 `{action,reason,changeLabel?}`，返回新版 `{practice}`。服务端保留旧行动和调整原因，实践状态维持进行中或搁置。 |
| `POST /api/practices/:id/review` | 传 `{summary,attempted,result,next}`，同一事务中结束实践并写入手帐，返回 `{practice,journalEntryId}`。再次请求返回原手帐编号。 |
| `PATCH /api/journal/:entryId` | 传 `{summary?,privateNote?}`，返回 `{entry}`。总结同时更新兼容字段 `analysis`。私人感想单列，公开预览仅应读取公开字段。 |
| `DELETE /api/journal/:entryId` | 删除指定手帐，返回 `{deleted:true}`。 |

### 背包、采风与陪伴

| 方法与路径 | 请求与响应 |
|---|---|
| `GET /api/questions` | 返回 `{questions}`。支持 `?status=all\|recorded\|pending\|archived`。 |
| `POST /api/questions` | 传 `{text,originMessage?,conversationId?,linkedPracticeId?,status?,id?}`，返回 `{question}`。 |
| `PATCH /api/questions/:id` | 传 `{text?,status?,linkedPracticeId?}`，返回 `{question}`。支持归档或恢复。 |
| `POST /api/explore` | 原请求可追加 `practiceId` 和 `topic`。传实践 ID 时须属于当前会话。worker 可通过 `EXPLORE_MIN_DELAY_MS` 设置最早开始时间，默认 0 毫秒。 |
| `GET /api/experiences` | 返回 `{cards,activeTasks}`。卡片含 `id,sourceCardId,exploreId,practiceId,topic,seen,hidden,broughtAt`。 |
| `PATCH /api/experiences/:cardId` | 传 `{seen?,hidden?}`，返回 `{card}`。路径使用 GET 返回的完整 `id`，引用采风原卡时用 `sourceCardId`。 |
| `POST /api/zhihu/parse` | 传 `{url}`。使用知乎搜索返回的同一条回答，返回 `{url,title,author,summary}`。作者或摘要未提供时为 `null`，搜索未命中精确回答时返回 404，前端可保留原链接。 |
| `GET /api/companion/status` | 返回 `{greetings,carePrompt}`。根据当前实践和未读采风卡返回文案。进行中实践超过三天未记录时可返回 `{practiceId,message}`，其余情况为 `null`。 |
