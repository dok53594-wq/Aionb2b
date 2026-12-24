#!/bin/bash
set -e
mkdir -p /opt/aion
curl -fsSL https://raw.githubusercontent.com/dok53594-wq/Aionb2b/main/server/app.py -o /opt/aion/app.py
curl -fsSL https://raw.githubusercontent.com/dok53594-wq/Aionb2b/main/server/market_static.json -o /opt/aion/market_static.json
cat > /etc/systemd/system/aion.service <<'UNIT'
[Unit]
Description=AION server
After=network.target
[Service]
ExecStart=/usr/bin/python3 /opt/aion/app.py
Restart=always
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable aion
systemctl restart aion
sleep 2
curl -s http://127.0.0.1:8080/health
