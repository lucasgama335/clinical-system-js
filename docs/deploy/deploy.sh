#!/usr/bin/env bash
set -euo pipefail

cd /var/www/clinical-system
git pull --ff-only

echo "==> Atualizando Backend..."
cd /var/www/clinical-system/backend
npm ci
npm run build
npm run db:migrate

echo "==> Atualizando Frontend..."
cd /var/www/clinical-system/frontend
npm ci
npm run build

echo "==> Reiniciando API primeiro..."
sudo systemctl restart clinical-api

echo "==> Aguardando API ficar saudável..."
API_HEALTHY=0
for attempt in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:3333/health >/dev/null 2>&1; then
    API_HEALTHY=1
    break
  fi
  sleep 2
done

if [ "${API_HEALTHY}" -ne 1 ]; then
  echo "ERRO: clinical-api não respondeu em /health após 30 segundos." >&2
  sudo systemctl status clinical-api --no-pager >&2 || true
  exit 1
fi

curl -fsS http://127.0.0.1:3333/health && echo ""

echo "==> Reiniciando Worker de E-mail..."
if systemctl is-enabled --quiet clinical-mail || systemctl is-active --quiet clinical-mail; then
  sudo systemctl restart clinical-mail
fi

echo "==> Reiniciando Worker de WhatsApp..."
if systemctl is-enabled --quiet clinical-whatsapp || systemctl is-active --quiet clinical-whatsapp; then
  sudo systemctl restart clinical-whatsapp
fi

echo "Deploy concluído com sucesso!"
