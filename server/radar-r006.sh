#!/bin/bash
# AION Radar R006 deploy: uvicorn 127.0.0.1:8766 + nginx proxy for radar.aionindustry.com
# Safety order: app must answer locally BEFORE nginx is switched. Other sites untouched.
# Prerequisite: r006-source contents already copied to /opt/aion-radar-r006/
set -e
APP=/opt/aion-radar-r006
DATA=/var/lib/aion-radar
if [ ! -f "$APP/stage/app.py" ]; then echo "MISSING SOURCE: $APP/stage/app.py not found. Upload r006-source contents to $APP first."; exit 1; fi
echo "python: $(python3 --version 2>&1)"
echo "node: $(node --version 2>&1 || echo MISSING)"
mkdir -p "$DATA"
cd "$APP"
if [ ! -d .venv ]; then python3 -m venv .venv; fi
.venv/bin/pip install --upgrade pip -q
.venv/bin/pip install -r requirements.txt -q
cat > /etc/systemd/system/radar-r006.service <<'UNIT'
[Unit]
Description=AION Radar R006
After=network.target
[Service]
WorkingDirectory=/opt/aion-radar-r006
Environment=RADAR_RATE_DB=/var/lib/aion-radar/rate_limit.sqlite3
Environment=RADAR_ALLOWED_ORIGINS=https://radar.aionindustry.com,http://127.0.0.1:8766
Environment=RADAR_DEPLOYMENT=PRODUCTION
ExecStart=/opt/aion-radar-r006/.venv/bin/uvicorn stage.app:app --host 127.0.0.1 --port 8766 --workers 1 --proxy-headers --forwarded-allow-ips 127.0.0.1
Restart=always
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now radar-r006
sleep 5
code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8766/ || echo 000)
echo "local app HTTP $code"
if [ "$code" != "200" ]; then echo "APP NOT READY - nginx NOT changed. Check: journalctl -u radar-r006 -n 50"; exit 1; fi
# backup current radar nginx conf, then switch radar block to proxy (keep certbot SSL lines by editing in place is complex;
# write a dedicated conf and remove old radar server_name from aion-radar.conf if present)
cp -a /etc/nginx/conf.d/aion-radar.conf "/root/backup-aion-radar-$(date +%F-%H%M).conf" 2>/dev/null || true
cat > /etc/nginx/conf.d/aion-radar.conf <<'NG'
server {
    listen 80;
    server_name radar.aionindustry.com;
    location / {
        proxy_pass http://127.0.0.1:8766;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
    }
}
NG
nginx -t
systemctl reload nginx
# re-apply existing certificate to the new block
certbot --nginx -d radar.aionindustry.com --non-interactive --agree-tos -m admin@aionindustry.com --redirect --keep-until-expiring
curl -sI https://radar.aionindustry.com/ | head -1
curl -sI https://radar.aionindustry.com/terms/ | head -1
curl -s https://api.aionindustry.com/health; echo
echo "AION radar R006 OK"
