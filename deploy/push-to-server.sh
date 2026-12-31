#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "用法：bash deploy/push-to-server.sh <阿里云公网IP> [SSH用户名，默认root]"
  echo "示例：bash deploy/push-to-server.sh 120.79.xx.xx"
  exit 1
fi

SERVER_IP="$1"
SSH_USER="${2:-root}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "🚀 正在打包代码并推送至 ${SSH_USER}@${SERVER_IP} (/opt/xiaojia-diary)..."
echo "   （提示：本地测试 data/ 与 node_modules/ 不会上传，不影响服务器已有数据）"

ssh "${SSH_USER}@${SERVER_IP}" "mkdir -p /opt/xiaojia-diary"

tar -czf - \
  --exclude='node_modules' \
  --exclude='dist' \
  --exclude='data' \
  --exclude='.git' \
  --exclude='.DS_Store' \
  -C "${PROJECT_DIR}" . | ssh "${SSH_USER}@${SERVER_IP}" "tar -xzf - -C /opt/xiaojia-diary"

echo "📦 代码上传完毕，正在服务器上自动安装并启动服务..."
ssh -t "${SSH_USER}@${SERVER_IP}" "bash /opt/xiaojia-diary/deploy/deploy-aliyun-ubuntu.sh"
