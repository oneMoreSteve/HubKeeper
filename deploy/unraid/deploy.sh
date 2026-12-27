#!/usr/bin/env sh
# Met à jour Satisfactory Admin sur le NAS, sans jamais toucher au conteneur du jeu.
#   deploy/unraid/deploy.sh root@192.168.1.10
# Variables : SSH_OPTS (ex. "-o ControlPath=~/.ssh/cm-sfadmin"), DEST (défaut /mnt/user/appdata/satisfactory-admin)
# Le fichier .env et le dossier data/ du NAS ne sont jamais écrasés.
set -eu
HOST="${1:?Usage: $0 user@nas}"
DEST="${DEST:-/mnt/user/appdata/satisfactory-admin}"
SSH="ssh ${SSH_OPTS:-}"
cd "$(dirname "$0")/../.."

echo "→ Copie du code vers $HOST:$DEST/app"
$SSH "$HOST" "mkdir -p '$DEST/app' '$DEST/data'"
rsync -a --delete -e "$SSH" --no-owner --no-group \
  --exclude node_modules --exclude '*/node_modules' --exclude dist --exclude '*/dist' \
  --exclude .git --exclude .env --exclude .claude --exclude data --exclude docs --exclude .DS_Store \
  ./ "$HOST:$DEST/app/"

echo "→ Construction et redémarrage de l'interface seule (le jeu n'est pas concerné)"
$SSH "$HOST" "set -e
  cd '$DEST/app'
  test -f .env || { echo 'Fichier $DEST/app/.env manquant (voir deploy/unraid/.env.example)'; exit 1; }
  chown -R 99:100 '$DEST/app' '$DEST/data'
  docker compose -f deploy/unraid/docker-compose.admin.yml build
  docker compose -f deploy/unraid/docker-compose.admin.yml up -d --no-deps satisfactory-admin docker-proxy
  sleep 5
  docker ps --filter name=satisfactory --format '{{.Names}}\t{{.Status}}'"
echo "OK → http://${HOST#*@}:3080"
