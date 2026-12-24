#!/usr/bin/env bash
# Restores the database from a backup made by backup-db.sh. REPLACES ALL CURRENT DATA.
#   deploy/hetzner/restore-db.sh                         list the backups on this server
#   deploy/hetzner/restore-db.sh <file.sql.gz>           restore a backup on this server
#   deploy/hetzner/restore-db.sh --from-r2 <name.sql.gz> download from R2 first, then restore
source "$(dirname "$0")/common.sh"

dir="$SHARED_DIR/backups"
if [[ $# -eq 0 ]]; then
  log "Backups on this server (newest first):"
  find "$dir" -name 'staynoova-*.sql.gz' -type f | sort -r
  exit 0
fi

if [[ "$1" == "--from-r2" ]]; then
  name="$(basename "${2:?Give the backup file name, e.g. staynoova-2027-01-01T023000Z-nightly.sql.gz}")"
  bucket="$(env_get BACKUP_S3_BUCKET "$BACKUP_ENV_FILE")"
  [[ -n "$bucket" ]] || die "BACKUP_S3_BUCKET isn't set in $BACKUP_ENV_FILE"
  mkdir -p "$dir"
  docker run --rm -v "$dir:/backups" \
    -e AWS_ACCESS_KEY_ID="$(env_get BACKUP_S3_ACCESS_KEY_ID "$BACKUP_ENV_FILE")" \
    -e AWS_SECRET_ACCESS_KEY="$(env_get BACKUP_S3_SECRET_ACCESS_KEY "$BACKUP_ENV_FILE")" \
    -e AWS_DEFAULT_REGION=auto -e AWS_REQUEST_CHECKSUM_CALCULATION=when_required -e AWS_RESPONSE_CHECKSUM_VALIDATION=when_required \
    amazon/aws-cli:2.27.0 s3 cp "s3://$bucket/db/$name" "/backups/$name" \
    --endpoint-url "$(env_get BACKUP_S3_ENDPOINT "$BACKUP_ENV_FILE")" --only-show-errors
  file="$dir/$name"
else
  file="$1"
fi
[[ -f "$file" ]] || die "No such file: $file"
gzip -t "$file" || die "$file is corrupt"

user="$(env_get POSTGRES_USER)"; user="${user:-staynoova}"
db="$(env_get POSTGRES_DB)"; db="${db:-staynoova}"

if [[ "${RESTORE_CONFIRM:-}" != "yes" ]]; then
  read -r -p "This REPLACES all data in '$db' with $(basename "$file"). Type 'restore' to continue: " answer
  [[ "$answer" == "restore" ]] || die "Cancelled."
fi

log "Safety backup of the current data first…"
"$(dirname "$0")/backup-db.sh" --before-restore

log "Stopping the app…"
compose stop app
log "Restoring $(basename "$file")…"
gzip -dc "$file" | compose exec -T postgres psql -v ON_ERROR_STOP=1 --quiet -U "$user" -d "$db" >/dev/null
log "Starting the app…"
compose start app
wait_healthy "" || die "The app didn't come back after the restore. Check: docker compose -p staynoova logs app"
log "✓ Restored and the site is back up."
