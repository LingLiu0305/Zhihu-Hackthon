# 看山雪屋

知乎黑客松项目。当前是 Next.js App Router + TypeScript 的联调起点，知乎搜索和大模型尚未接入。

## 本地启动

```bash
npm ci
npm run dev
```

打开 <http://localhost:3000>。需要 Node.js 20.9 或更高版本。

## API 联调

### GET /api/health

检查服务是否启动，返回：

```json
{ "ok": true }
```

### POST /api/explore

请求：

```json
{ "goal": "读论文更专注", "method": "尝试番茄钟" }
```

返回 `sourceMode: "sample"` 和 `sources` 发现卡数组。卡片链接是根据请求生成的知乎搜索页，不是实时检索结果；真实搜索接入后再替换为实际内容。

### POST /api/adjust

请求：

```json
{
  "goal": "读论文更专注",
  "method": "使用 25 分钟番茄钟",
  "explorationResult": "铃响时刚进入思路",
  "feedback": "固定铃声打断了阅读节奏"
}
```

返回 `nextAction`、`reason`、`sourceIds` 和 `uncertainty`。当前是固定样例，`sourceIds` 为空；真实模型接入后，引用 ID 必须来自本轮发现卡。

两个 POST 接口在缺字段或 JSON 格式错误时返回 HTTP 400。

## 环境变量

知乎 Access Secret 和模型 API Key 还未配置。后续真实接入时放在 `.env.local` 或部署平台的服务端环境变量中，不要提交密钥到仓库。
