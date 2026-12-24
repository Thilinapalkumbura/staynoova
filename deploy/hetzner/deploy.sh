#!/usr/bin/env bash
# Deploys the code in this folder. Run on the server (GitHub Actions does this after the tests pass).
#   deploy/hetzner/deploy.sh [tag]
# Steps: build new images (the site keeps running) → back up the database → run migrations →
# switch the app → check it's healthy → if not, switch back to the previous version.
source "$(dirname "$0")/common.sh"

tag="${1:-$(date -u +%Y%m%d%H%M%S)}"
[[ "$tag" =~ ^[A-Za-z0-9._-]+$ ]] || die "Invalid tag '$tag'"
require_env_file
mkdir -p "$SHARED_DIR/certs" "$SHARED_DIR/backups" "$SHARED_DIR/caddy-sites"
[[ -f "$SHARED_DIR/certs/origin.pem" && -f "$SHARED_DIR/certs/origin.key" ]] ||
  die "Cloudflare origin certificate missing: put origin.pem and origin.key in $SHARED_DIR/certs"

previous="$(cat "$SHARED_DIR/current-tag" 2>/dev/null || true)"
log "Deploying $tag (currently running: ${previous:-nothing})"

"$(dirname "$0")/update-cloudflare-ips.sh"
[[ -f "$SHARED_DIR/cloudflare-ips.caddy" ]] || die "No Cloudflare IP list yet (needs internet access to cloudflare.com)."

log "Building images…"
APP_TAG="$tag" compose build app migrate

log "Starting database and HTTPS proxy…"
compose up -d postgres caddy
# Caddy keeps its current settings if a reload fails, so the site stays up; say so instead of hiding it.
if ! reload_out="$(compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile 2>&1)"; then
  log "WARNING: Caddy kept its previous settings: $(grep -iE 'error|fail' <<< "$reload_out" | tail -n 2)"
fi

if [[ -n "$previous" ]]; then
  log "Backing up the database before migrating…"
  "$(dirname "$0")/backup-db.sh" --before-deploy
fi

log "Applying database migrations…"
APP_TAG="$tag" compose run --rm migrate

log "Starting the new version…"
APP_TAG="$tag" compose up -d --no-build app

if wait_healthy "$tag"; then
  echo "$tag" > "$SHARED_DIR/current-tag"
  [[ -n "$previous" ]] && echo "$previous" > "$SHARED_DIR/previous-tag"
  log "✓ $tag is live."
else
  log "✗ $tag failed its health check. Recent logs:"
  compose logs --tail 40 app || true
  if [[ -n "$previous" ]]; then
    log "Rolling back to $previous…"
    APP_TAG="$previous" compose up -d --no-build app
    if wait_healthy "$previous"; then
      log "Rolled back; $previous is live again."
    else
      log "Rollback also failed: check the server now."
    fi
  fi
  exit 1
fi

# Keep the 3 newest app/migrate images for rollbacks; remove older ones.
for repo in staynoova-app staynoova-migrate; do
  docker images "$repo" --format '{{.CreatedAt}}\t{{.Repository}}:{{.Tag}}' | sort -r | tail -n +4 | cut -f2 |
    while read -r image; do
      [[ "$image" == *":$tag" || "$image" == *":$previous" ]] || docker rmi "$image" >/dev/null 2>&1 || true
    done
done
docker image prune -f >/dev/null
