#!/bin/bash
# AION seller/buyer sites on HK server. Idempotent. Does not touch api.aionindustry.com (aion.conf).
set -e
REPO=https://github.com/dok53594-wq/Aionb2b.git
DIR=/var/www/aion
yum install -y nginx certbot python3-certbot-nginx git cronie || true
systemctl enable --now crond || true
mkdir -p /var/www
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" fetch origin main && git -C "$DIR" reset --hard origin/main
else
  rm -rf "$DIR"; git clone --depth 1 "$REPO" "$DIR"
fi
# auto pull every 10 min
cat > /etc/cron.d/aion-sites <<'CRON'
*/10 * * * * root git -C /var/www/aion fetch origin main >/dev/null 2>&1 && git -C /var/www/aion reset --hard origin/main >/dev/null 2>&1
CRON
chmod 644 /etc/cron.d/aion-sites
cat > /etc/nginx/conf.d/aion-sites.conf <<'NG'
server {
    listen 80;
    server_name aionindustry.com;
    root /var/www/aion;
    index index.html;
    location = / { try_files /index.html =404; }
    location / { try_files $uri $uri/ =404; }
}
server {
    listen 80;
    server_name www.aionindustry.com;
    return 301 https://aionindustry.com$request_uri;
}
server {
    listen 80;
    server_name seller.aionindustry.com;
    root /var/www/aion;
    index seller.html;
    location = / { try_files /seller.html =404; }
    location = /xinruilai { try_files /seller.html =404; }
    location = /oland { try_files /oland-seller.html =404; }
    location = /intro-preview/ { try_files /intro-preview/index.html =404; }
    location / { try_files $uri $uri/ =404; }
}
server {
    listen 80;
    server_name buyer.aionindustry.com;
    root /var/www/aion;
    index buyer.html;
    location = / { try_files /buyer.html =404; }
    location = /xinruilai { try_files /buyer.html =404; }
    location = /oland { try_files /oland-buyer.html =404; }
    location / { try_files $uri $uri/ =404; }
}
NG
nginx -t
systemctl enable --now nginx
systemctl reload nginx
certbot --nginx -d aionindustry.com -d www.aionindustry.com -d seller.aionindustry.com -d buyer.aionindustry.com --non-interactive --agree-tos -m admin@aionindustry.com --redirect --keep-until-expiring
systemctl enable --now certbot-renew.timer 2>/dev/null || true
certbot renew --dry-run || true
curl -sI https://aionindustry.com/ | head -1
curl -sI https://www.aionindustry.com/ | head -1
curl -sI https://seller.aionindustry.com/ | head -1
curl -sI https://buyer.aionindustry.com/ | head -1
curl -s https://api.aionindustry.com/health; echo
echo "AION sites OK"
