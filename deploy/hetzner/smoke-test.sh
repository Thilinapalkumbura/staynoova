#!/usr/bin/env bash
# Rehearses a real Hetzner deployment on any Linux Docker host (CI runs it on every push):
# first deploy, origin lock, HTTPS through Caddy, backup + restore, an update, a broken release that must
# roll back by itself, a manual rollback, and testing on the IP address. Uses its own project name, port and folders, and cleans up.
# Don't run it on the live server (it uses ports 80/443).
#   deploy/hetzner/smoke-test.sh
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
WORK="${SMOKE_DIR:-$(mktemp -d)}"
export SHARED_DIR="$WORK/shared" COMPOSE_PROJECT_NAME="staynoova-smoke" APP_PORT="${APP_PORT:-3300}"
DOMAIN="smoke.test"
pass=0
ok() { pass=$((pass + 1)); printf '  ✓ %s\n' "$*"; }
fail() { printf '  ✗ %s\n' "$*" >&2; exit 1; }
section() { printf '\n== %s\n' "$*"; }

# shellcheck source=common.sh
source "$HERE/common.sh"

cleanup() {
  section "Cleaning up"
  compose --profile tools down -v --remove-orphans >/dev/null 2>&1 || true
  docker images --format '{{.Repository}}:{{.Tag}}' | grep -E '^staynoova-(app|migrate):smoke-' | xargs -r docker rmi -f >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

# Requests go to Caddy on this machine, as if for https://smoke.test.
via_caddy() { curl -sk --max-time 10 --resolve "$DOMAIN:443:127.0.0.1" --resolve "www.$DOMAIN:443:127.0.0.1" "$@"; }
allow_this_machine() {
  # Stand-in for Cloudflare: allow local connections so requests can be tested through Caddy.
  echo '@notCloudflare not remote_ip 127.0.0.1/32 ::1/128' > "$SHARED_DIR/cloudflare-ips.caddy"
  compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1
}
psql_q() { compose exec -T postgres psql -U staynoova -d staynoova -tAc "$1"; }

section "Preparing a fake server folder in $WORK"
mkdir -p "$SHARED_DIR/certs"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=$DOMAIN" \
  -addext "subjectAltName=DNS:$DOMAIN,DNS:www.$DOMAIN" \
  -keyout "$SHARED_DIR/certs/origin.key" -out "$SHARED_DIR/certs/origin.pem" >/dev/null 2>&1
cat > "$SHARED_DIR/.env.production" <<EOF
DOMAIN=$DOMAIN
APP_URL=https://$DOMAIN
SESSION_SECRET=$(openssl rand -hex 32)
POSTGRES_PASSWORD=$(openssl rand -hex 16)
TRUSTED_IP_HEADER=cf-connecting-ip
S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
EMAIL_FROM="Staynoova <bookings@$DOMAIN>"   # values with <, spaces and quotes must not break the scripts
EOF
echo "BACKUP_KEEP_LOCAL=3" > "$SHARED_DIR/backup.env"
ok "settings, certificate and folders ready"

section "1. First deploy"
"$HERE/deploy.sh" smoke-1
[[ "$(cat "$SHARED_DIR/current-tag")" == "smoke-1" ]] || fail "current version should be smoke-1"
grep -q '"ok":true' <<< "$(curl -fsS "http://127.0.0.1:$APP_PORT/api/health")" || fail "app not healthy"
ok "smoke-1 is live and healthy"
[[ $(psql_q "select count(*) from _prisma_migrations where finished_at is not null") -ge 1 ]] || fail "migrations didn't run"
ok "database migrations applied"
grep -q 'remote_ip 173.245.48.0/20' "$SHARED_DIR/cloudflare-ips.caddy" || fail "Cloudflare IP list wasn't generated"
ok "Cloudflare IP list downloaded"

printf 'smoke-admin-pass\n' | "$HERE/create-admin.sh" --email admin@smoke.test --name "Smoke Admin" >/dev/null
[[ "$(psql_q "select role from \"User\" where email = 'admin@smoke.test'")" == "admin" ]] || fail "create-admin didn't create an admin"
ok "first admin created with create-admin.sh"

section "2. Only Cloudflare may connect"
if via_caddy -o /dev/null "https://$DOMAIN/"; then fail "Caddy answered a non-Cloudflare visitor"; fi
ok "direct connections (not from Cloudflare) are cut off"
[[ -z "$(docker port "$(compose ps -q postgres)")" ]] || fail "Postgres has a published port"
[[ "$(docker port "$(compose ps -q app)")" == "3000/tcp -> 127.0.0.1:$APP_PORT" ]] || fail "app must only listen on 127.0.0.1"
ok "database port isn't published"

section "3. HTTPS through Caddy"
allow_this_machine
[[ "$(via_caddy -o /dev/null -w '%{http_code}' "https://$DOMAIN/")" == "200" ]] || fail "home page through Caddy"
ok "home page served over HTTPS"
headers="$(via_caddy -D - -o /dev/null -H 'Accept-Encoding: gzip' "https://$DOMAIN/")"
grep -qi '^content-security-policy:.*upgrade-insecure-requests' <<< "$headers" || fail "CSP with upgrade-insecure-requests missing"
grep -qi '^strict-transport-security:' <<< "$headers" || fail "HSTS missing"
grep -qi '^content-encoding: gzip' <<< "$headers" || fail "responses aren't compressed"
ok "security headers and compression"
[[ "$(via_caddy -o /dev/null -w '%{http_code} %{redirect_url}' "https://www.$DOMAIN/tours?x=1")" == "301 https://$DOMAIN/tours?x=1" ]] || fail "www redirect"
ok "www.$DOMAIN redirects to $DOMAIN"

section "4. Backup and restore"
psql_q "insert into \"Country\" (id, name, slug, description, image) values ('smoke-c', 'Smokeland', 'smokeland', 'x', '')" >/dev/null
"$HERE/backup-db.sh"
backup="$(find "$SHARED_DIR/backups" -name '*-nightly.sql.gz' | sort | tail -n 1)"
if [[ ! -s "$backup" ]] || ! gzip -t "$backup"; then fail "no valid backup file"; fi
ok "backup written: $(basename "$backup")"
psql_q "delete from \"Country\" where id = 'smoke-c'" >/dev/null
RESTORE_CONFIRM=yes "$HERE/restore-db.sh" "$backup"
[[ "$(psql_q "select name from \"Country\" where id = 'smoke-c'")" == "Smokeland" ]] || fail "restore didn't bring the data back"
curl -fsS "http://127.0.0.1:$APP_PORT/api/health" >/dev/null || fail "app not back after restore"
ok "restore brought deleted data back and the app is running"

section "5. Update"
"$HERE/deploy.sh" smoke-2 2>&1 | tee "$WORK/deploy-2.log"
[[ "$(cat "$SHARED_DIR/current-tag")" == "smoke-2" && "$(cat "$SHARED_DIR/previous-tag")" == "smoke-1" ]] || fail "versions after update"
ls "$SHARED_DIR"/backups/*-predeploy.sql.gz >/dev/null 2>&1 || fail "no backup before the update"
ok "smoke-2 live, smoke-1 kept for rollback, database backed up first"
[[ "$(compose exec -T caddy cat /etc/caddy/cloudflare-ips.caddy)" == "$(cat "$SHARED_DIR/cloudflare-ips.caddy")" ]] ||
  fail "Caddy doesn't see the refreshed Cloudflare IP list"
if grep -q 'Caddy kept its previous settings' "$WORK/deploy-2.log"; then fail "Caddy reload failed during the update"; fi
ok "Caddy sees the refreshed Cloudflare IP list"

section "6. A broken release rolls back by itself"
broken="$WORK/broken"
mkdir -p "$broken"
tar -C "$ROOT" --exclude=./node_modules --exclude='./.next*' --exclude=./.git --exclude=./coverage \
  --exclude=./test-results --exclude=./playwright-report --exclude=./uploads --exclude='./.env' --exclude=./e2e/.auth \
  -cf - . | tar -C "$broken" -xf -
sed -i.bak 's/return Response.json({ ok: true }/return Response.json({ ok: false }, { status: 503 }); return Response.json({ ok: true }/' \
  "$broken/src/app/api/health/route.ts"
grep -q 'status: 503 }); return' "$broken/src/app/api/health/route.ts" || fail "couldn't make the broken copy"
if "$broken/deploy/hetzner/deploy.sh" smoke-3; then fail "a broken release was accepted"; fi
[[ "$(cat "$SHARED_DIR/current-tag")" == "smoke-2" ]] || fail "current version changed after a failed deploy"
[[ "$(docker inspect --format '{{.Config.Image}}' "$(compose ps -q app)")" == "staynoova-app:smoke-2" ]] || fail "smoke-2 isn't running"
grep -q '"ok":true' <<< "$(curl -fsS "http://127.0.0.1:$APP_PORT/api/health")" || fail "site down after the failed release"
ok "smoke-3 was refused and smoke-2 is still serving"

section "7. Manual rollback"
"$HERE/rollback.sh"
[[ "$(cat "$SHARED_DIR/current-tag")" == "smoke-1" ]] || fail "rollback target"
[[ "$(docker inspect --format '{{.Config.Image}}' "$(compose ps -q app)")" == "staynoova-app:smoke-1" ]] || fail "smoke-1 isn't running"
ok "rolled back to smoke-1"

section "8. Testing on the IP address, then back to the domain"
app_env() { docker exec "$(compose ps -q app)" printenv "$1" || true; }
"$HERE/ip-access.sh" on 127.0.0.1
[[ "$(curl -sk --max-time 10 -o /dev/null -w '%{http_code}' https://127.0.0.1/)" == "200" ]] || fail "home page on https://<ip>"
grep -qi '^x-robots-tag: noindex' <<< "$(curl -sk --max-time 10 -D - -o /dev/null https://127.0.0.1/)" || fail "IP site must not be indexed"
[[ "$(curl -s --max-time 10 -o /dev/null -w '%{http_code} %{redirect_url}' http://127.0.0.1/hotels)" == "308 https://127.0.0.1/hotels" ]] ||
  fail "http://<ip> must redirect to https"
[[ "$(app_env APP_URL)" == "https://127.0.0.1" && -z "$(app_env TRUSTED_IP_HEADER)" ]] || fail "app settings for IP access"
[[ "$(stat -c %a "$SHARED_DIR/.env.production")" == "600" ]] || fail ".env.production must stay private"
ok "ip-access on: https://<ip> serves the site, not indexed, app uses the IP"
"$HERE/deploy.sh" smoke-4
[[ "$(curl -sk --max-time 10 -o /dev/null -w '%{http_code}' https://127.0.0.1/)" == "200" ]] || fail "a deploy turned IP access off"
ok "a deploy keeps IP access on"
"$HERE/ip-access.sh" off
if curl -sk --max-time 10 -o /dev/null https://127.0.0.1/; then fail "IP access still answering after off"; fi
[[ "$(app_env APP_URL)" == "https://$DOMAIN" && "$(app_env TRUSTED_IP_HEADER)" == "cf-connecting-ip" ]] || fail "settings not restored"
allow_this_machine
[[ "$(via_caddy -o /dev/null -w '%{http_code}' "https://$DOMAIN/")" == "200" ]] || fail "domain not served after off"
ok "ip-access off: IP refused, domain and original settings back"

printf '\n✓ All %d deployment checks passed.\n' "$pass"
