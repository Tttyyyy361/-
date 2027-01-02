#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/xiaojia-diary"
SERVICE_NAME="xiaojia-diary"

echo "=========================================="
echo "  小家时光 · 阿里云 Ubuntu 24.04 一键部署"
echo "=========================================="

if [ "$(id -u)" -ne 0 ]; then
  echo "请使用 root 权限运行：sudo bash $0"
  exit 1
fi

# 1. 为 2G 内存服务器自动补足 2GB Swap（防止构建时内存不足）
if ! swapon --show | grep -q '/swapfile'; then
  if [ ! -f /swapfile ]; then
    echo "[1/6] 创建 2GB Swap 虚拟内存以保护 2G 小内存稳定运行..."
    fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
    chmod 600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile || true
  if ! grep -q '/swapfile' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
else
  echo "[1/6] Swap 已存在，跳过"
fi

# 2. 安装基础依赖与 Nginx
echo "[2/6] 安装基础工具与 Nginx..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl ca-certificates gnupg nginx build-essential python3 libheif-examples ffmpeg

# 3. 安装 Node.js 20 LTS
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  echo "[3/6] 安装 Node.js 20..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y -qq nodejs
else
  echo "[3/6] 检测到 $(node -v)，跳过 Node 安装"
fi

# 4. 安装项目依赖并构建前端（使用国内镜像提速）
echo "[4/6] 安装依赖并构建前端..."
cd "$APP_DIR"
mkdir -p "$APP_DIR/data"
npm config set registry https://registry.npmmirror.com
npm install --no-audit --no-fund
NODE_OPTIONS="--max-old-space-size=1024" npm run build

# 5. 配置 systemd 守护进程（开机自启 + 异常自动拉起）
echo "[5/6] 配置后台常驻服务 (${SERVICE_NAME})..."
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Xiaojia Diary - Family Photo Journal
After=network.target

[Service]
Type=simple
WorkingDirectory=${APP_DIR}
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=HOST=127.0.0.1
Environment=DATA_DIR=${APP_DIR}/data
ExecStart=/usr/bin/node ${APP_DIR}/server/index.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable "${SERVICE_NAME}"
systemctl restart "${SERVICE_NAME}"

# 6. 配置 Nginx 反向代理（若已开启 HTTPS 证书则保留 443 HTTPS 配置不被覆盖）
echo "[6/6] 配置 Nginx 反向代理..."
if [ -f /etc/ssl/xiaojia/fullchain.pem ] && [ -f /etc/ssl/xiaojia/privkey.pem ]; then
  echo "   检测到已启用 HTTPS 证书，保留现有 80/443 HTTPS 配置并升级大文件上传上限至 300M"
  sed -i 's/client_max_body_size 120M;/client_max_body_size 300M;/g' "/etc/nginx/sites-available/${SERVICE_NAME}" || true
else
  cat > "/etc/nginx/sites-available/${SERVICE_NAME}" <<'EOF'
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;

    client_max_body_size 300M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
    }
}
EOF
fi

rm -f /etc/nginx/sites-enabled/default
ln -sf "/etc/nginx/sites-available/${SERVICE_NAME}" "/etc/nginx/sites-enabled/${SERVICE_NAME}"
nginx -t
systemctl enable nginx
systemctl restart nginx

sleep 2
if curl -fsS http://127.0.0.1:3000/healthz >/dev/null 2>&1; then
  PUBLIC_IP=$(curl -fsS --max-time 3 http://100.100.100.200/latest/meta-data/eipv4 2>/dev/null || hostname -I | awk '{print $1}')
  echo ""
  echo "✅ 部署成功！小家时光已在后台 24 小时运行！"
  echo "👉 手机/电脑浏览器访问：http://${PUBLIC_IP}"
  echo "📁 所有日记和照片保存在：${APP_DIR}/data"
  echo ""
  echo "⚠️  如无法打开，请检查阿里云 ECS 安全组入方向是否已放行 80 端口。"
else
  echo "❌ 服务启动异常，请查看日志：journalctl -u ${SERVICE_NAME} -n 50"
  exit 1
fi
