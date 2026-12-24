#!/usr/bin/env bash
# Switches the app back to the version that ran before the last deploy (its image is kept on the server).
#   deploy/hetzner/rollback.sh [tag]
# Note: database migrations are not undone. Keep migrations backward compatible (add, don't drop or rename
# in the same release), or restore the pre-deploy backup with restore-db.sh.
source "$(dirname "$0")/common.sh"

require_env_file
target="${1:-$(cat "$SHARED_DIR/previous-tag" 2>/dev/null || true)}"
[[ -n "$target" ]] || die "No previous version recorded. Available: $(docker images staynoova-app --format '{{.Tag}}' | tr '\n' ' ')"
docker image inspect "staynoova-app:$target" >/dev/null 2>&1 || die "Image staynoova-app:$target isn't on this server."

current="$(cat "$SHARED_DIR/current-tag" 2>/dev/null || true)"
log "Rolling back from ${current:-?} to $target…"
APP_TAG="$target" compose up -d --no-build app
wait_healthy "$target" || die "$target didn't become healthy. Check: docker compose -p staynoova logs app"
echo "$target" > "$SHARED_DIR/current-tag"
[[ -n "$current" ]] && echo "$current" > "$SHARED_DIR/previous-tag"
log "✓ $target is live."
