#!/usr/bin/env bash
# ==============================================================================
# Kush Dental Production Database Backup Script
# Creates a compressed, custom-format PostgreSQL dump (pg_dump -Fc),
# sets strict file permissions (0600), verifies archive integrity,
# and applies a 30-day retention cleanup.
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Target backup directory
BACKUP_DIR="${BACKUP_DIR:-/home/ubuntu/ssh dev/backups/db}"
mkdir -p "$BACKUP_DIR"
LOG_FILE="$BACKUP_DIR/backup.log"

log() {
    local msg="[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] $1"
    echo "$msg"
    echo "$msg" >> "$LOG_FILE"
}

log "Starting Kush Dental production database backup..."

# Load DATABASE_URL from .env if not explicitly set
if [ -z "${DATABASE_URL:-}" ] && [ -f "$PROJECT_ROOT/.env" ]; then
    DATABASE_URL=$(grep '^DATABASE_URL=' "$PROJECT_ROOT/.env" | cut -d'=' -f2- | tr -d '"' | tr -d "'")
fi

if [ -z "${DATABASE_URL:-}" ]; then
    log "ERROR: DATABASE_URL not found in environment or $PROJECT_ROOT/.env" >&2
    exit 1
fi

# Clean postgresql+asyncpg prefix if present
DUMP_URL=$(echo "$DATABASE_URL" | sed 's|^postgresql+asyncpg://|postgresql://|')

TIMESTAMP=$(date -u +"%Y%m%d_%H%M%S")
BACKUP_FILE="$BACKUP_DIR/kush_dental_prod_${TIMESTAMP}.dump"

# Execute pg_dump with custom compressed format
if ! pg_dump -Fc "$DUMP_URL" -f "$BACKUP_FILE"; then
    log "ERROR: pg_dump execution failed!" >&2
    rm -f "$BACKUP_FILE"
    exit 1
fi

# Restrict permissions: owner read/write only (principle of least privilege)
chmod 0600 "$BACKUP_FILE"

# Verify non-empty and minimum healthy threshold (> 10KB)
FILE_SIZE=$(stat -c%s "$BACKUP_FILE" 2>/dev/null || stat -f%z "$BACKUP_FILE" 2>/dev/null || wc -c < "$BACKUP_FILE")
if [ "$FILE_SIZE" -lt 10240 ]; then
    log "ERROR: Generated backup file is suspiciously small (${FILE_SIZE} bytes). Aborting." >&2
    exit 1
fi

# Verify archive integrity via pg_restore --list
if ! pg_restore --list "$BACKUP_FILE" > /dev/null 2>&1; then
    log "ERROR: Archive verification check failed for $BACKUP_FILE!" >&2
    exit 1
fi

log "SUCCESS: Database backup verified. File: $BACKUP_FILE (${FILE_SIZE} bytes)."

# Retention cleanup: delete dump files older than 30 days
DELETED_COUNT=0
while IFS= read -r old_file; do
    if [ -n "$old_file" ]; then
        rm -f "$old_file"
        log "Purged old backup: $old_file"
        DELETED_COUNT=$((DELETED_COUNT + 1))
    fi
done < <(find "$BACKUP_DIR" -maxdepth 1 -name "kush_dental_prod_*.dump" -type f -mtime +30)

log "Retention policy enforced. Old backups purged: $DELETED_COUNT."
log "Backup run completed successfully."
