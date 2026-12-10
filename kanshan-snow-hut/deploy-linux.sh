#!/usr/bin/env bash
# 看山雪屋后端 —— 云服务器（Linux）启动脚本
# 替代交接文档第三节的 Windows PowerShell 命令。在云服务器上以 root 或普通用户运行。
#
# 用法：
#   ./deploy-linux.sh setup     # 首次：装依赖 + 初始化数据库 + 生产构建
#   ./deploy-linux.sh start     # 启动后端（Next.js 8787 + 常驻 worker），进程放后台
#   ./deploy-linux.sh stop      # 停止后端与 worker
#   ./deploy-linux.sh status    # 查看进程与健康状态
#   ./deploy-linux.sh logs      # 查看后端日志（tail）
#
# 依赖：Node.js >= 20（Next 16 要求），npm
set -euo pipefail

cd "$(dirname "$0")"
PORT="${PORT:-8787}"
LOG_DIR="./data/logs"
mkdir -p "$LOG_DIR"

API_PID_FILE="$LOG_DIR/api.pid"
WORKER_PID_FILE="$LOG_DIR/worker.pid"

log() { printf '\033[1;34m[deploy]\033[0m %s\n' "$*"; }
err() { printf '\033[1;31m[deploy]\033[0m %s\n' "$*" >&2; }

cmd_setup() {
  log "检查 Node 版本…"
  node -v
  log "安装依赖…"
  npm ci
  log "初始化数据库…"
  npm run db:init
  log "生产构建…"
  npm run build
  log "setup 完成。下一步：编辑 .env.local 填入凭据后运行 ./deploy-linux.sh start"
}

start_api() {
  if [ -f "$API_PID_FILE" ] && kill -0 "$(cat "$API_PID_FILE")" 2>/dev/null; then
    log "API 已在运行（PID $(cat "$API_PID_FILE")）"
    return
  fi
  log "启动 Next.js API（端口 $PORT）…"
  nohup npm run start >"$LOG_DIR/api.log" 2>&1 &
  echo $! >"$API_PID_FILE"
  log "API PID $(cat "$API_PID_FILE")，日志 $LOG_DIR/api.log"
}

start_worker() {
  if [ -f "$WORKER_PID_FILE" ] && kill -0 "$(cat "$WORKER_PID_FILE")" 2>/dev/null; then
    log "Worker 已在运行（PID $(cat "$WORKER_PID_FILE")）"
    return
  fi
  log "启动后台探索 Worker…"
  nohup npm run worker >"$LOG_DIR/worker.log" 2>&1 &
  echo $! >"$WORKER_PID_FILE"
  log "Worker PID $(cat "$WORKER_PID_FILE")，日志 $LOG_DIR/worker.log"
}

cmd_start() {
  start_api
  start_worker
  sleep 2
  cmd_status
}

cmd_stop() {
  for f in "$API_PID_FILE" "$WORKER_PID_FILE"; do
    if [ -f "$f" ]; then
      pid="$(cat "$f")"
      if kill -0 "$pid" 2>/dev/null; then
        log "停止 PID $pid（$(basename "$f")）"
        kill "$pid" 2>/dev/null || true
      fi
      rm -f "$f"
    fi
  done
  log "已停止。"
}

cmd_status() {
  health="$(curl -s --max-time 5 "http://127.0.0.1:$PORT/api/health" 2>/dev/null || echo 'UNREACHABLE')"
  printf 'API   : %s\n' "$health"
  [ -f "$API_PID_FILE" ] && printf '  pid : %s\n' "$(cat "$API_PID_FILE")"
  [ -f "$WORKER_PID_FILE" ] && printf 'Worker pid : %s\n' "$(cat "$WORKER_PID_FILE")"
}

cmd_logs() {
  tail -n 60 "$LOG_DIR/api.log" 2>/dev/null || err "无 API 日志"
}

case "${1:-}" in
  setup) cmd_setup ;;
  start) cmd_start ;;
  stop) cmd_stop ;;
  status) cmd_status ;;
  logs) cmd_logs ;;
  *) echo "用法: $0 {setup|start|stop|status|logs}"; exit 1 ;;
esac
