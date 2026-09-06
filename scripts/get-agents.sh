#!/bin/bash
# Wrapper script to call openclaw tasks list --json with the correct environment.
# Called by the TaskDeck server's /api/agents endpoint.

export HOME=/home/wlifferth
export PATH="/home/wlifferth/.npm-global/bin:$PATH"
export OPENCLAW_CLI=1
export OPENCLAW_SERVICE_KIND=gateway
export XDG_RUNTIME_DIR=/run/user/1000
export DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/1000/bus"

# Read gateway port from lock file if not set
if [ -z "$OPENCLAW_GATEWAY_PORT" ]; then
  LOCK_DIR="/tmp/openclaw-1000"
  if [ -d "$LOCK_DIR" ]; then
    for f in "$LOCK_DIR"/*.lock; do
      [ -f "$f" ] || continue
      # Lock file doesn't have port, use known default
      break
    done
  fi
  export OPENCLAW_GATEWAY_PORT=18789
fi

# openclaw tasks list --json writes JSON to stderr
exec /home/wlifferth/.npm-global/bin/openclaw tasks list --json 2>&1
