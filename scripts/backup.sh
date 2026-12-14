#!/usr/bin/env bash
# Multishop — PostgreSQL bazasining kunlik zaxira nusxasi (FR-TIZ-07, NFR-08, ADR-018).
#
# Ishlatish:  DATABASE_URL=postgresql://... scripts/backup.sh
#
# Muhit o'zgaruvchilari (qiymatlar git'ga yozilmaydi):
#   DATABASE_URL           majburiy; Prisma'ning ?schema=... parametri olib tashlanadi
#   BACKUP_DIR             nusxalar papkasi (standart ./backups)
#   BACKUP_RETENTION_DAYS  necha kun saqlanadi (standart 30)
#   BACKUP_PREFIX          fayl nomi boshi (standart multishop)
#   BACKUP_S3_BUCKET       berilsa nusxa S3-mos bucket'ga ham yuklanadi (aws CLI kerak)
#   BACKUP_S3_PREFIX       bucket ichidagi papka (standart backups)
#   BACKUP_S3_ENDPOINT     S3-mos xizmat manzili (Railway bucket, MinIO); AWS S3 uchun bo'sh
#   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_DEFAULT_REGION — aws CLI uchun
#
# Natija: <BACKUP_DIR>/<prefix>-YYYYMMDDTHHMMSSZ.dump (pg_dump custom format, siqilgan) va
# yonida .sha256. Nusxa pg_restore --list bilan tekshiriladi. Eski nusxalar (lokal va bucket'da)
# BACKUP_RETENTION_DAYS kundan keyin o'chiriladi. Tiklash tartibi: docs/backup.md.
set -euo pipefail
umask 077

: "${DATABASE_URL:?DATABASE_URL is required}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
PREFIX="${BACKUP_PREFIX:-multishop}"
S3_PREFIX="${BACKUP_S3_PREFIX:-backups}"

if ! [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] || [ "$RETENTION_DAYS" -lt 1 ]; then
  echo "BACKUP_RETENTION_DAYS must be a positive integer" >&2
  exit 2
fi
if ! [[ "$PREFIX" =~ ^[A-Za-z0-9_-]+$ ]]; then
  echo "BACKUP_PREFIX may contain only letters, digits, _ and -" >&2
  exit 2
fi

log() { printf '%s backup: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

# Prisma'ning `schema` parametri libpq'da yo'q — olib tashlanadi (parol log'ga yozilmaydi).
DB_URL="$(printf '%s' "$DATABASE_URL" | sed -E 's/([?&])schema=[^&]*(&|$)/\1/; s/[?&]$//')"

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
NAME="${PREFIX}-${STAMP}.dump"
FILE="${BACKUP_DIR%/}/${NAME}"
TMP="${FILE}.partial"
trap 'rm -f "$TMP"' EXIT

log "dumping database to ${FILE}"
pg_dump --dbname="$DB_URL" --format=custom --compress=9 --no-owner --no-privileges --file="$TMP"
# Nusxa o'qiladiganligini tekshirish (buzilgan fayl saqlanmaydi).
pg_restore --list "$TMP" >/dev/null
mv "$TMP" "$FILE"
(cd "$(dirname "$FILE")" && sha256sum "$NAME" >"${NAME}.sha256")
log "done: $(du -h "$FILE" | cut -f1)"

if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
  AWS_ARGS=()
  if [ -n "${BACKUP_S3_ENDPOINT:-}" ]; then AWS_ARGS+=(--endpoint-url "$BACKUP_S3_ENDPOINT"); fi
  DEST="s3://${BACKUP_S3_BUCKET}/${S3_PREFIX%/}"
  log "uploading to ${DEST}/"
  aws "${AWS_ARGS[@]}" s3 cp --only-show-errors "$FILE" "${DEST}/${NAME}"
  aws "${AWS_ARGS[@]}" s3 cp --only-show-errors "${FILE}.sha256" "${DEST}/${NAME}.sha256"

  # Bucket'dagi eski nusxalar: nomidagi sana bo'yicha (YYYYMMDD < bugun − RETENTION_DAYS).
  CUTOFF="$(date -u -d "-${RETENTION_DAYS} days" +%Y%m%d)"
  aws "${AWS_ARGS[@]}" s3 ls "${DEST}/" | awk '{print $4}' | while read -r key; do
    if [[ "$key" =~ ^${PREFIX}-([0-9]{8})T[0-9]{6}Z\.dump(\.sha256)?$ ]] &&
      [[ "${BASH_REMATCH[1]}" < "$CUTOFF" ]]; then
      log "pruning ${DEST}/${key}"
      aws "${AWS_ARGS[@]}" s3 rm --only-show-errors "${DEST}/${key}"
    fi
  done
fi

# Lokal eski nusxalar.
find "$BACKUP_DIR" -maxdepth 1 -type f \
  \( -name "${PREFIX}-*.dump" -o -name "${PREFIX}-*.dump.sha256" \) \
  -mtime +"$((RETENTION_DAYS - 1))" -print -delete | while read -r f; do log "pruned $f"; done

log "finished"
