#!/bin/bash
# =============================================================
# server_info.sh – Script bash sederhana untuk memantau server EC2
# Menampilkan informasi sistem, pemakaian sumber daya, dan status
# aplikasi DistriFlow. Hasil juga disimpan ke file log.
# Cara pakai:  chmod +x server_info.sh && ./server_info.sh
# =============================================================

LOG_FILE="$HOME/server_info.log"
# Back-end lokal (mode all/backend); di server front-end saja dicek lewat Nginx -> ALB internal
API_URL="http://localhost:3000/api/health"
API_URL_NGINX="http://localhost/api/health"
DISK_LIMIT=80   # peringatan jika pemakaian disk di atas 80%

garis() { echo "-------------------------------------------------------------"; }

{
  garis
  echo " LAPORAN SERVER DISTRIFLOW  –  $(date '+%d-%m-%Y %H:%M:%S')"
  garis
  echo "Hostname        : $(hostname)"
  echo "Sistem operasi  : $(grep PRETTY_NAME /etc/os-release | cut -d'"' -f2)"
  echo "Kernel          : $(uname -r)"
  echo "Uptime          : $(uptime -p)"
  echo "IP privat       : $(hostname -I | awk '{print $1}')"
  echo "Jumlah CPU      : $(nproc) vCPU"
  echo "Beban CPU (1m)  : $(cut -d' ' -f1 /proc/loadavg)"

  # Memori (MB)
  read -r total used free <<< "$(free -m | awk '/Mem:/ {print $2, $3, $4}')"
  echo "Memori          : ${used} MB terpakai dari ${total} MB (sisa ${free} MB)"

  # Disk root
  disk_used=$(df -h / | awk 'NR==2 {print $3}')
  disk_size=$(df -h / | awk 'NR==2 {print $2}')
  disk_pct=$(df / | awk 'NR==2 {gsub("%",""); print $5}')
  echo "Disk (/)        : ${disk_used} dari ${disk_size} (${disk_pct}%)"
  if [ "$disk_pct" -ge "$DISK_LIMIT" ]; then
    echo "PERINGATAN      : Pemakaian disk melebihi ${DISK_LIMIT}%!"
  fi

  garis
  echo " STATUS APLIKASI"
  garis
  # Cek proses Node.js
  if pgrep -f "node src/server.js" > /dev/null; then
    echo "Back-end Node.js: BERJALAN (PID $(pgrep -f 'node src/server.js' | head -1))"
  else
    echo "Back-end Node.js: TIDAK BERJALAN"
  fi
  # Cek Nginx
  if systemctl is-active --quiet nginx 2>/dev/null; then
    echo "Nginx           : AKTIF"
  else
    echo "Nginx           : TIDAK AKTIF"
  fi
  # Cek endpoint health API
  if command -v curl > /dev/null; then
    http_code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 3 "$API_URL")
    [ "$http_code" != "200" ] && http_code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 3 "$API_URL_NGINX")
    if [ "$http_code" = "200" ]; then
      echo "API health check: OK (HTTP 200)"
      echo "Dilayani oleh   : $(curl -s --max-time 3 "$API_URL" "$API_URL_NGINX" 2>/dev/null | grep -o '"server":"[^"]*"' | head -1 | cut -d'"' -f4)"
    else
      echo "API health check: GAGAL (HTTP ${http_code})"
    fi
  fi
  garis
} | tee -a "$LOG_FILE"

echo "Laporan juga disimpan di: $LOG_FILE"
