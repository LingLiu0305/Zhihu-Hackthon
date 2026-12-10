#!/usr/bin/env bash
# ============================================================
# 看山雪屋 · 一键部署脚本（服务器端）
# 用法：sudo bash /opt/kanshan/repo/deploy.sh
# 作用：git pull 最新代码 → 前端构建 → 后端构建 → 同步到运行目录 → 重启服务
# 幂等：可重复执行，失败会在出错步骤停下（set -euo pipefail）
# ============================================================
set -euo pipefail

REPO_DIR="/opt/kanshan/repo"
RUN_BACKEND="/opt/kanshan/kanshan-snow-hut"     # systemd 指向的后端运行目录
RUN_FRONTEND="/opt/kanshan/frontend"            # nginx root 的前端运行目录
LOG_FILE="/opt/kanshan/deploy.log"

log() { printf '\033[1;34m[deploy]\033[0m %s\n' "$*" | tee -a "$LOG_FILE"; }
err() { printf '\033[1;31m[deploy]\033[0m %s\n' "$*" | tee -a "$LOG_FILE" >&2; }

log "===== 开始部署 $(date '+%F %T') ====="

# ---------- 1. 拉取最新代码 ----------
log "[1/5] git pull 最新代码…"
cd "$REPO_DIR"
git pull --ff-only origin main 2>&1 | tee -a "$LOG_FILE"
log "当前 HEAD: $(git log --oneline -1)"

# ---------- 2. 前端构建 ----------
log "[2/5] 前端构建（VITE_USE_MOCK=false 关闭演示模式）…"
cd "$REPO_DIR/frontend"
if [ ! -d node_modules ]; then
  log "  前端首次构建，安装依赖…"
  npm ci 2>&1 | tee -a "$LOG_FILE"
fi
VITE_USE_MOCK=false npm run build 2>&1 | tee -a "$LOG_FILE"

# ---------- 3. 后端构建 ----------
log "[3/5] 后端构建…"
# 先同步源码到运行目录（排除运行时数据）
log "  同步后端源码到运行目录（保留 data/.env.local）…"
sudo rsync -a --delete \
  --exclude='node_modules' \
  --exclude='.next' \
  --exclude='data' \
  --exclude='.env.local' \
  --exclude='.env' \
  --exclude='.git' \
  "$REPO_DIR/kanshan-snow-hut/" "$RUN_BACKEND/"

# 后端依赖：运行目录安装
cd "$RUN_BACKEND"
log "  安装后端依赖（如已有 node_modules 则跳过）…"
if [ ! -d node_modules ] || [ ! -f node_modules/.package-lock.json ]; then
  npm ci 2>&1 | tee -a "$LOG_FILE"
fi
log "  执行 next build…"
npm run build 2>&1 | tee -a "$LOG_FILE"

# ---------- 4. 前端产物同步到运行目录 ----------
log "[4/5] 同步前端产物到 nginx root…"
sudo rm -rf "$RUN_FRONTEND/dist"
sudo mkdir -p "$RUN_FRONTEND/dist"
sudo cp -a "$REPO_DIR/frontend/dist/." "$RUN_FRONTEND/dist/"
sudo chown -R ubuntu:ubuntu "$RUN_FRONTEND/dist"

# ---------- 5. 重启服务 ----------
log "[5/5] 重启 api 与 worker…"
sudo systemctl restart kanshan-api kanshan-worker
sleep 4
log "服务状态："
systemctl is-active kanshan-api kanshan-worker | tee -a "$LOG_FILE"

# ---------- 健康检查 ----------
log "健康检查…"
sleep 2
health="$(curl -s --max-time 10 http://127.0.0.1:8787/api/health 2>/dev/null || echo 'UNREACHABLE')"
log "API health: $health"

log "===== 部署完成 $(date '+%F %T') ====="
echo ""
log "✅ 线上地址：http://43.129.204.177/"
