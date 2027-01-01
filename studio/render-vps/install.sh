#!/bin/bash
set -euo pipefail
# Run as root on the existing Linux VPS, from the studio/render-vps directory.
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo"; exit 1; }
cd "$(dirname "$0")"
[ -f server.py ] && [ -f nextupdate-render.service ] || { echo "Missing project files"; exit 1; }
available=$(awk '/MemAvailable:/{print $2}' /proc/meminfo)
[ "$available" -ge 786432 ] || { echo "Not enough available RAM (need at least 768 MiB before installation)."; exit 1; }
[ "$(df -Pk /var | awk 'NR==2 {print $4}')" -ge 2097152 ] || { echo "Not enough disk space (need 2 GiB free)."; exit 1; }
if ! command -v ffmpeg >/dev/null || ! command -v python3 >/dev/null || ! fc-list 2>/dev/null | grep 'DejaVu Sans' >/dev/null; then
 apt-get update
 DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ffmpeg python3 fonts-dejavu-core fontconfig
fi
ffmpeg -hide_banner -filters 2>/dev/null | grep ' ass ' >/dev/null || { echo "FFmpeg needs libass"; exit 1; }
install -d -m 755 /opt/nextupdate-render
install -m 644 server.py /opt/nextupdate-render/server.py
install -m 644 nextupdate-render.service /etc/systemd/system/nextupdate-render.service
if [ ! -f /etc/nextupdate-render.env ]; then
 umask 077
 python3 -c 'import secrets; print("RENDER_TOKEN="+secrets.token_hex(32))' > /etc/nextupdate-render.env
fi
chmod 600 /etc/nextupdate-render.env
systemctl daemon-reload
systemctl enable --now nextupdate-render.service
systemctl restart nextupdate-render.service
systemctl --no-pager is-active nextupdate-render.service
echo "Renderer runs on localhost:8787 only. Configure an HTTPS tunnel, then add RENDER_SERVER_URL and RENDER_TOKEN to Studio Pages secrets."
