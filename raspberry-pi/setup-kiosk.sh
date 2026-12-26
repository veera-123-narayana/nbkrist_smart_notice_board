#!/bin/bash
# ==============================================================================
# NBKRIST SMART DIGITAL NOTICE BOARD - RASPBERRY PI APPLIANCE SETUP
# ==============================================================================
# Supports Raspberry Pi OS Bookworm (labwc / wayfire Wayland) and Bullseye (X11).
# Configures instant boot-to-fullscreen display, disables screen blanking,
# creates /etc/nbkrist-kiosk.env, and enables the self-healing watchdog.
# ==============================================================================

set -e

echo "========================================================"
echo " NBKR Institute of Science & Technology"
echo " Smart Digital Signage - Raspberry Pi Setup Utility"
echo "========================================================"

if [ "$EUID" -ne 0 ]; then
  echo "[-] Please run with sudo: sudo bash setup-kiosk.sh"
  exit 1
fi

PI_USER="${SUDO_USER:-pi}"
PI_HOME=$(getent passwd "$PI_USER" | cut -d: -f6)
PI_UID=$(id -u "$PI_USER")
INSTALL_DIR="$PI_HOME/nbkrist-signage"

echo "[+] Target User       : $PI_USER (UID $PI_UID)"
echo "[+] Home Directory    : $PI_HOME"
echo "[+] Install Directory : $INSTALL_DIR"

# 1. Install required packages (handles both 'chromium' on Bookworm and 'chromium-browser' on older OS)
echo "[1/6] Installing Chromium and kiosk utilities..."
apt-get update -y
if apt-cache show chromium >/dev/null 2>&1; then
  CHROME_PKG="chromium"
else
  CHROME_PKG="chromium-browser"
fi

apt-get install -y \
  "$CHROME_PKG" \
  unclutter \
  xdotool \
  curl \
  python3 \
  python3-psutil \
  python3-requests \
  x11-xserver-utils

# 2. Copy signage scripts to install directory
echo "[2/6] Installing kiosk launcher & watchdog scripts..."
mkdir -p "$INSTALL_DIR"
mkdir -p "$PI_HOME/.config/autostart"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cp "$SCRIPT_DIR/start-kiosk.sh" "$INSTALL_DIR/"
cp "$SCRIPT_DIR/kiosk-start.sh" "$INSTALL_DIR/"
cp "$SCRIPT_DIR/watchdog.sh" "$INSTALL_DIR/"
cp "$SCRIPT_DIR/device-agent.py" "$INSTALL_DIR/"

chmod +x "$INSTALL_DIR/start-kiosk.sh" "$INSTALL_DIR/kiosk-start.sh" "$INSTALL_DIR/watchdog.sh" "$INSTALL_DIR/device-agent.py"
chown -R "$PI_USER:$PI_USER" "$INSTALL_DIR"

# 3. Create /etc/nbkrist-kiosk.env if missing (never overwrites existing values)
echo "[3/6] Preparing /etc/nbkrist-kiosk.env..."
if [ ! -f "/etc/nbkrist-kiosk.env" ]; then
  cat <<EOT > /etc/nbkrist-kiosk.env
# Deployed Notice Board URL (without trailing slash)
APP_URL="https://YOUR-DEPLOYED-APP-URL"

# Department shown on this screen: CSE, ECE, EEE, MECH, CIVIL, MBA, MCA, ALL
DEPARTMENT="CSE"

# Unique display identifier
DEVICE_ID="NBKR-CSE-01"

# Backend server URL for device diagnostics
BACKEND_URL="https://nbkrist-smart-notice-board.onrender.com"
EOT
  chmod 644 /etc/nbkrist-kiosk.env
  echo "    Created /etc/nbkrist-kiosk.env (update APP_URL, DEPARTMENT, DEVICE_ID)."
else
  echo "    Existing /etc/nbkrist-kiosk.env preserved."
fi

# 4. Disable screen blanking, screensaver, and HDMI overscan issues
echo "[4/6] Disabling screen blanking and power saving..."

# LightDM (X11)
LIGHTDM_CONF="/etc/lightdm/lightdm.conf"
if [ -f "$LIGHTDM_CONF" ]; then
  if grep -q "^xserver-command=X -s 0 -dpms" "$LIGHTDM_CONF"; then
    echo "    LightDM power saving already disabled."
  elif grep -q "^#xserver-command=X" "$LIGHTDM_CONF"; then
    sed -i 's/^#xserver-command=X.*/xserver-command=X -s 0 -dpms/' "$LIGHTDM_CONF"
  fi
fi

# Wayfire (Raspberry Pi OS Bookworm older default)
WAYFIRE_INI="$PI_HOME/.config/wayfire.ini"
if [ -f "$WAYFIRE_INI" ]; then
  if ! grep -q "nbkrist-kiosk" "$WAYFIRE_INI"; then
    if grep -q "^\[autostart\]" "$WAYFIRE_INI"; then
      sed -i "/^\[autostart\]/a nbkrist-kiosk = $INSTALL_DIR/start-kiosk.sh" "$WAYFIRE_INI"
    else
      cat <<EOT >> "$WAYFIRE_INI"

[autostart]
nbkrist-kiosk = $INSTALL_DIR/start-kiosk.sh
EOT
    fi
  fi
  if ! grep -q "dpms_timeout = -1" "$WAYFIRE_INI"; then
    cat <<EOT >> "$WAYFIRE_INI"

[idle]
toggle = none
dpms_timeout = -1
screensaver_timeout = -1
EOT
  fi
  chown "$PI_USER:$PI_USER" "$WAYFIRE_INI"
fi

# labwc (Raspberry Pi OS Bookworm latest default Wayland compositor)
LABWC_DIR="$PI_HOME/.config/labwc"
if [ -d "$LABWC_DIR" ] || command -v labwc >/dev/null 2>&1; then
  mkdir -p "$LABWC_DIR"
  LABWC_AUTOSTART="$LABWC_DIR/autostart"
  touch "$LABWC_AUTOSTART"
  if ! grep -q "start-kiosk.sh" "$LABWC_AUTOSTART"; then
    echo "/bin/bash $INSTALL_DIR/start-kiosk.sh &" >> "$LABWC_AUTOSTART"
  fi
  chown -R "$PI_USER:$PI_USER" "$LABWC_DIR"
  echo "    Configured labwc Wayland autostart."
fi

# 5. Configure standard XDG desktop autostart entry (X11 / LXDE fallback)
echo "[5/6] Configuring desktop autostart entry..."
cat <<EOT > "$PI_HOME/.config/autostart/nbkrist-kiosk.desktop"
[Desktop Entry]
Type=Application
Name=NBKRIST Smart Signage Kiosk
Exec=/bin/bash $INSTALL_DIR/start-kiosk.sh
Hidden=false
NoDisplay=false
X-GNOME-Autostart-enabled=true
EOT
chown "$PI_USER:$PI_USER" "$PI_HOME/.config/autostart/nbkrist-kiosk.desktop"

# Disable HDMI overscan in boot config so display fits 100% edge-to-edge on TVs
for BOOT_CFG in /boot/firmware/config.txt /boot/config.txt; do
  if [ -f "$BOOT_CFG" ] && ! grep -q "^disable_overscan=1" "$BOOT_CFG"; then
    sed -i 's/^#disable_overscan=1/disable_overscan=1/' "$BOOT_CFG"
    grep -q "^disable_overscan=1" "$BOOT_CFG" || echo "disable_overscan=1" >> "$BOOT_CFG"
    echo "    Enabled disable_overscan=1 in $BOOT_CFG"
    break
  fi
done

# 6. Register systemd self-healing watchdog & device health agent
echo "[6/6] Registering systemd background services..."

cat <<EOT > /etc/systemd/system/nbkrist-watchdog.service
[Unit]
Description=NBKRIST Smart Signage Kiosk Watchdog
After=graphical.target network.target

[Service]
Type=simple
User=$PI_USER
EnvironmentFile=-/etc/nbkrist-kiosk.env
Environment=XDG_RUNTIME_DIR=/run/user/$PI_UID
Environment=DISPLAY=:0
Environment=XAUTHORITY=$PI_HOME/.Xauthority
ExecStart=/bin/bash $INSTALL_DIR/watchdog.sh
Restart=always
RestartSec=10

[Install]
WantedBy=graphical.target
EOT

cat <<EOT > /etc/systemd/system/nbkrist-agent.service
[Unit]
Description=NBKRIST Signage Device Health Agent
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$PI_USER
EnvironmentFile=-/etc/nbkrist-kiosk.env
ExecStart=/usr/bin/python3 $INSTALL_DIR/device-agent.py
Restart=always
RestartSec=15

[Install]
WantedBy=multi-user.target
EOT

systemctl daemon-reload
systemctl enable nbkrist-watchdog.service
systemctl enable nbkrist-agent.service

echo "========================================================"
echo " Setup complete!"
echo " 1. Edit /etc/nbkrist-kiosk.env with your APP_URL, DEPARTMENT, DEVICE_ID"
echo " 2. Ensure Desktop Autologin is enabled via: sudo raspi-config"
echo " 3. Reboot with: sudo reboot"
echo "========================================================"
