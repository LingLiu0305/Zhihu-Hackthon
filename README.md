# 看山雪屋

知乎黑客松项目。接口契约见 [API.md](API.md)，Next.js 后端以 `8787` 端口提供接口，供前端 Vite 的 `/api` 代理调用。

## 本地启动

```bash
cd kanshan-snow-hut
npm ci
npm run dev
```

后端地址：<http://localhost:8787>。接口包括 `POST /api/goal`、`POST /api/explore`、`GET /api/status?id=...`、`POST /api/exchange` 和 `GET/POST /api/journal`。

当前知乎检索仍未接入，发现卡是明确标记的演示数据。手账暂存在后端进程内存中，重启服务后会清空。
