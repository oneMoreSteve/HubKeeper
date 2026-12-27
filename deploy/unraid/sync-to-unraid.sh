#!/usr/bin/env sh
# Copies the source code (without node_modules or dist) to the NAS, so that the stack can build it.
# Usage: deploy/unraid/sync-to-unraid.sh root@192.168.1.10   (or root@tower.local)
set -eu
HOST="${1:?Usage: $0 user@nas [remote path]}"
DEST="${2:-/mnt/user/appdata/hubkeeper/app}"
cd "$(dirname "$0")/../.."
ssh "$HOST" "mkdir -p '$DEST'"
rsync -av --delete \
  --exclude node_modules --exclude '*/node_modules' \
  --exclude dist --exclude '*/dist' \
  --exclude .git --exclude .env --exclude .claude --exclude docs \
  ./ "$HOST:$DEST/"
echo "OK → $HOST:$DEST  (then: docker compose up -d --build in the stack)"
