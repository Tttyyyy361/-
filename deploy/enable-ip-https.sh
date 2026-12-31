#!/usr/bin/env bash
set -euo pipefail

SERVICE_NAME="xiaojia-diary"
SSL_DIR="/etc/ssl/xiaojia"
WEBROOT="/var/www/acme"

echo "=================================================="
echo "  小家时光 · 免费公网 IP HTTPS 一键开启 (免域名免备案)"
echo "=================================================="

if [ "$(id -u)" -ne 0 ]; then
  echo "请使用 root 权限运行：sudo bash $0 [公网IP]"
  exit 1
fi

PUBLIC_IP="${1:-$(curl -fsS --max-time 4 http://100.100.100.200/latest/meta-data/eipv4 2>/dev/null || curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || true)}"
if ! echo "$PUBLIC_IP" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$'; then
  echo "❌ 未能自动检测到公网 IPv4，请手动传入：bash $0 47.112.215.217"
  exit 1
fi

echo "👉 目标公网 IP: ${PUBLIC_IP}"
echo "⚠️  请确保阿里云安全组入方向已同时放行 80 和 443 端口！"

mkdir -p "$WEBROOT" "$SSL_DIR"
export DEBIAN_FRONTEND=noninteractive
apt-get install -y -qq curl socat cron openssl

# 1. 先配置 80 端口放行 ACME HTTP-01 验证目录（不中断现有服务）
cat > "/etc/nginx/sites-available/${SERVICE_NAME}" <<EOF
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;

    client_max_body_size 120M;

    location ^~ /.well-known/acme-challenge/ {
        root ${WEBROOT};
        default_type "text/plain";
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
    }
}
EOF

rm -f /etc/nginx/sites-enabled/default
ln -sf "/etc/nginx/sites-available/${SERVICE_NAME}" "/etc/nginx/sites-enabled/${SERVICE_NAME}"
nginx -t && systemctl reload nginx

# 2. 安装 acme.sh（带国内友好的 git 备选源）
if [ ! -x /root/.acme.sh/acme.sh ]; then
  echo "[1/3] 安装 acme.sh 自动证书工具..."
  curl -fsSL https://get.acme.sh | sh -s email="admin@xiaojia.local" || {
    git clone --depth 1 https://gitee.com/neilpang/acme.sh.git /tmp/acme.sh-src
    cd /tmp/acme.sh-src && ./acme.sh --install -m "admin@xiaojia.local"
    rm -rf /tmp/acme.sh-src
  }
fi

# 3. 向 Let's Encrypt 申请官方免费 IP 证书（shortlived 6天周期，acme.sh 自动每 3 天续期）
echo "[2/3] 正在申请 Let's Encrypt 免费公网 IP HTTPS 证书..."
/root/.acme.sh/acme.sh --set-default-ca --server letsencrypt
/root/.acme.sh/acme.sh --issue \
  -d "${PUBLIC_IP}" \
  -w "${WEBROOT}" \
  --server letsencrypt \
  --cert-profile shortlived \
  --days 3 \
  --force

/root/.acme.sh/acme.sh --install-cert -d "${PUBLIC_IP}" \
  --key-file "${SSL_DIR}/privkey.pem" \
  --fullchain-file "${SSL_DIR}/fullchain.pem" \
  --reloadcmd "systemctl reload nginx"

# 4. 写入 Nginx HTTPS 配置（HTTP 自动跳转 HTTPS + 大文件上传 120M）
echo "[3/3] 配置 Nginx 443 端口 HTTPS 并开启自动跳转..."
cat > "/etc/nginx/sites-available/${SERVICE_NAME}" <<EOF
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;

    location ^~ /.well-known/acme-challenge/ {
        root ${WEBROOT};
        default_type "text/plain";
    }

    location / {
        return 301 https://\$host\$request_uri;
    }
}

server {
    listen 443 ssl http2 default_server;
    listen [::]:443 ssl http2 default_server;
    server_name _;

    ssl_certificate     ${SSL_DIR}/fullchain.pem;
    ssl_certificate_key ${SSL_DIR}/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;
    ssl_ciphers         HIGH:!aNULL:!MD5;
    ssl_session_cache   shared:SSL:10m;
    ssl_session_timeout 10m;

    client_max_body_size 120M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
    }
}
EOF

nginx -t
systemctl reload nginx
systemctl enable cron >/dev/null 2>&1 || true
systemctl start cron >/dev/null 2>&1 || true

echo ""
echo "✅ 免费公网 IP HTTPS 开启成功！（已开启每日定时任务自动无感续期）"
echo "👉 苹果/华为鸿蒙浏览器访问：https://${PUBLIC_IP}"
echo "📱 鸿蒙 7.0 华为浏览器打开后点菜单「添加到桌面 / 安装应用」，即可全屏像原生 App 一样运行！"
