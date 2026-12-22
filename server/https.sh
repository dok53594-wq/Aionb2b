#!/bin/bash
set -e
apt-get update -y && apt-get install -y nginx certbot python3-certbot-nginx || (yum install -y nginx certbot python3-certbot-nginx)
cat > /etc/nginx/conf.d/aion.conf <<'NG'
server{listen 80;server_name api.aionindustry.com;location /{proxy_pass http://127.0.0.1:8080;proxy_set_header Host $host;}}
NG
nginx -t && systemctl enable --now nginx && systemctl reload nginx
certbot --nginx -d api.aionindustry.com --non-interactive --agree-tos -m admin@aionindustry.com --redirect
curl -s https://api.aionindustry.com/health
