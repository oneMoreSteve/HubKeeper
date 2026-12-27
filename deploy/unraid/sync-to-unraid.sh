#!/usr/bin/env sh
# Copie le code source (sans node_modules ni dist) vers le NAS, pour que la stack puisse le construire.
# Usage : deploy/unraid/sync-to-unraid.sh root@192.168.1.10   (ou root@tower.local)
set -eu
HOST="${1:?Usage: $0 user@nas [chemin distant]}"
DEST="${2:-/mnt/user/appdata/satisfactory-admin}"
cd "$(dirname "$0")/../.."
ssh "$HOST" "mkdir -p '$DEST'"
rsync -av --delete \
  --exclude node_modules --exclude '*/node_modules' \
  --exclude dist --exclude '*/dist' \
  --exclude .git --exclude .env --exclude .claude --exclude docs \
  ./ "$HOST:$DEST/"
echo "OK → $HOST:$DEST  (ensuite : docker compose up -d --build dans la stack)"
