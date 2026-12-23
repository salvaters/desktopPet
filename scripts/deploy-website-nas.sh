#!/usr/bin/env bash
# 一键构建官网并部署到飞牛 NAS 的 Docker（使用 NAS 本地已有的 OpenResty 镜像，无需拉取新镜像）
# 前置条件：本机到 NAS 已配置 SSH 免密密钥（ssh -p 11638 salvater@10.tcp.vip.cpolar.cn）
set -euo pipefail

NAS_HOST="${NAS_HOST:-10.tcp.vip.cpolar.cn}"
NAS_PORT="${NAS_PORT:-11638}"
NAS_USER="${NAS_USER:-salvater}"
REMOTE_DIR="${REMOTE_DIR:-/vol1/1000/docker/desktop-pet-site}"
HTTP_PORT="${HTTP_PORT:-8088}"

SSH_OPTS=(-o BatchMode=yes -p "$NAS_PORT")
SSH_TARGET="$NAS_USER@$NAS_HOST"

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEBSITE_DIR="$PROJECT_ROOT/website"

echo "[1/4] 本地构建官网..."
cd "$WEBSITE_DIR"
if [ ! -d node_modules ]; then npm ci; fi
npm run build

echo "[2/4] 准备部署文件..."
STAGE="$(mktemp -d /tmp/desktop-pet-site.XXXXXX)"
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/html"
cp -R "$WEBSITE_DIR/dist/." "$STAGE/html/"

# OpenResty 完整配置（默认 worker 为 nobody，html 目录需保证 a+rX）
cat > "$STAGE/nginx.conf" <<EOF
worker_processes auto;
error_log /dev/stderr warn;
pid /tmp/nginx.pid;

events {
    worker_connections 1024;
}

http {
    include /usr/local/openresty/nginx/conf/mime.types;
    default_type application/octet-stream;
    access_log off;
    sendfile on;
    keepalive_timeout 65;
    client_body_temp_path /tmp/client_temp;
    proxy_temp_path /tmp/proxy_temp;
    fastcgi_temp_path /tmp/fastcgi_temp;
    uwsgi_temp_path /tmp/uwsgi_temp;
    scgi_temp_path /tmp/scgi_temp;
    charset utf-8;

    gzip on;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;

    server {
        listen 80;
        server_name _;
        root /usr/share/nginx/html;
        index index.html;

        location /assets/ {
            expires 7d;
            add_header Cache-Control "public, max-age=604800, immutable";
            try_files \$uri =404;
        }

        location / {
            add_header Cache-Control "no-cache";
            try_files \$uri \$uri/ /index.html;
        }
    }
}
EOF

cat > "$STAGE/docker-compose.yml" <<EOF
services:
  website:
    image: 1panel/openresty:1.29.2.5-0-noble
    container_name: desktop-pet-website
    restart: always
    ports:
      - "${HTTP_PORT}:80"
    volumes:
      - ./html:/usr/share/nginx/html:ro
      - ./nginx.conf:/usr/local/openresty/nginx/conf/nginx.conf:ro
EOF

chmod -R a+rX "$STAGE/html"

echo "[3/4] 上传到 NAS ($SSH_TARGET:$REMOTE_DIR)..."
ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "mkdir -p '$REMOTE_DIR'"
tar -C "$STAGE" -cf - . | ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "tar -C '$REMOTE_DIR' -xf - && chmod -R a+rX '$REMOTE_DIR/html'"

echo "[4/4] 启动容器并验证..."
ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "
  cd '$REMOTE_DIR'
  docker compose up -d
  sleep 2
  docker ps --filter name=desktop-pet-website --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
  echo -n 'HTTP status: '
  curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:$HTTP_PORT/
"
