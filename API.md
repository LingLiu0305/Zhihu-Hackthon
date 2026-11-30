# 看山雪屋前后端 API 契约（D ↔ E）

> 本文记录 D/E 双方确认的目标契约，不表示后端已完成实现或已部署。新增的 exchange 字段、匿名会话隔离与持久化方案须由 E 核对当前实现。

## 全局约定

- HTTP + JSON，UTF-8，`Content-Type: application/json`。成功与失败均使用 `{ "ok", "data", "error" }` 返回包。
- 成功示例：`{ "ok": true, "data": {}, "error": null }`。业务失败示例：`{ "ok": false, "data": null, "error": { "code": "BAD_REQUEST", "message": "请求无效" } }`。
- 开发环境 Vite 将 `/api` 代理到 `http://localhost:8787`；部署时 H5 与 `/api` 同源，以便使用服务端匿名会话 Cookie。
- 无真实来源的卡片必须 `demo: true`，不得宣传为真实知乎检索或真实 AI 结果。`demo: true` 卡不计入真实 `cardsFound`。

## 双方确认的目标契约

### 1. `POST /api/goal` — 确认共同目标

请求：`{ "question": "string", "link": "string（可选）" }`。

成功响应 `data` 包含 `goal: { question: string, intent: string }` 和 `tasks: { user: string, fox: string }`。用户确认服务返回的目标与双方任务后，前端才启动探索。

### 2. `POST /api/explore` — 启动新一轮探索

请求：`{ "goal": { "question": "string", "intent": "string" } }`。

成功响应：`{ "ok": true, "data": { "exploreId": "exp_..." }, "error": null }`。`exploreId` 唯一标识本轮目标及本轮卡片。

### 3. `GET /api/status?id={exploreId}` — 获取本轮状态

正常完成时（包括零结果）必须返回 `status: "returned"`；上游失败返回 `status: "error"`，并提供可展示的 `message`。前端在 `returned` 或 `error` 后停止轮询，`error` 时允许用户重试。前端轮询超时明确显示超时，不得当作成功；新一轮探索、离开应用页面或应用卸载时取消旧轮询，单独关闭屋内浮层不取消轮询。

`data` 字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `status` | string | `exploring` / `returned` / `error`（兼容状态可含 `idle`） |
| `location` | string | 当前探索位置，可为空 |
| `currentTask` | string | 当前任务描述 |
| `cardsFound` | number | 本轮真实检索卡片数，不含演示卡 |
| `cards` | object | 完成时返回 `{ "user": [], "fox": [] }`；零结果仍返回空数组 |
| `message` | string | `status: "error"` 时的失败原因 |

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
| `goal` | object | 否 | `{ "question": "string", "intent": "string" }`；后端以 `exploreId` 对应的本轮目标与卡片为准 |

后端须验证 `exploreId` 有效，并校验每个卡片 ID 属于该轮任务。不属于本轮的卡片或无效任务应返回明确业务错误（例如 `INVALID_EXPLORE_ID`、`CARD_NOT_IN_EXPLORE`），不可静默使用其他轮次的数据。

成功响应 `data`：

```json
{
  "analysis": "根据实际反馈分析本次情况。",
  "suggestion": "今晚先设定收尾时间，并把手机放到床够不到的地方。",
  "reason": "建议应对应用户反馈和本轮实际引用的知识卡。",
  "usedCardIds": ["f1"]
}
```

`analysis`、`suggestion`、`reason` 必须返回；`usedCardIds: string[]` 可选，仅包含实际引用的本轮看山卡片 ID，无引用时可返回 `[]`。A/B 演示反馈需分别产生针对换设备继续刷、作业收尾的分析和建议；演示规则不是大模型结论。

### 5. `GET /api/journal`、`POST /api/journal` — 读取与保存手账

仅用户明确接受或确认下一步后，前端才 POST 保存。保存请求保留现有字段：

```json
{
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

POST 成功：`{ "ok": true, "data": { "ok": true }, "error": null }`。

GET 成功：`{ "ok": true, "data": { "history": [ { "goal": "...", "tried": "...", "analysis": "...", "next": "...", "time": "2026-12-01T13:00:00.000Z" } ] }, "error": null }`。

目标契约是由服务端匿名会话 Cookie 隔离同一浏览器的记录，并在刷新后通过 GET 恢复。具体持久化存储由 E 落实；若当前仅存进程内存，服务重启会丢失；若尚未实现会话隔离，记录会被共享。不得将未实现的隔离或持久化描述为已上线。浏览器模拟模式的 localStorage 记录只留在浏览器，不自动上传后端。

## 熬夜习惯统一演示案例

- 初始尝试方法：**“今晚12点把手机放到床够不到的地方”。**
- 反馈 A：**“放远手机后换平板继续刷”。**建议应针对换设备继续刷，例如将手机和平板都放到床够不到的地方。
- 反馈 B：**“没刷手机，但作业做到凌晨一点”。**建议应针对作业收尾，例如设置停止时间并将剩余任务安排到次日。
- 模拟卡片必须标 `demo: true`，模拟便签和记录须清楚标为模拟；不得称为真实知乎检索或真实 AI。模拟手账留在当前浏览器。

## 卡片结构

`cards.fox[]`：`id: string`、`title: string`、`summary: string`、`condition: string`、`reason: string`、`sourceUrl: string | null`、`demo: boolean`。无真实来源卡片 `sourceUrl` 应为 `null` 且 `demo: true`；真实来源卡片应提供原文 URL 并标记 `demo: false`。

`cards.user[]` 是用户侧反馈卡，字段为 `id: string`、`title: string`、可选 `note: string`、`demo: boolean`。用户侧选卡内容由前端并入 `feedback`，不作为看山卡 ID 发送。

## 错误响应

HTTP 错误或统一包 `ok: false` 时前端显示 `error.message`；建议错误码包括 `BAD_REQUEST`、`RETRIEVE_FAILED`、`INVALID_EXPLORE_ID`、`CARD_NOT_IN_EXPLORE`、`AUTH_REQUIRED`、`SERVER_ERROR`。轮询收到 `status: "error"` 后停止并提供重试。

## 当前实现状态（待 E 核对）

本地阶段 2 已实现：`/api/exchange` 按 `exploreId` 读取本轮目标和卡片，并校验选中卡片归属；服务端签发 HttpOnly 匿名会话 Cookie，当前进程内按会话隔离手账，同一会话刷新后可读取。手账尚未接入持久化存储，服务重启后会丢失，因此当前仅供临时演示，不能展示为跨重启的私人记录。探索卡和交换分析目前均为熬夜主题演示数据，不是实时知乎结果或大模型输出。
