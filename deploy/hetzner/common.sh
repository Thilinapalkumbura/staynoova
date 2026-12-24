#!/usr/bin/env bash
# Shared helpers for the Hetzner scripts. Sourced, not run.
# shellcheck disable=SC2034  # variables are used by the scripts that source this file

set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SHARED_DIR="${SHARED_DIR:-/opt/staynoova/shared}"
ENV_FILE="$SHARED_DIR/.env.production"
BACKUP_ENV_FILE="$SHARED_DIR/backup.env"
export SHARED_DIR
# Port the app listens on, on this server only (Caddy forwards to it).
APP_PORT="${APP_PORT:-3000}"
export APP_PORT

log() { printf '[%s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

# Reads KEY from an env file without executing it (values may contain <, >, spaces or quotes).
env_get() {
  local key="$1" file="${2:-$ENV_FILE}"
  [[ -f "$file" ]] || return 0
  sed -n "s/^${key}=//p" "$file" | tail -n 1 |
    sed -e 's/[[:space:]]\{1,\}#.*$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"
}

# Sets KEY=VALUE in an env file (replacing the last KEY= line, or appending), keeping it private.
env_set() {
  local key="$1" value="$2" file="${3:-$ENV_FILE}" tmp
  tmp="$(umask 077 && mktemp "$file.XXXXXX")"
  KEY="$key" VALUE="$value" awk '
    BEGIN { k = ENVIRON["KEY"] "=" }
    { lines[NR] = $0; if (index($0, k) == 1) last = NR }
    END {
      for (i = 1; i <= NR; i++) print (i == last ? k ENVIRON["VALUE"] : lines[i])
      if (!last) print k ENVIRON["VALUE"]
    }' "$file" > "$tmp"
  mv "$tmp" "$file"
}

# Waits up to ~90 s for the app to answer its health check (and, if given, to run image tag $1).
wait_healthy() {
  local want="${1:-}"
  for _ in $(seq 1 45); do
    if curl -fsS --max-time 3 "http://127.0.0.1:$APP_PORT/api/health" >/dev/null 2>&1; then
      [[ -z "$want" || "$(docker inspect --format '{{.Config.Image}}' "$(compose ps -q app)")" == "staynoova-app:$want" ]] && return 0
    fi
    sleep 2
  done
  return 1
}

compose() {
  docker compose --project-directory "$APP_DIR" -f "$APP_DIR/docker-compose.prod.yml" --env-file "$ENV_FILE" "$@"
}

require_env_file() {
  [[ -f "$ENV_FILE" ]] || die "$ENV_FILE is missing. Copy deploy/hetzner/env.production.example there and fill it in."
  local key
  for key in DOMAIN APP_URL SESSION_SECRET POSTGRES_PASSWORD; do
    [[ -n "$(env_get "$key")" ]] || die "$key is empty in $ENV_FILE"
  done
}
