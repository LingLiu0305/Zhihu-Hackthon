# 看山雪屋

知乎黑客松项目。当前仓库包含一个 Next.js + TypeScript 应用，知乎搜索与大模型接口暂用联调样例。

## 本地启动

```bash
cd kanshan-snow-hut
npm ci
npm run dev
```

打开 <http://localhost:3000>。

## 当前接口

- `GET /api/health`：服务健康检查
- `POST /api/explore`：返回标记为 `sample` 的知乎发现卡
- `POST /api/adjust`：返回联调用下一步建议样例

详细请求字段和响应示例见 [应用 README](kanshan-snow-hut/README.md)。
