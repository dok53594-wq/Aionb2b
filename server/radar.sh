#!/bin/bash
# AION Product Radar SaaS: radar.aionindustry.com -> /var/www/aion/radar-app/
# Idempotent. Does not touch aionindustry.com index.html or api/seller/buyer blocks.
# Prerequisite: DNS A record radar -> this server IP, propagated.
set -e
DIR=/var/www/aion
mkdir -p "$DIR/radar-app"
cat > /etc/nginx/conf.d/aion-radar.conf <<'NG'
server {
    listen 80;
    server_name radar.aionindustry.com;
    root /var/www/aion/radar-app;
    index index.html;
    location / { try_files $uri $uri/ /index.html; }
}
NG
nginx -t
systemctl reload nginx
certbot --nginx -d radar.aionindustry.com --non-interactive --agree-tos -m admin@aionindustry.com --redirect --keep-until-expiring
systemctl enable --now certbot-renew.timer 2>/dev/null || true
curl -sI https://radar.aionindustry.com/ | head -1
curl -sI https://aionindustry.com/ | head -1
curl -s https://api.aionindustry.com/health; echo
echo "AION radar OK"
