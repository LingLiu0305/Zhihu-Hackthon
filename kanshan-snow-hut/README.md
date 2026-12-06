# 看山雪屋后端

Next.js App Router + TypeScript 后端，按仓库根目录的 [API.md](../API.md) 提供接口。知乎探索使用知乎搜索 API，并通过可配置的外部模型整理知识卡；交换分析仍使用知乎直答 `zhida-fast-1p5`。

## 本地启动

```bash
npm ci
npm run db:init
```

在第一个终端启动 API：

```bash
npm run dev
```

在第二个终端启动探索 worker。进程异常退出后会由本地守护脚本自动重启：

```bash
npm run worker
```

在第三个终端启动 H5：

```bash
cd ../frontend
npm ci
npm run dev
```

服务监听 <http://localhost:8787>，供 Vite 将 `/api` 代理到本服务。

在启动前，将服务端凭据写入 `.env.local`：

```text
ZHIHU_ACCESS_SECRET=你的知乎开放平台AccessSecret
ZHIHU_ZHIDA_MODE=api
ZHIHU_ZHIDA_MODEL=zhida-fast-1p5
KANSHAN_CARD_MODEL_BASE_URL=https://服务商提供的兼容接口/v1
KANSHAN_CARD_MODEL_ID=服务商提供的模型ID
KANSHAN_CARD_MODEL_API_KEY=你自己的模型APIKey
KANSHAN_CARD_MODEL_JSON_SCHEMA=true
# 可选：数据库的绝对路径；不设置时写入 ./data/kanshan.sqlite
# KANSHAN_DB_PATH=/absolute/path/to/kanshan.sqlite
```

搜索和直答共用服务端 `ZHIHU_ACCESS_SECRET`。`.env.local` 不应提交到 Git。

探索知识卡使用独立的 `KANSHAN_CARD_MODEL_*` 配置，不复用知乎 Access Secret。接口适配器目前要求服务商提供 OpenAI 兼容的 Chat Completions 地址：填写 Base URL（例如服务商提供的 `/v1` 根地址），适配器会请求其 `/chat/completions`；若提供的地址已以 `/chat/completions` 结尾则直接使用。API Key 只在本地 `kanshan-snow-hut/.env.local` 中填写。`npm run worker` 通过 `--env-file-if-exists=.env.local` 加载这些变量。

适配器默认发送严格 JSON Schema (`response_format: json_schema`)。若服务商不支持，可设 `KANSHAN_CARD_MODEL_JSON_SCHEMA=false`，仍由服务端解析和校验 JSON。真实模型服务失败或来源/字段校验不通过时，worker 使用 `search_excerpt` 回退，不生成演示模型卡。

设置 `ZHIHU_ZHIDA_MODE=demo` 可显式使用本地规则样例；默认值 `api` 会调用知乎直答，上游失败时返回错误，不会静默回退。`ZHIHU_ZHIDA_MODEL` 可切换为当前账号获授权的知乎直答模型。

V6.1 文字对话使用 `GET/POST /api/conversation`，契约见根目录 [API.md](../API.md#v61-文字对话)。本地联调只需启动 API、设置服务端 `ZHIHU_ACCESS_SECRET`，并使用支持上下文的 `ZHIHU_ZHIDA_MODEL`（默认 `zhida-fast-1p5`）。对话直接调用知乎直答，上游失败返回错误，`ZHIHU_ZHIDA_MODE` 仅作用于交换分析。对话记录随现有 SQLite 数据库保存，API 启动时自动执行新增表迁移。

## 基础 Agent 联调

在后端 `.env.local` 设置 `KANSHAN_AGENT_ENABLED=true`，并配置可用的 `ZHIHU_ACCESS_SECRET` 和 `KANSHAN_CARD_MODEL_BASE_URL`、`KANSHAN_CARD_MODEL_API_KEY`、`KANSHAN_CARD_MODEL_ID`。Agent 复用已有的 OpenAI 兼容 JSON 模型客户端；知乎搜索仍由开放平台提供。重启后端后，从现有 H5 首页的文字聊天输入发送消息，或运行：

```bash
node scripts/agent-chat.mjs http://127.0.0.1:8787
```

CLI 的 `/new` 在同一匿名用户下开启新会话，`/history` 恢复当前会话，`/memories` 查看长期记忆，`/clear` 清除本会话身份下的长期记忆。CLI 退出后不保留 Cookie。开发模式会输出不含 Cookie 的诊断信息。知识卡 Worker 继续独立运行，聊天 Agent 无需等待它。

手账保存可带 `entryId`、`exploreId` 与 `usedCardIds`。前端应在重试时复用 `entryId`，保存成功后使用服务端返回的 `entry` 更新列表。服务端会从本轮探索记录补入原回答地址和引用卡片快照，旧条目仍可读取。交换分析可带 `attemptedAction`，将用户实际尝试的方法一并交给知乎直答。

`npm run worker` 与 `npm run db:init` 会读取 `.env.local`，因此 API 和 worker 会使用同一个 `KANSHAN_DB_PATH`。部署环境应直接注入环境变量并为数据库目录挂载持久卷。

## 当前行为与限制

- `/api/explore` 使用本轮目标搜索最多 5 条候选，再由知乎直答整理 0–3 张知识卡。卡片 `demo: false`，原文链接由服务端按本轮候选 ID 回填。`cardsFound` 只统计真实卡片；零结果正常返回空卡片数组。
- `/api/status` 可选返回 `cardMode`：`model` 表示外部模型整理卡，`search_excerpt` 表示外部模型整理失败后返回搜索摘要卡，`null` 表示没有卡片。摘要卡将适用条件标为「原文未说明」。
- 知乎上游失败时，探索状态为 `error` 并提供可展示的重试说明。
- 交换分析只向模型传入本轮目标、用户反馈和本轮选中的知识卡；验证 `usedCardIds` 只能引用已选卡片。规则样例需显式设置 `ZHIHU_ZHIDA_MODE=demo`，响应会标记 `demo: true`。
- API 与探索 worker 共享 SQLite 文件，默认路径为 `./data/kanshan.sqlite`；可用 `KANSHAN_DB_PATH` 指定绝对路径。数据库初始化可重复运行。
- 目标确认时服务端签发 30 天 HttpOnly 匿名会话 Cookie。探索和手账按会话隔离并保存到 SQLite；重启 API 或 worker 后记录仍在。
- 探索通过独立 worker 执行；API 入队后立即返回 `exploreId`。worker 异常退出时，任务租约过期后可重新领取，最多尝试两次。
- 本方案要求 Node 24 长驻 API、worker 和同一持久卷；临时文件系统或仅短生命周期的函数部署不能提供重启持久性。
