#!/usr/bin/env sh
# Updates HubKeeper on the NAS without ever touching the game container.
#   deploy/unraid/deploy.sh root@192.168.1.10
# Variables: SSH_OPTS (e.g. "-o ControlPath=~/.ssh/cm-nas"), DEST (default /mnt/user/appdata/hubkeeper)
# The NAS's .env file and data/ folder are never overwritten.
set -eu
HOST="${1:?Usage: $0 user@nas}"
DEST="${DEST:-/mnt/user/appdata/hubkeeper}"
SSH="ssh ${SSH_OPTS:-}"
cd "$(dirname "$0")/../.."

echo "→ Copying the code to $HOST:$DEST/app"
$SSH "$HOST" "mkdir -p '$DEST/app' '$DEST/data'"
rsync -a --delete -e "$SSH" --no-owner --no-group \
  --exclude node_modules --exclude '*/node_modules' --exclude dist --exclude '*/dist' \
  --exclude .git --exclude .env --exclude .claude --exclude data --exclude .state --exclude docs --exclude .DS_Store \
  ./ "$HOST:$DEST/app/"

echo "→ Building and restarting HubKeeper only (the game is left alone)"
$SSH "$HOST" "set -e
  cd '$DEST/app'
  test -f .env || { echo 'Missing file $DEST/app/.env (see deploy/unraid/.env.example)'; exit 1; }
  chown -R 99:100 '$DEST/app' '$DEST/data'
  docker compose -f deploy/unraid/docker-compose.admin.yml build
  docker compose -f deploy/unraid/docker-compose.admin.yml up -d --no-deps hubkeeper docker-proxy
  sleep 5
  docker ps --filter name=satisfactory --filter name=hubkeeper --format '{{.Names}}\t{{.Status}}'"
echo "OK → http://${HOST#*@}:3080"
