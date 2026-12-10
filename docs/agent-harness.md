# 看山 Agent Harness V0.1

## 原有链路与复用

- `app/api/conversation/route.ts` 负责匿名会话、消息去重、增量摘要和记忆更新。Harness 接在模型应答与保存会话之间。
- `lib/agent.ts` 和 `lib/card-model.ts` 已负责结构化模型请求、记忆选择和内容生成。`lib/zhihu-search.ts` 已连接知乎开放平台 HTTP API。本版沿用同一检索客户端。
- `lib/store.mjs` 已使用 SQLite 事务保存聊天和实践，并向新版雪屋提供统一实践数据。知识卡探索、后台任务、选卡、复盘和私人手账沿用原接口。
- `ConversationPlanCard.jsx` 原来从助手消息读取计划并以消息 ID 开始实践。现在同一消息 ID 也作为不可变的计划版本 ID。

## 状态和行为

看山根据对话决定直接给建议、追问、邀请共同规划或生成计划草案。用户已经给出的时长、频率和其他偏好作为约束，后端按用户原话核实这些事实。

| 用户或模型事件 | 后端执行 |
| --- | --- |
| 模型直接回复或提问 | 保留回复，记录可核实的用户原话 |
| 模型邀请共同拟计划 | 记录邀请，供界面显示相应操作 |
| 用户暂缓计划 | 收起邀请，保留历史 |
| 模型生成或修订草案 | 校验结构、关联计划版本。明确指定单步时，保留其余步骤 |
| 用户确认当前版本 | 记录所选版本，保持 PLAN_REVIEW |
| 用户开始已确认版本 | 同一事务写入实践和 PRACTICING 状态 |
| 重复开始同一版本 | 返回同一实践 |

后端只使用本轮检索候选中的链接。草案随聊天保留，实践写入仍由用户确认和开始操作触发。模型输出无效时原请求可重试。

## 实现文件

- `kanshan-snow-hut/lib/agent-harness.ts` 对话状态记录、计划版本和单步改版。
- `kanshan-snow-hut/lib/agent.ts` 模型结构、上下文划分、检索策略与来源校验。
- `kanshan-snow-hut/lib/store.mjs`、`store.d.mts` SQLite v11、会话状态比较、版本归属、确认与事务。
- `kanshan-snow-hut/app/api/conversation/route.ts`、`practice/route.ts`、`lib/api-response.ts` 聊天回复、开发诊断、确认和开始实践接口。见 [API.md](../API.md)。
- `frontend/src/components/ConversationPlanCard.jsx`、`wireframe/Snowhouse.jsx`、两个对话 hook 及 `services/conversation*.js` 恢复状态、计划选择、主动调整和显示约束。
- `kanshan-snow-hut/tests/conversation.test.mjs`、`frontend/tests/conversation-api.test.mjs` 确定性和界面层回归。
- `kanshan-snow-hut/scripts/agent-harness-eval.mjs` 使用真实模型和知乎的合成会话评估，SQLite 写入临时数据库。

## 验收命令

```sh
cd kanshan-snow-hut
npm test
npm run lint
./node_modules/.bin/tsc --noEmit
node --env-file-if-exists=.env.local scripts/agent-harness-eval.mjs
```

```sh
cd frontend
node --test tests/*.test.mjs src/wireframe/*.test.mjs
npm run build
```

回归测试覆盖直接建议、既定时长、草案确认和版本链、单步改版、持久化、重试及会话隔离。真实评估逐案记录模型 ID、输入、输出、是否使用知乎及通过结果。自然度需结合实际回复判断。

指定序号的单步修改由后端限制改动范围。P2 的 Trace 页面、自动 Prompt 对比和动态任务规划留待后续。

## 验收记录

以下为首版 Harness 的历史验收结果。

- 后端 70 项、前端 24 项自动化测试通过。ESLint、TypeScript、Next.js Webpack 生产构建及 Vite 生产构建通过。
- 手机尺寸的浏览器用真实模型确认了先聊、邀请、V1、追问修改、V2、刷新和仅使用已确认的 V2 开始实践。
- 旧联调 SQLite 副本从 v10 升到 v11，迁移前后均有 32 轮聊天、6 条统一实践、6 条 Agent 实践关联和 5 条手账。
- 最后一次真实模型评估使用 `gpt-6.1-terra`，8/8 通过。明确要求查知乎的场景引用了两个真实来源。真实模型用个性化追问承接用户想保留睡前私人时间的处境，并用用户新给的 20 分钟约束覆盖旧偏好。评估日志只含合成对话，来源 URL 保留原文路径。见 [逐案输出](agent-harness-live-eval.jsonl)。
- 较早的真实评估出现过上游模型 502。真实评估命令遇到 502 或 504 时使用同一请求 ID 重试一次，失败信息会记入日志。联调中的单轮对话约 6–11 秒，页面仍等整轮响应。
