# 1205 新版实践联调

实现分支为 `work/e-1205-practice-api`，以 D 的 `work/d-1205-integration` 提交 `71a9625` 为基线。

`VITE_USE_MOCK=false` 时，双背包里的「我的实践」从 SQLite 加载。确认方案、开始、保存反馈、确认改案、搁置、继续、删除与撤销都在收到服务端回执后更新界面。结束实践时，状态与已提交复盘在同一笔写入中保存。实践计划的编辑草稿、输入中的反馈、手帐初稿和分享状态保存在浏览器。旧演示实践仍可在模拟模式查看，切到联调模式时不会自动上传这些记录。

## 启动

使用 Node.js 24 LTS。在两个终端分别从仓库根目录执行以下命令。如果已有 SQLite 文件，可把 `KANSHAN_DB_PATH` 设为该文件的绝对路径。后端启动时自动迁移既有数据库。下例使用独立联调库。

```bash
cd kanshan-snow-hut
npm ci
KANSHAN_DB_PATH="$PWD/data/practice-integration.sqlite" npm run dev
```

```bash
cd frontend
npm ci
VITE_USE_MOCK=false npm run dev
```

打开 <http://localhost:5174>。Vite 将同源 `/api` 请求代理到 `8787`。实践接口直接读写 SQLite，可在没有模型密钥、知乎密钥和采风 worker 的环境中联调。普通聊天和采风仍使用各自的配置。浏览器先 GET 获取或复用 30 天匿名会话 Cookie `kanshan_session`，写请求继续使用同一个 Cookie。更换浏览器、清除 Cookie 或改用另一个主机名会看到另一个匿名会话的数据。

## 接口契约

| 方法 | 请求 | HTTP 200 的 `data` |
| --- | --- | --- |
| `GET /api/practices` | 无参数 | `{ practices: Practice[] }`，按首次创建顺序倒序，包含当前会话所有可见实践 |
| `PUT /api/practices` | `{ revision, practice }` | `{ practice: Practice }`，使用响应中的版本继续编辑 |
| `DELETE /api/practices` | `{ id, revision }` | `{ id, revision }`，返回删除后的版本，可用于撤销 |

写请求使用 `Content-Type: application/json`，请求体上限 8 MiB。成功包为 `{ ok: true, data, error: null }`。失败包为 `{ ok: false, data: null, error: { code, message } }`。响应带 `Cache-Control: private, no-store`。

- 第一次保存使用客户端生成的稳定 `id` 和 `revision: 0`。后续 PUT 发送完整实践文档，外层 `revision` 使用最后一次成功响应的版本号。提交后才更新列表。
- 同一版内容的无变化保存保留版本号。成功后的紧接重放可复用原回执版本。同一个版本提交不同内容，或已有更新时重放旧版本，返回 409。遇到网络超时，先原样重试上次请求。收到 409 后重新加载列表，用最新版本继续编辑。
- 只可删除 `ready` 实践。撤销时用原文档和 DELETE 返回的版本号 PUT。删除后的文档用于支持撤销及请求重放。
- 状态依次由 `ready` 到 `active`。进行中可切换 `paused`，从搁置中恢复为 `active`。进行中或搁置中可提交复盘并进入 `ended`。结束后的文档可读。
- 文档需要 `id`、非空 `title`、非空 `action`、`status`、`records` 和 `versions`。标题最多 200 字符，行动和反馈各最多 8,000 字符。实践和记录 ID 使用 1–80 位字母、数字、下划线或连字符。
- 可选字段包括 `draftId`、`period`、`frequency`、`reminder`、`careDeferredUntil`（毫秒时间戳）、`source: { id, title, url?, summary?, userExcerpt?, demo? }`。来源 URL 接受 HTTPS 知乎域名。来源和用户摘录随确认后的方案保存。
- `records` 最多 500 项，格式为 `{ id, text, time, version, sourceMessageId? }`。同一实践内的记录 ID 和来源消息 ID 不可重复。首次方案为第 1 版。历史 `versions` 最多 100 项，格式为 `{ version, from, to, reason, time }`，按被替换版本从 1 连续编号。反馈和历史版本只追加。
- 开始时提交 ISO 日期时间 `startedAt`，恢复时可提交 `resumedAt`。结束时必须同时提交 `endedAt` 和 `review: { attempted, result, next, summary }`。输入草稿、手帐私记和公开预览字段由前端保留。

| HTTP | 错误码 | 触发示例 |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | 空标题、未知状态、格式不合法、结束时缺少复盘 |
| 404 | `PRACTICE_NOT_FOUND` | 更新或删除不存在的实践，或尝试访问另一个会话的 ID |
| 409 | `REQUEST_CONFLICT` | 用旧版本覆盖新版本 |
| 409 | `PRACTICE_STATE_CONFLICT` | 删除进行中的实践、改写已保存的历史、跳过开始直接结束 |
| 500 | `SERVER_ERROR` | SQLite 暂时无法访问，可保留原请求重试 |

## 请求示例

先取匿名会话，再创建实践。重复执行同一条 PUT 将返回相同版本。示例写入测试库。

```bash
curl -sS -c /tmp/e1205-cookie http://localhost:5174/api/practices
curl -sS -b /tmp/e1205-cookie -H 'Content-Type: application/json' \
  -X PUT http://localhost:5174/api/practices \
  --data '{"revision":0,"practice":{"id":"practice-e1205-example","title":"调整阅读节奏","action":"读两段后休息","status":"ready","records":[],"versions":[]}}'
```

```json
{"ok":true,"data":{"practice":{"id":"practice-e1205-example","title":"调整阅读节奏","action":"读两段后休息","status":"ready","records":[],"versions":[],"revision":1}},"error":null}
```

使用同一 Cookie、同一个 ID 和 `revision: 0` 提交不同标题，将收到 HTTP 409。

```json
{"ok":false,"data":null,"error":{"code":"REQUEST_CONFLICT","message":"实践已更新，请重新加载后再提交。"}}
```

## 联调用例

```bash
node kanshan-snow-hut/scripts/smoke-practices.mjs http://localhost:5174
```

脚本经 Vite 代理验证匿名 Cookie、创建和原样重试、编辑、删除与撤销、开始、反馈与重复反馈请求、搁置期间调整、恢复、结束与读取复盘，以及 400、404 和 409。每次运行使用新会话。

| 页面操作 | 预期 |
| --- | --- |
| 内容演示 → 模拟从知乎进入实践 → 带进雪屋 → 确认保存 | 进入未开始详情，刷新后在「我的实践」重新打开，能看见方案与来源 |
| 开始 → 记录真实情况 → 保存 → 刷新 | 详情为进行中，时间线仅有一条所提交反馈，反馈标记原方案版本 |
| 搁置 → 搁置期间调整 → 确认改案 → 继续 | 采用改案后仍为搁置，旧反馈和原方案保留，继续后为进行中 |
| 结束并复盘 → 填完提交 → 刷新 | 实践仍为已结束，可以继续在浏览器准备手帐初稿 |
| 在 DevTools 阻断 PUT，保存反馈，再恢复网络并重试 | 页面保留输入并显示失败，恢复后同一请求只写入一条反馈 |
| 用无痕窗口打开「我的实践」 | 看不到原窗口的实践 |
