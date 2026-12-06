# Cloudflare 部署指南与知乎 OAuth 说明

> 适用项目：知乎黑客松「看山雪屋」（`frontend/` Vite + React 前端 + `kanshan-snow-hut/` Next.js 后端）

---

## 一、架构说明：为什么不能直接把后端丢进 Cloudflare Workers？

本项目后端（`kanshan-snow-hut/`）依赖两项本地能力：
1. **本地文件型 SQLite**：`lib/store.mjs` 使用 `node:sqlite` 读写本地 `./data/kanshan.sqlite`。
2. **常驻后台 Worker**：`scripts/worker-supervisor.mjs` 作为独立守护进程轮询处理探索任务。

Cloudflare Workers 是无服务器（Serverless）边缘环境，**没有本地持久化文件系统，也不支持常驻后台进程**。比赛时间紧迫，不建议临时改写成 Cloudflare D1 + Queues，最稳妥的方案是：

- **前端 (`frontend/`)**：部署到 **Cloudflare Pages**（免费 HTTPS + 全球 CDN）。
- **后端 (`kanshan-snow-hut/`)**：继续运行在一直开机的本地电脑或云服务器上，通过 **Cloudflare Tunnel (`cloudflared`)** 映射到公网 HTTPS。
- **前后端打通**：通过 Cloudflare Pages Functions 把 `/api/*` 反向代理到 Tunnel 公网地址，前端代码无需改动、无跨域问题。

---

## 二、Cloudflare 控制台怎么选（部署前端 Pages）

登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)：

1. 左侧菜单进入 **Workers & Pages**（中文界面：**计算 (Workers) → Workers 和 Pages**）。
2. 点击右上角 **Create（创建）**。
3. **选择 Pages（不要选 Worker）**：
   - 在创建页面切换到 **Pages**（若界面将其放在页面下方 *"Looking to deploy Pages? Get started"*，点击该入口）。
4. 选择 **Connect to Git（连接 GitHub）**（若使用 `functions/` 做 `/api` 代理，推荐用 Git 部署或命令行 `wrangler pages deploy`）。
5. **构建配置（关键项）**：
   - **Project name**：自定义项目名（如 `kanshan-snow-hut`，生成 `https://kanshan-snow-hut.pages.dev`）
   - **Production branch**：主分支（如 `main`）
   - **Framework preset**：`Vite`
   - **Build command**：`npm run build`
   - **Build output directory**：`dist`
   - **Root directory（根目录）**：务必填写 `frontend`（否则会在仓库根目录找 `package.json` 导致构建失败）
6. 点击 **Save and Deploy** 完成前端部署。

---

## 三、后端详细启动步骤（Windows）

在运行后端的电脑或服务器上，打开终端进入 `kanshan-snow-hut` 目录：

### 1. 初始化环境与数据库
```powershell
cd F:\2026参加比赛\知乎黑客松\Zhihu-Hackthon\kanshan-snow-hut

# 复制环境变量模板并填入知乎 / 模型密钥
copy .env.example .env.local

# 安装依赖
npm ci

# 初始化 SQLite 数据库（生成 ./data/kanshan.sqlite）
npm run db:init

# 构建 Next.js 生产版本
npm run build
```

### 2. 启动后端服务与 Worker（需保持 2 个终端常驻）
- **终端 1：启动 Next.js 接口服务（监听 `8787` 端口）**
  ```powershell
  cd F:\2026参加比赛\知乎黑客松\Zhihu-Hackthon\kanshan-snow-hut
  npm run start
  ```
- **终端 2：启动后台探索 Worker**
  ```powershell
  cd F:\2026参加比赛\知乎黑客松\Zhihu-Hackthon\kanshan-snow-hut
  npm run worker
  ```

---

## 四、Cloudflare Tunnel (`cloudflared`) 暴露后端

### 原理简介
`cloudflared` 采用**主动出站连接（Outbound-only）**：本地客户端主动与 Cloudflare 边缘节点建立加密长连接，无需公网 IP 或路由器端口转发。外部请求先到达 Cloudflare 边缘节点（自动提供 HTTPS），再经隧道转发回本地 `http://localhost:8787`。

### 安装 `cloudflared`（Windows）
```powershell
winget install --id Cloudflare.cloudflared
```
*(安装后若提示找不到命令，重开一个终端窗口即可。)*

### 方式 A：Quick Tunnel（无域名，临时测试地址）
打开**终端 3**，执行：
```powershell
cloudflared tunnel --url http://localhost:8787
```
终端会输出一个随机公网地址，例如 `https://quiet-marble-otter.trycloudflare.com`。

> ⚠️ **注意**：Quick Tunnel 进程关闭或重启后域名会重新随机生成；比赛评审期间务必保证机器不断电、不休眠、进程不退出。

### 方式 B：Named Tunnel（有托管在 Cloudflare 的域名，固定地址，推荐）
1. 登录授权：
   ```powershell
   cloudflared tunnel login
   ```
2. 创建隧道（生成 `<Tunnel-UUID>` 与凭证 JSON）：
   ```powershell
   cloudflared tunnel create kanshan-api
   ```
3. 在 `C:\Users\<你的用户名>\.cloudflared\config.yml` 写入配置：
   ```yaml
   tunnel: <Tunnel-UUID>
   credentials-file: C:\Users\<你的用户名>\.cloudflared\<Tunnel-UUID>.json

   ingress:
     - hostname: api.你的域名.com
       service: http://localhost:8787
     - service: http_status:404
   ```
4. 绑定 DNS 并启动：
   ```powershell
   cloudflared tunnel route dns kanshan-api api.你的域名.com
   cloudflared tunnel run kanshan-api
   ```
   之后固定通过 `https://api.你的域名.com` 访问本地 `8787` 端口。

---

## 五、打通 Pages 前端与 Tunnel 后端

本地开发时 `frontend/vite.config.js` 将 `/api` 代理到 `localhost:8787`；线上部署到 Cloudflare Pages 后，通过 Pages Functions 接管 `/api/*` 转发：

1. 在 `frontend/functions/api/[[path]].js` 创建代理函数：
   ```javascript
   export async function onRequest(context) {
     const { request, params, env } = context;
     const backendBase = env.BACKEND_URL;
     if (!backendBase) {
       return new Response('Missing BACKEND_URL', { status: 500 });
     }

     const subPath = (params.path || []).join('/');
     const incomingUrl = new URL(request.url);
     const targetUrl = `${backendBase}/api/${subPath}${incomingUrl.search}`;

     return fetch(new Request(targetUrl, {
       method: request.method,
       headers: request.headers,
       body: request.method !== 'GET' && request.method !== 'HEAD' ? request.body : undefined,
       redirect: 'follow',
     }));
   }
   ```
2. 在 **Cloudflare Pages 项目页 → Settings → Environment variables** 中添加环境变量：
   - **Variable name**：`BACKEND_URL`
   - **Value**：填写你的 Tunnel 地址（如 `https://quiet-marble-otter.trycloudflare.com` 或 `https://api.你的域名.com`，**末尾不要带 `/`**）
3. 进入 **Deployments** 页面点击 **Retry deployment** 使环境变量生效。

---

## 六、什么是知乎 OAuth？

**OAuth（通常为 OAuth 2.0）** 是第三方授权登录协议，即常见的“使用知乎账号一键登录”。

### 基本流程
1. 用户点击“使用知乎登录”，前端跳转至知乎官方授权页面；
2. 用户确认授权后，知乎携带临时授权码 `code` 回调你的 `redirect_uri`；
3. 后端使用 `code` + 平台分配的 `Client ID` 与 `Client Secret` 向知乎换取 `access_token`，再拉取用户基础信息（昵称、头像、唯一标识等）完成登录。

### 对参赛提交的影响
- 比赛提交要求写明：**“推荐接入知乎 OAuth；设有登录功能须同步提供测试账号密码。”**
- **推荐接入，非强制必接**：若赛事官方已提供测试用 `Client ID / Client Secret` 及回调域名配置入口，接入可提升生态契合度；若项目本身无登录页（如基于 `session_id` 直接体验）或来不及申请凭证，不接也可正常提交。若自行实现了账号登录功能，务必在提交材料中附上评委可用的测试账号和密码。
