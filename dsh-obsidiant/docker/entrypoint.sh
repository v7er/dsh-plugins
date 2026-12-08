#!/bin/sh
# One screen: Xvfb, x11vnc on loopback, noVNC on 6080, Obsidian on top.
set -eu

export HOME=/data
export XDG_CONFIG_HOME=/data/config
export XDG_CACHE_HOME=/data/cache

mkdir -p "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME"

# A restart reuses the container filesystem; a stale X socket would make Xvfb
# fail and take Obsidian's display with it.
rm -f /tmp/.X11-unix/X1 /tmp/.X1-lock

Xvfb :1 -screen 0 900x1100x24 -nolisten tcp >/tmp/xvfb.log 2>&1 &
for _ in $(seq 1 50); do
  [ -e /tmp/.X11-unix/X1 ] && break
  sleep 0.1
done

x11vnc -display :1 -rfbport 5900 -forever -shared -nopw -localhost -o /tmp/x11vnc.log >/dev/null 2>&1 &

websockify --web=/usr/share/novnc 6080 127.0.0.1:5900 >/tmp/websockify.log 2>&1 &

# Register the mounted vault so Obsidian opens it instead of the first-run
# chooser. The vault list is what Obsidian itself reads at startup.
if [ -n "${OBSIDIAN_VAULT:-}" ] && [ -d "$OBSIDIAN_VAULT" ]; then
  mkdir -p "$XDG_CONFIG_HOME/obsidian"
  printf '{"vaults":{"dshobsidiant":{"path":"%s","ts":%s,"open":true}},"cli":true}\n' \
    "$OBSIDIAN_VAULT" "$(date +%s)000" > "$XDG_CONFIG_HOME/obsidian/obsidian.json"
fi

export DISPLAY=:1
exec /opt/obsidian/obsidian --no-sandbox --disable-gpu --disable-dev-shm-usage
