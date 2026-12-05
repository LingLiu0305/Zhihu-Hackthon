# 看山雪屋前端（V6.1）

## 1205 前端演示

从本目录启动，无需后端或凭据。

```bash
npm ci
VITE_USE_MOCK=true npm run dev -- --port 5177
```

打开 http://localhost:5177/。使用底部输入框进入聊天，使用「演示模式 → 模拟从知乎进入实践」体验草案、实践、复盘、手帐和分享。双背包和我的手帐也可从雪屋进入。首页看山角色是独立图层，可继续接动画。

实践与复盘在浏览器本地保存。语音转写和知乎站内入口暂未接入。公开帖由用户到知乎自行发布，应用只记录用户选择的状态。


## 环境

已验证的 Windows 环境为 Node.js 24.20.0、npm 11.19.0。PowerShell 下使用 `npm.cmd`，无需修改执行策略。前后端是两个独立项目，各自在自己的目录运行 `npm ci`，不要在仓库根目录混用依赖。

## 启动前端

```powershell
cd C:\Users\lenovo\Documents\Zhihu-Hackathon-release\frontend
Copy-Item .env.example .env.local # 首次运行；本地已有文件时不要覆盖
npm.cmd ci
npm.cmd run dev
```

Vite 固定监听 **http://localhost:5174**，并把同源 `/api` 代理至 `http://localhost:8787`。

## 启动后端

在另一个终端中：

```powershell
cd C:\Users\lenovo\Documents\Zhihu-Hackathon-release\kanshan-snow-hut
npm.cmd ci
npm.cmd run dev
```

后端在 8787 提供服务。若使用需要知乎直答的真实对话，后端本地 `.env.local` 必须配置 `ZHIHU_ACCESS_SECRET` 和可用模型；文件受忽略规则保护，不要提交。前后端依赖分别安装。

## 模式说明

`frontend/.env.example` 不含凭据。将其复制为 `.env.local` 后设置 `VITE_USE_MOCK=true`（默认）或 `false`。只有值精确为 `false` 时，旧版目标探索/交换/手账流程连接后端；其他值使用前端演示服务。修改后重启 Vite。

**V6.1 自然文字聊天始终调用服务端 `GET/POST /api/conversation`，不会因模拟开关或凭据缺失回退到 mock。** 服务端不可用或凭据未配置时，界面显示实际错误。聊天用服务端匿名会话 Cookie 恢复历史；浏览器只保存 conversationId、草稿、阅读位置及未完成重试信息。ConversationId 不是身份凭据。

后端返回演示卡、规则建议等内容时，连接成功不代表真实知乎检索或真实 AI。前端旧版目标探索仍可从背包单独打开，不是自然聊天的前置步骤。

## 首页与聊天视觉预览（1203 / 菜单 V1）

首页已接入菜单分层美术：资源存于 `public/assets/main-menu-v1/`，图片路径、853×1844 画布与可替换入口集中在 `src/sceneAssets.js`。背景、窗、便签、双背包、手账、看山和四个标签分层显示；没有叠加整页预览图。聊天输入是可编辑的真实 `textarea`，首页与聊天页共用同一份服务端 conversation 草稿和发送逻辑。开始聊天与连续对话使用同一个会话面板和历史消息；内容始终来自服务端，不使用设计稿里的示例消息或本地 mock 对话。

便签、双背包和手账沿用现有旧版入口与业务实现；“雪窗”有独立空状态面板，显示“雪窗功能正在准备中”，其最终用途仍待确认；历史及更多入口目前仅保留禁用槽位。首页输入仅在首页显示，打开其他功能面板时会隐藏；聊天页使用同一 conversation 草稿的聊天输入。录音/转写未接通，界面不提供假录音控件。当前美术是可替换的初版预览：菜单包说明部分图层由扁平原图抠取并补画，A 交付和新版 Figma 是可编辑低保真，不代表统一正式高保真验收或最终视觉冻结。

## 契约与限制

仓库根目录 [API.md](../API.md) 是唯一共享契约，`frontend/API.md` 仅是链接入口。conversation API 的请求、响应、冲突码和恢复规则以根目录契约及后端实现为准。匿名会话依赖同源 Cookie；会话隔离和数据库生命周期由后端负责，前端不宣称私有或永久保存。

开发环境通过 Vite 代理；部署 H5 与 `/api` 应保持同源。未实现的录音/转写与 Reaction 不可用。1203 三个核心节点已读取并作为视觉依据；跨尺寸实际浏览器交互检查需在预览环境继续验收。

## 构建

```powershell
npm.cmd run build
```

构建产物位于 `dist/`，不应提交。
