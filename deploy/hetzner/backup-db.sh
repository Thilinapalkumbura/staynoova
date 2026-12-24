#!/usr/bin/env bash
# Backs up the database: a compressed SQL dump on the server, copied to a private R2 bucket.
# Runs nightly from cron, and before every deploy (deploy.sh --before-deploy).
#   deploy/hetzner/backup-db.sh [--before-deploy | --before-restore]
source "$(dirname "$0")/common.sh"

case "${1:-}" in
  "") kind="nightly" ;;
  --before-deploy) kind="predeploy" ;;
  --before-restore) kind="prerestore" ;;
  *) die "Unknown option $1" ;;
esac

user="$(env_get POSTGRES_USER)"; user="${user:-staynoova}"
db="$(env_get POSTGRES_DB)"; db="${db:-staynoova}"
dir="$SHARED_DIR/backups"
mkdir -p "$dir"
file="$dir/staynoova-$(date -u +%Y-%m-%dT%H%M%SZ)-$kind.sql.gz"

log "Dumping database '$db'…"
compose exec -T postgres pg_dump -U "$user" -d "$db" --no-owner --no-privileges --clean --if-exists | gzip -9 > "$file.tmp"
gzip -t "$file.tmp" || die "Backup file is corrupt"
grep -q 'PostgreSQL database dump' < <(gzip -dc "$file.tmp" | head -c 100000) || die "Backup doesn't look like a database dump"
mv "$file.tmp" "$file"
chmod 600 "$file"
log "Saved $file ($(du -h "$file" | cut -f1))."

# Keep the newest N backups of each kind on the server.
keep="$(env_get BACKUP_KEEP_LOCAL "$BACKUP_ENV_FILE")"; keep="${keep:-7}"
find "$dir" -name "staynoova-*-$kind.sql.gz" -type f | sort -r | tail -n +"$((keep + 1))" | xargs -r rm -f

bucket="$(env_get BACKUP_S3_BUCKET "$BACKUP_ENV_FILE")"
if [[ -z "$bucket" ]]; then
  log "WARNING: BACKUP_S3_BUCKET isn't set in $BACKUP_ENV_FILE, so this backup only exists on this server."
  exit 0
fi

log "Copying to R2 bucket '$bucket'…"
docker run --rm \
  -v "$dir:/backups:ro" \
  -e AWS_ACCESS_KEY_ID="$(env_get BACKUP_S3_ACCESS_KEY_ID "$BACKUP_ENV_FILE")" \
  -e AWS_SECRET_ACCESS_KEY="$(env_get BACKUP_S3_SECRET_ACCESS_KEY "$BACKUP_ENV_FILE")" \
  -e AWS_DEFAULT_REGION=auto \
  -e AWS_REQUEST_CHECKSUM_CALCULATION=when_required \
  -e AWS_RESPONSE_CHECKSUM_VALIDATION=when_required \
  amazon/aws-cli:2.27.0 s3 cp "/backups/$(basename "$file")" "s3://$bucket/db/$(basename "$file")" \
  --endpoint-url "$(env_get BACKUP_S3_ENDPOINT "$BACKUP_ENV_FILE")" --only-show-errors
log "✓ Backup uploaded to s3://$bucket/db/$(basename "$file")"
