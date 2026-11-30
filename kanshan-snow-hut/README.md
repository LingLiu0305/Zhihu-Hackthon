# 看山雪屋后端

Next.js App Router + TypeScript 后端，按仓库根目录的 [API.md](../API.md) 提供接口。当前是阶段 2 的无密钥样例流程，未接入知乎搜索或大模型。

## 本地启动

```bash
npm ci
npm run dev
```

服务监听 <http://localhost:8787>，供 Vite 将 `/api` 代理到本服务。

## 当前样例行为

- 探索返回两张熬夜主题演示卡，均为 `demo: true`、`sourceUrl: null`；`cardsFound` 仍为 0。
- 交换分析基于本轮目标、反馈和本轮选中卡片；当前按反馈类型使用演示规则，不代表真实模型生成。
- 手账使用后端签发的 HttpOnly 匿名会话 Cookie 隔离，当前只存在进程内存中。刷新后同一会话可读取；重启服务后清空。
- 由于还没有持久化存储，这一阶段的手账仅供本机临时演示，不应展示为跨重启的私人记录。
