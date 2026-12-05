#!/usr/bin/env bash
# Deploy kame to jimmy@hana-server: rsync, build on hana (amd64), install the Quadlet, start on :8790.
#   ./scripts/deploy-hana.sh [--dry-run]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${DEPLOY_HOST:-jimmy@hana-server}"
REMOTE_APP="${DEPLOY_REMOTE_APP:-kame}"
REMOTE_DATA="${DEPLOY_REMOTE_DATA:-kame-data}"
PORT="${DEPLOY_PORT:-8790}"
DRY_RUN=0
[[ "${1:-}" == "--dry-run" ]] && DRY_RUN=1

echo "==> rsync ${ROOT}/ -> ${HOST}:${REMOTE_APP}/"
rsync -az --delete --stats \
  --exclude .git --exclude .claude --exclude node_modules --exclude dist \
  --exclude '*.db' --exclude '*.db-*' --exclude .DS_Store \
  "${ROOT}/" "${HOST}:${REMOTE_APP}/"

if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "==> dry-run: skip build and start"
  exit 0
fi

ssh -o BatchMode=yes "$HOST" env PORT="$PORT" REMOTE_APP="$REMOTE_APP" REMOTE_DATA="$REMOTE_DATA" bash -s <<'REMOTE'
set -euo pipefail
QUADLET_DIR="${HOME}/.config/containers/systemd"
mkdir -p "${HOME}/${REMOTE_DATA}" "$QUADLET_DIR"
cd "${HOME}/${REMOTE_APP}"
podman build -f Containerfile -t localhost/kame:latest .
cp deploy/kame.container "${QUADLET_DIR}/kame.container"
systemctl --user daemon-reload
systemctl --user restart kame.service
ok=0
for _ in $(seq 1 60); do
  curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1 && { ok=1; break; }
  sleep 1
done
if [[ "$ok" -ne 1 ]]; then
  journalctl --user -u kame.service -n 80 --no-pager >&2 || true
  exit 1
fi
curl -fsS "http://127.0.0.1:${PORT}/api/health"; echo
echo "UFW (Tailscale only): sudo ufw allow from 100.64.0.0/10 to any port ${PORT} proto tcp comment 'kame tailscale'"
REMOTE
