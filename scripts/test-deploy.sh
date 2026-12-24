#!/usr/bin/env bash
# Runs the Hetzner deployment checks locally: shellcheck + a full deployment rehearsal (≈ 5–10 min).
# On Linux it runs directly; on macOS/Windows it runs inside a Linux container that uses your Docker.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"

echo "== Shellcheck"
docker run --rm -v "$root/deploy/hetzner:/mnt:ro" --entrypoint sh koalaman/shellcheck-alpine:stable \
  -c 'cd /mnt && shellcheck -x *.sh' && echo "  ✓ scripts are clean"

if [[ "$(uname -s)" == "Linux" ]]; then
  exec bash deploy/hetzner/smoke-test.sh
fi
work="$(mktemp -d "${TMPDIR:-/tmp}/staynoova-smoke.XXXXXX")"
trap 'rm -rf "$work"' EXIT
docker run --rm --network host -v /var/run/docker.sock:/var/run/docker.sock \
  -v "$root:$root" -v "$work:$work" -w "$root" -e SMOKE_DIR="$work/run" docker:cli \
  sh -c 'apk add -q --no-cache bash curl openssl coreutils sed tar gzip findutils >/dev/null && bash deploy/hetzner/smoke-test.sh'
