# 看山雪屋前端（D）

## 已验证的运行环境

本交付在 Windows PowerShell、Node.js `v24.20.0` 和 npm `11.19.0` 下验证。使用 `npm.cmd` 可避免 PowerShell 对 `npm.ps1` 的执行策略拦截；不需要修改系统执行策略。

## 默认模拟模式

在一个终端中运行：

```powershell
cd C:\Users\lenovo\Documents\Zhihu-Hackathon-team\frontend
npm.cmd ci
npm.cmd run dev
```

Vite 默认监听 `http://localhost:5173`。`frontend/package.json` 与 `kanshan-snow-hut/package.json` 属于两个独立项目；请分别在各自目录安装依赖，不要在仓库根目录混用依赖。

## 模式切换

`frontend/.env.example` 不含密钥。首次运行可复制为本地文件：

```powershell
Copy-Item .env.example .env.local
```

默认值 `VITE_USE_MOCK=true` 使用本地演示流程与此浏览器的 localStorage 手账。设置为 `VITE_USE_MOCK=false` 后，前端请求同源 `/api` 并携带同源 Cookie，即连接后端模式。代码解析规则为：只有值精确等于字符串 `false` 时连接后端；未设置或其他值均使用模拟模式。改动 `.env.local` 后必须重启 Vite。

连接后端不代表真实 AI 或真实知乎检索。后端当前也可能返回 `demo: true` 演示卡片和规则建议。

## 启动后端进行联调

在另一个 PowerShell 终端中启动后端：

```powershell
cd C:\Users\lenovo\Documents\Zhihu-Hackathon-team\kanshan-snow-hut
npm.cmd ci
npm.cmd run dev
```

后端监听 `http://localhost:8787`。前端 Vite 配置会将 `/api` 代理到 `http://localhost:8787`；部署时 H5 与 `/api` 应同源。不要在前端目录运行后端命令，也不要在后端目录安装前端依赖。

如需用本地 H5 验证线上已有的知乎检索与回答，在 `frontend/.env.local` 中设 `VITE_USE_MOCK=false`，并把 `KANSHAN_DEV_API_TARGET` 设为线上 HTTPS 站点的根地址。浏览器继续向本地同源 `/api` 发送请求，由 Vite 转发给该站点。用 `/api/health` 检查代理是否连通。本地预览会话和线上站点直访问的浏览器会话各自独立。

## API 契约与限制

根目录 [API.md](../API.md) 是接口契约唯一维护版本，`frontend/API.md` 仅提供链接入口。新版 `POST /api/exchange` 要求 `exploreId`，`selectedCardIds` 仅为本轮 `cards.fox` 的选中 ID 数组且允许空数组；后端应校验任务与卡片归属。API 文档是目标契约，不代表后端实现已上线。后端会话隔离及持久化应以实际服务实现为准；后端当前进程内存手账重启会清空。后端不兼容新版契约时，连接模式下相关请求可能返回业务错误，前端会显示错误，不会将其伪装成成功。

模拟分析是基于反馈文本的演示规则，不是大模型。模拟卡片会标为“演示”，不计入真实检索数；模拟手账只保存在当前浏览器，不会自动上传。服务端数据来源、匿名会话隔离和持久化不能由前端连接状态推断。视觉素材仍为占位文件。

## 构建

```powershell
npm.cmd run build
```

生产构建输出到 `frontend/dist/`，该目录不应提交。
