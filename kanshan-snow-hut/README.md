# 看山雪屋后端

Next.js App Router + TypeScript 后端，按仓库根目录的 [API.md](../API.md) 提供接口。知乎 Access Secret 和模型 API Key 尚未配置；当前检索卡和建议均为演示数据。

## 本地启动

```bash
npm ci
npm run dev
```

服务监听 <http://localhost:8787>，供 Vite 将 `/api` 代理到本服务。

## 接口状态

- `POST /api/goal`：确认目标并返回双方任务。
- `POST /api/explore`：创建一次演示检索并返回 `exploreId`。
- `GET /api/status?id=...`：返回标记为 `demo: true` 的演示卡；真实结果计数保持为 0。
- `POST /api/exchange`：根据反馈关键词返回不同的联调分析与建议，尚未调用大模型。
- `GET/POST /api/journal`：读取与保存手账。
- `GET /api/health`：简单健康检查，使用统一响应包装。

当前检索任务和手账使用进程内存存储，服务重启后会清空。尚未接入持久化数据库。
