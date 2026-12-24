#!/usr/bin/env bash
# Creates the first admin on the live database (or makes an existing account an admin).
#   deploy/hetzner/create-admin.sh --email you@example.com --name "Your Name"
# You'll be asked for a password (min 8 characters).
source "$(dirname "$0")/common.sh"

require_env_file
tag="$(cat "$SHARED_DIR/current-tag" 2>/dev/null || true)"
[[ -n "$tag" ]] || die "Nothing deployed yet: deploy first."
tty=()
[[ -t 0 ]] || tty=(-T)
APP_TAG="$tag" compose run --rm "${tty[@]}" migrate npx tsx scripts/create-admin.ts "$@"
