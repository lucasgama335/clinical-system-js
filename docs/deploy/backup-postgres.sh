#!/usr/bin/env bash
set -euo pipefail

# Carrega DB_USER e DB_NAME do .env do backend
set -a
source /var/www/clinical-system/backend/.env
set +a

TIMESTAMP="$(date +%Y-%m-%d_%H-%M-%S)"
WORK_DIR="/home/deploy/backups/tmp"
DUMP_FILE="${WORK_DIR}/clinical_${TIMESTAMP}.sql.gz"
ENC_FILE="${DUMP_FILE}.gpg"
PASSPHRASE_FILE="/home/deploy/backups/.backup-passphrase"
R2_DEST="r2backups:clinical-db-backups/daily"

mkdir -p "${WORK_DIR}"
trap 'rm -f "${DUMP_FILE}" "${ENC_FILE}"' EXIT

echo "[$(date -Is)] Iniciando backup do PostgreSQL..."

# 1) Gera dump consistente comprimido direto do container Docker
docker exec postgres pg_dump -U "${DB_USER}" -d "${DB_NAME}" --no-owner --no-acl | gzip -9 > "${DUMP_FILE}"

# Verifica se o arquivo não está vazio
if [ ! -s "${DUMP_FILE}" ]; then
  echo "ERRO: arquivo de dump vazio!" >&2
  exit 1
fi

# 2) Criptografa com AES-256 antes de sair da VPS (LGPD)
gpg --batch --yes --symmetric --cipher-algo AES256 \
  --passphrase-file "${PASSPHRASE_FILE}" \
  -o "${ENC_FILE}" "${DUMP_FILE}"

# 3) Envia para o Cloudflare R2
rclone copyto "${ENC_FILE}" "${R2_DEST}/clinical_${TIMESTAMP}.sql.gz.gpg"

echo "[$(date -Is)] Backup concluído e enviado ao R2: clinical_${TIMESTAMP}.sql.gz.gpg"
