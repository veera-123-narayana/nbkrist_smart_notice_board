#!/bin/bash
# ==============================================================================
# NBKRIST SMART DIGITAL NOTICE BOARD - FAST BOOT KIOSK LAUNCHER
# ==============================================================================
# Launches Chromium immediately on boot in true edge-to-edge fullscreen kiosk
# mode pointing directly to the NBKRIST Notice Board display (?mode=kiosk).
# Supports Raspberry Pi OS Bookworm (Wayland: labwc / wayfire) and Bullseye (X11).
# ==============================================================================

# 1. Default Configuration (overridden by /etc/nbkrist-kiosk.env or ~/.nbkrist-kiosk.env)
APP_URL="${APP_URL:-https://YOUR-DEPLOYED-APP-URL}"
DEPARTMENT="${DEPARTMENT:-ALL}"
DEVICE_ID="${DEVICE_ID:-NBKR-PI-01}"

if [ -f "/etc/nbkrist-kiosk.env" ]; then
  # shellcheck disable=SC1091
  source "/etc/nbkrist-kiosk.env"
fi

if [ -f "$HOME/.nbkrist-kiosk.env" ]; then
  # shellcheck disable=SC1091
  source "$HOME/.nbkrist-kiosk.env"
fi

# Strip trailing slash from APP_URL
APP_URL="${APP_URL%/}"
KIOSK_URL="${APP_URL}/?mode=kiosk&dept=${DEPARTMENT}&deviceId=${DEVICE_ID}"

# 2. Export display environment (auto-detect Wayland or X11)
UID_NUM="$(id -u)"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$UID_NUM}"
export DISPLAY="${DISPLAY:-:0}"
export XAUTHORITY="${XAUTHORITY:-$HOME/.Xauthority}"

if [ -z "$WAYLAND_DISPLAY" ] && [ -S "$XDG_RUNTIME_DIR/wayland-0" ]; then
  export WAYLAND_DISPLAY="wayland-0"
fi

echo "[+] Launching NBKRIST Smart Signage Display..."
echo "[+] Device ID  : $DEVICE_ID"
echo "[+] Department : $DEPARTMENT"
echo "[+] Target URL : $KIOSK_URL"
echo "[+] Display    : ${WAYLAND_DISPLAY:-$DISPLAY}"

# 3. Prevent duplicate launches if Chromium kiosk is already running
if pgrep -f "chromium.*--kiosk" >/dev/null 2>&1; then
  echo "[!] Chromium kiosk is already running. Skipping duplicate launch."
  exit 0
fi

# 4. Disable X11 screen blanking & DPMS power saving immediately
if command -v xset >/dev/null 2>&1 && [ -n "$DISPLAY" ]; then
  xset s off 2>/dev/null || true
  xset -dpms 2>/dev/null || true
  xset s noblank 2>/dev/null || true
fi

# 5. Hide idle mouse cursor on X11 (Wayland hides cursor via CSS cursor:none)
if [ -z "$WAYLAND_DISPLAY" ] && command -v unclutter >/dev/null 2>&1; then
  pkill -x unclutter 2>/dev/null || true
  unclutter -idle 0.2 -root >/dev/null 2>&1 &
fi

# 6. Quick non-blocking reachability wait (max 5s using HTTP, NOT slow 30s ICMP ping)
# Opens quickly on fast Wi-Fi; still launches right away with IndexedDB cache if offline.
if command -v curl >/dev/null 2>&1 && [[ "$APP_URL" == http* ]]; then
  for _ in 1 2 3 4 5; do
    if curl -fsS -o /dev/null --max-time 2 "$APP_URL" 2>/dev/null; then
      break
    fi
    sleep 1
  done
fi

# 7. Clear Chromium crash flags so "Restore pages?" popup never appears after power loss
CHROMIUM_DIR="$HOME/.config/chromium/Default"
if [ -f "$CHROMIUM_DIR/Preferences" ]; then
  sed -i 's/"exit_type":"Crashed"/"exit_type":"Normal"/' "$CHROMIUM_DIR/Preferences" 2>/dev/null || true
  sed -i 's/"exited_cleanly":false/"exited_cleanly":true/' "$CHROMIUM_DIR/Preferences" 2>/dev/null || true
fi

# 8. Detect Chromium binary (Debian Bookworm uses 'chromium', older OS uses 'chromium-browser')
CHROMIUM_CMD="chromium"
if ! command -v "$CHROMIUM_CMD" >/dev/null 2>&1; then
  CHROMIUM_CMD="chromium-browser"
fi

# 9. Detect physical screen size on X11 to guarantee exact edge-to-edge fit
WINDOW_FLAGS=(--start-fullscreen --start-maximized --window-position=0,0 --force-device-scale-factor=1)
if command -v xrandr >/dev/null 2>&1 && [ -z "$WAYLAND_DISPLAY" ]; then
  SCREEN_RES="$(xrandr 2>/dev/null | awk '/\*/{print $1; exit}')"
  if [[ "$SCREEN_RES" =~ ^([0-9]+)x([0-9]+)$ ]]; then
    WINDOW_FLAGS+=(--window-size="${BASH_REMATCH[1]},${BASH_REMATCH[2]}")
    echo "[+] Fit-to-screen resolution: ${BASH_REMATCH[1]}x${BASH_REMATCH[2]}"
  fi
fi

# 10. Wayland-compatible Chromium Ozone flags (labwc / wayfire on Raspberry Pi OS Bookworm)
PLATFORM_FLAGS=()
if [ -n "$WAYLAND_DISPLAY" ]; then
  PLATFORM_FLAGS=(--ozone-platform-hint=auto --enable-features=UseOzonePlatform)
fi

# 11. Launch Chromium in hardened fullscreen kiosk mode
exec "$CHROMIUM_CMD" \
  --kiosk \
  --app="$KIOSK_URL" \
  "${WINDOW_FLAGS[@]}" \
  "${PLATFORM_FLAGS[@]}" \
  --noerrdialogs \
  --disable-infobars \
  --disable-translate \
  --disable-features=TranslateUI \
  --disable-session-crashed-bubble \
  --disable-component-update \
  --check-for-update-interval=31536000 \
  --disable-pinch \
  --overscroll-history-navigation=0 \
  --no-first-run \
  --disable-default-apps \
  --disable-sync \
  --password-store=basic \
  --autoplay-policy=no-user-gesture-required \
  "$KIOSK_URL"
