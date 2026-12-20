#!/usr/bin/env bash
# SmartMarkdownReader（墨读）启停脚本：bash start.sh {init|start|stop|restart|status}
# - start 幂等（已在运行自动跳过）；缺 node_modules 先 init；Electron 二进制或构建产物缺失先补齐
# - 日志在 .run/logs/app.log，pid 在 .run/app.pid
# - 进程匹配串限定本项目 node_modules 内的 Electron 路径，避免误杀其他 Electron 应用（ZCode / VSCode 等）

set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

RUN_DIR="$APP_DIR/.run"
LOG_DIR="$RUN_DIR/logs"
LOG_FILE="$LOG_DIR/app.log"
PID_FILE="$RUN_DIR/app.pid"
APP_PATTERN="SmartMarkdownReader/node_modules/electron"
ELECTRON_MIRROR_FALLBACK="https://npmmirror.com/mirrors/electron/"

# 返回首个命中进程 pid（无命中返回空，pgrep 非 0 退出被吞掉）
find_pid() {
  (pgrep -f "$APP_PATTERN" | head -1) || true
}

ensure_electron_binary() {
  echo "[start.sh] 确认 Electron 二进制…"
  ELECTRON_MIRROR="${ELECTRON_MIRROR:-$ELECTRON_MIRROR_FALLBACK}" node -e "require('electron')"
}

cmd_init() {
  echo "[start.sh] npm install…"
  npm install
  ensure_electron_binary
  echo "[start.sh] 依赖就绪"
}

ensure_deps() {
  if [ ! -d node_modules ] || [ ! -d node_modules/electron ]; then
    echo "[start.sh] 缺 node_modules，先执行 init…"
    cmd_init
  fi
}

ensure_build() {
  if [ ! -f dist/renderer/index.html ] || [ ! -d dist/renderer/assets ]; then
    echo "[start.sh] 构建产物缺失，先构建…"
    npm run build
  fi
}

cmd_start() {
  local pid
  pid="$(find_pid)"
  if [ -n "$pid" ]; then
    echo "[start.sh] 已在运行（pid ${pid}），跳过"
    return 0
  fi
  ensure_deps
  ensure_electron_binary
  ensure_build
  mkdir -p "$LOG_DIR"
  echo "[start.sh] 启动墨读 Electron 应用…"
  nohup env -u ELECTRON_RUN_AS_NODE ./node_modules/.bin/electron . >> "$LOG_FILE" 2>&1 &
  echo $! > "$PID_FILE"
  sleep 2
  pid="$(find_pid)"
  if [ -n "$pid" ]; then
    echo "[start.sh] 已启动（pid ${pid}）"
    echo "[start.sh] 运行日志：$LOG_FILE"
  else
    echo "[start.sh] 启动失败，最近日志："
    tail -20 "$LOG_FILE" || true
    return 1
  fi
}

cmd_stop() {
  local pid
  pid="$(find_pid)"
  if [ -z "$pid" ]; then
    echo "[start.sh] 未在运行"
    rm -f "$PID_FILE"
    return 0
  fi
  echo "[start.sh] 停止（pid ${pid}）…"
  pkill -f "$APP_PATTERN" 2>/dev/null || true
  for _ in $(seq 1 20); do
    pid="$(find_pid)"
    [ -z "$pid" ] && break
    sleep 0.5
  done
  if [ -n "$(find_pid)" ]; then
    echo "[start.sh] 宽限期内未退出，强制结束"
    pkill -9 -f "$APP_PATTERN" 2>/dev/null || true
  fi
  rm -f "$PID_FILE"
  echo "[start.sh] 已停止"
}

cmd_status() {
  local pid
  pid="$(find_pid)"
  if [ -n "$pid" ]; then
    echo "[start.sh] 运行中（pid ${pid}）"
    echo "[start.sh] 运行日志：$LOG_FILE"
  else
    echo "[start.sh] 未运行"
  fi
}

case "${1:-}" in
  init) cmd_init ;;
  start) cmd_start ;;
  stop) cmd_stop ;;
  restart) cmd_stop; cmd_start ;;
  status) cmd_status ;;
  *) echo "用法：bash start.sh {init|start|stop|restart|status}"; exit 1 ;;
esac
