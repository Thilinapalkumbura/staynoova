#!/usr/bin/env bash
# Testing phase: serve the site at https://<server IP> instead of the domain.
#   deploy/hetzner/ip-access.sh on <server-ip>   start serving on the IP (self-signed HTTPS, not indexed)
#   deploy/hetzner/ip-access.sh off              back to the domain through Cloudflare (going live)
#   deploy/hetzner/ip-access.sh status
# While on: APP_URL is https://<ip> (links in emails point there) and the visitor IP for rate limits comes
# from Caddy, not from Cloudflare's header (anyone can send that header when Cloudflare isn't in front).
# Deploys keep this setting. The browser warns once about the certificate: that's expected.
source "$(dirname "$0")/common.sh"

SITES_DIR="$SHARED_DIR/caddy-sites"
SITE_FILE="$SITES_DIR/ip-access.caddy"
SAVED="$SHARED_DIR/ip-access.saved"

apply() {
  local tag
  tag="$(cat "$SHARED_DIR/current-tag" 2>/dev/null || true)"
  [[ -n "$tag" ]] || die "Nothing deployed yet: deploy first."
  compose up -d caddy >/dev/null 2>&1
  # Caddy may have just been (re)started and not accept a reload yet: retry before giving up.
  local out="" i
  for i in 1 2 3 4 5 6 7 8 9 10; do
    if out="$(compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile 2>&1)"; then out=""; break; fi
    sleep 2
  done
  [[ -z "$out" ]] || die "Caddy didn't accept the new settings (tried $i times): $(grep -iE 'error|fail' <<< "$out" | tail -n 3)"
  APP_TAG="$tag" compose up -d --no-build app >/dev/null 2>&1
  wait_healthy "$tag" || die "The app didn't come back. Check: docker compose -p staynoova logs app"
}

case "${1:-status}" in
  on)
    ip="${2:-}"
    [[ "$ip" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || die "Give the server's IPv4 address: ip-access.sh on 203.0.113.10"
    require_env_file
    mkdir -p "$SITES_DIR"
    if [[ ! -f "$SAVED" ]]; then
      { printf 'APP_URL=%s\n' "$(env_get APP_URL)"; printf 'TRUSTED_IP_HEADER=%s\n' "$(env_get TRUSTED_IP_HEADER)"; } > "$SAVED"
      chmod 600 "$SAVED"
    fi
    cat > "$SITE_FILE" <<EOF
# Written by ip-access.sh: testing on the IP address. Remove with: ip-access.sh off
https://$ip {
	tls internal
	header X-Robots-Tag "noindex, nofollow"
	encode zstd gzip
	request_body {
		max_size 60MB
	}
	reverse_proxy 127.0.0.1:{\$APP_PORT:3000}
	log
}
EOF
    env_set APP_URL "https://$ip"
    env_set TRUSTED_IP_HEADER ""
    apply
    log "✓ Serving on https://$ip (expect a one-time certificate warning in the browser)."
    ;;
  off)
    require_env_file
    if [[ -f "$SAVED" ]]; then
      env_set APP_URL "$(env_get APP_URL "$SAVED")"
      env_set TRUSTED_IP_HEADER "$(env_get TRUSTED_IP_HEADER "$SAVED")"
      rm -f "$SAVED"
    fi
    rm -f "$SITE_FILE"
    apply
    log "✓ IP access is off. The site is served on $(env_get APP_URL) through Cloudflare again."
    ;;
  status)
    if [[ -f "$SITE_FILE" ]]; then echo "IP access is ON: $(env_get APP_URL)"; else echo "IP access is off: $(env_get APP_URL)"; fi
    ;;
  *) die "Usage: ip-access.sh on <server-ip> | off | status" ;;
esac
