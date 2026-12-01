#!/bin/bash
# =============================================================
# setup_ec2.sh – Memasang DistriFlow di EC2 Ubuntu 22.04/24.04
# Jalankan dari folder repo. Tiga mode (variabel ROLE):
#
#   ROLE=all       (bawaan) satu EC2 berisi Nginx + back-end   -> arsitektur soal no. 3/4
#   ROLE=frontend  EC2 tier presentasi: Nginx + file statis,
#                  /api diteruskan ke ALB internal             -> arsitektur usulan no. 5
#   ROLE=backend   EC2 tier aplikasi: Node.js API port 3000    -> arsitektur usulan no. 5
#
# Contoh:
#   sudo bash scripts/setup_ec2.sh
#   sudo ROLE=backend  JWT_SECRET=rahasia-sama bash scripts/setup_ec2.sh
#   sudo ROLE=frontend BACKEND_URL=http://internal-df-alb-123.ap-southeast-3.elb.amazonaws.com bash scripts/setup_ec2.sh
# =============================================================
set -e

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_USER="${SUDO_USER:-ubuntu}"
ROLE="${ROLE:-all}"
# Alamat back-end yang dituju Nginx: lokal (mode all) atau DNS ALB internal (mode frontend)
BACKEND_URL="${BACKEND_URL:-http://127.0.0.1:3000}"
# Semua instance back-end di belakang load balancer WAJIB memakai JWT_SECRET yang sama,
# kalau tidak, token dari server A ditolak server B.
JWT_SECRET="${JWT_SECRET:-$(openssl rand -hex 16)}"

case "$ROLE" in all|frontend|backend) ;; *) echo "ROLE harus all, frontend, atau backend"; exit 1 ;; esac
echo "== Mode pemasangan: $ROLE =="

echo "[1] Update paket..."
apt-get update -y
apt-get install -y curl

if [ "$ROLE" != "frontend" ]; then
  echo "[2] Pasang Node.js 20 dan dependensi back-end..."
  if ! command -v node > /dev/null; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y nodejs
  fi
  cd "$APP_DIR/backend" && sudo -u "$APP_USER" npm install --omit=dev

  echo "[3] Daftarkan back-end sebagai service systemd (port 3000)..."
  cat > /etc/systemd/system/distriflow.service <<EOF
[Unit]
Description=DistriFlow Back-end API
After=network.target

[Service]
User=$APP_USER
WorkingDirectory=$APP_DIR/backend
ExecStart=/usr/bin/node src/server.js
Restart=always
Environment=PORT=3000
Environment=APP_TZ=Asia/Jakarta
Environment=JWT_SECRET=$JWT_SECRET

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now distriflow
fi

if [ "$ROLE" != "backend" ]; then
  echo "[4] Pasang dan konfigurasi Nginx (front-end statis + reverse proxy /api -> $BACKEND_URL)..."
  apt-get install -y nginx
  sed -e "s#__FRONTEND_DIR__#$APP_DIR/frontend#" -e "s#__BACKEND_URL__#$BACKEND_URL#" \
    "$APP_DIR/deploy/nginx-distriflow.conf" > /etc/nginx/sites-available/distriflow
  ln -sf /etc/nginx/sites-available/distriflow /etc/nginx/sites-enabled/distriflow
  rm -f /etc/nginx/sites-enabled/default
  chmod o+x "$(dirname "$APP_DIR")" "$APP_DIR" "$APP_DIR/frontend"
  nginx -t && systemctl restart nginx
fi

echo "Selesai (mode $ROLE)."
[ "$ROLE" = "backend" ] && echo "Health check untuk ALB internal: http://<ip-privat>:3000/api/health"
[ "$ROLE" != "backend" ] && echo "Buka http://$(curl -s http://checkip.amazonaws.com) di browser."
exit 0
