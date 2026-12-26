#!/bin/bash
# Unified wrapper: delegates directly to start-kiosk.sh so all boot methods behave identically.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec /bin/bash "$SCRIPT_DIR/start-kiosk.sh" "$@"
