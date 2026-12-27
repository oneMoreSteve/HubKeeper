#!/bin/sh
# Installs HubKeeper:  ./install.sh
# Updates it:          ./install.sh update
# Asks for the game server and its token, writes .env (readable by you only), starts Docker, and gives the code
# that opens the administrator account. The game server itself is never changed nor restarted.
set -eu
cd "$(dirname "$0")"

case "${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}" in fr*) FRENCH=1 ;; *) FRENCH= ;; esac
t() { if [ -n "$FRENCH" ]; then printf '%s' "$2"; else printf '%s' "$1"; fi; }
say() { printf '%s\n' "$(t "$1" "$2")"; }
die() { printf '\n✗ %s\n' "$(t "$1" "$2")" >&2; exit 1; }
# ask VARIABLE "question" "question en français" [default]
ask() {
  if [ -n "${4:-}" ]; then printf '%s [%s] ' "$(t "$2" "$3")" "$4"; else printf '%s ' "$(t "$2" "$3")"; fi
  IFS= read -r answer || die "No answer: installation stopped." "Pas de réponse : installation arrêtée."
  eval "$1=\${answer:-\${4:-}}"
}
# Same, without showing what is typed.
ask_secret() {
  printf '%s ' "$(t "$2" "$3")"
  if [ -t 0 ]; then
    trap 'stty echo; exit 130' INT TERM
    stty -echo
    IFS= read -r answer || answer=
    stty echo
    trap - INT TERM
  else IFS= read -r answer || answer=; fi
  echo
  eval "$1=\$answer"
}
yes_no() {
  ask reply "$1" "$2" "$(t Y O)"
  case "$reply" in [YyOo]*) return 0 ;; *) return 1 ;; esac
}
from_env() { sed -n "s/^$1=//p" .env | tail -n 1 | sed "s/^'\(.*\)'\$/\1/"; }

command -v docker >/dev/null 2>&1 || die "Docker is not installed: https://docs.docker.com/get-docker/" "Docker n'est pas installé : https://docs.docker.com/get-docker/"
docker compose version >/dev/null 2>&1 || die "Docker Compose v2 is missing (the \"docker compose\" command)." "Docker Compose v2 manque (la commande « docker compose »)."
docker info >/dev/null 2>&1 || die "Docker does not answer. Is it running? Are you allowed to use it (sudo)?" "Docker ne répond pas. Est-il démarré ? Avez-vous le droit de l'utiliser (sudo) ?"

# ---------------------------------------------------------------- image: ready-made if there is one, else built here
prepare_images() {
  if [ -n "$IMAGE" ] && docker pull -q "$IMAGE" >/dev/null 2>&1 && docker pull -q "$GUARD" >/dev/null 2>&1; then
    say "✓ Ready-made image downloaded" "✓ Image prête téléchargée"
  else
    say "• Building the image here, one to three minutes…" "• Construction de l'image ici, une à trois minutes…"
    IMAGE=hubkeeper:local
    GUARD=hubkeeper-docker-guard:local
    log=$(mktemp)
    if ! { docker build -q -t "$IMAGE" . && docker build -q -t "$GUARD" docker-guard; } >"$log" 2>&1; then
      tail -n 30 "$log" >&2
      rm -f "$log"
      die "The image could not be built (see above)." "L'image n'a pas pu être construite (voir ci-dessus)."
    fi
    rm -f "$log"
    say "✓ Image built" "✓ Image construite"
  fi
}
# Image published by the GitHub repository this folder was cloned from.
published_image() {
  repo=$(git config --get remote.origin.url 2>/dev/null | sed -n 's#^.*github\.com[:/]\([^/]*/[^/]*\)$#\1#p' | sed 's/\.git$//' | tr '[:upper:]' '[:lower:]')
  if [ -n "$repo" ]; then echo "ghcr.io/$repo:latest"; fi
}

start() {
  docker compose up -d --no-build --remove-orphans || die "HubKeeper did not start. If port 3080 is taken, set HUBKEEPER_PORT in .env and run this script again." "HubKeeper n'a pas démarré. Si le port 3080 est pris, changez HUBKEEPER_PORT dans .env et relancez ce script."
  tries=0
  until docker compose exec -T hubkeeper wget -qO- http://127.0.0.1:3080/api/health >/dev/null 2>&1; do
    tries=$((tries + 1))
    if [ "$tries" -ge 30 ]; then
      docker compose logs --tail 20 hubkeeper >&2
      die "HubKeeper does not answer (see the log above)." "HubKeeper ne répond pas (voir le journal ci-dessus)."
    fi
    sleep 1
  done
}

address() {
  ip=$(ip route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -n 1)
  [ -n "$ip" ] || ip=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)
  port=$(from_env HUBKEEPER_PORT)
  url=$(from_env PUBLIC_URL)
  echo "${url:-http://${ip:-localhost}:${port:-3080}}"
}
finish() {
  url=$(address)
  code=$(docker compose exec -T hubkeeper node server/dist/cli/setupCode.js 2>/dev/null | tr -d '\r\n' || true)
  echo
  if [ -n "$code" ]; then
    say "✓ HubKeeper is running. Open this address to create your account:" "✓ HubKeeper tourne. Ouvrez cette adresse pour créer votre compte :"
    printf '\n    %s/#setup=%s\n\n' "$url" "$code"
    printf '    %s %s\n\n' "$(t "Code, if it is asked for:" "Code, s'il est demandé :")" "$code"
  else
    say "✓ HubKeeper is running: $url" "✓ HubKeeper tourne : $url"
  fi
}

# ---------------------------------------------------------------- already installed: update or restart
if [ -f .env ]; then
  say "Your settings (.env) are kept." "Vos réglages (.env) sont conservés."
  if [ "${1:-}" = update ]; then git pull --ff-only || die "The code could not be updated." "Le code n'a pas pu être mis à jour."; fi
  # An image chosen in .env wins; otherwise the one published by the repository, if any.
  IMAGE=$(from_env HUBKEEPER_IMAGE)
  GUARD=$(from_env GUARD_IMAGE)
  case "$IMAGE" in '' | *:local) IMAGE=$(published_image) GUARD=${IMAGE%:latest}-docker-guard:latest ;; esac
  prepare_images
  export HUBKEEPER_IMAGE="$IMAGE" GUARD_IMAGE="$GUARD"
  start
  finish
  exit 0
fi
[ "${1:-}" != update ] || die "Nothing to update yet: run ./install.sh first." "Rien à mettre à jour : lancez d'abord ./install.sh."

echo "HubKeeper"
IMAGE=$(published_image)
GUARD=${IMAGE%:latest}-docker-guard:latest
prepare_images

# ---------------------------------------------------------------- game server: found in Docker, or typed
SF_HOST= SF_PORT=7777 NETWORK= GAME= FILES= BACKUPS= GID=
found=$(docker ps --format '{{.Names}} {{.Image}}' | grep -i satisfactory | grep -vi hubkeeper | head -n 1 | cut -d ' ' -f 1 || true)
if [ -n "$found" ] && yes_no "Game server found in Docker: $found. Use it?" "Serveur de jeu trouvé dans Docker : $found. L'utiliser ?"; then
  GAME=$found
  # On its own network, the game is called by its container name. The default networks have no names.
  NETWORK=$(docker inspect "$GAME" -f '{{range $n, $_ := .NetworkSettings.Networks}}{{println $n}}{{end}}' | grep -Evx 'bridge|host|none' | sed '/^$/d' | head -n 1 || true)
  if [ -n "$NETWORK" ]; then SF_HOST=$GAME; fi
  config=$(docker inspect "$GAME" -f '{{range .Mounts}}{{if eq .Destination "/config"}}{{.Source}}{{end}}{{end}}')
  if [ -n "$config" ]; then FILES=$config/gamefiles/FactoryGame BACKUPS=$config/backups; fi
  # Group of the socket as containers see it (it differs from the host's on Docker Desktop).
  GID=$(docker run --rm --user 0:0 -v /var/run/docker.sock:/var/run/docker.sock:ro "$IMAGE" stat -c %g /var/run/docker.sock)
fi

# Runs a small HubKeeper tool. Secrets go through the environment or the input, never on the command line.
tool() {
  if [ -n "$NETWORK" ]; then set -- --network "$NETWORK" "$IMAGE" node "$@"; else set -- "$IMAGE" node "$@"; fi
  docker run --rm -i -e SF_HOST -e SF_PORT -e SF_API_TOKEN "$@"
}
export SF_HOST SF_PORT SF_API_TOKEN=
while :; do
  if [ -z "$SF_HOST" ]; then
    ask SF_HOST "Address of the game server (e.g. 192.168.1.10):" "Adresse du serveur de jeu (ex. 192.168.1.10) :"
    ask SF_PORT "Port:" "Port :" 7777
    case "$SF_HOST" in '' | *[!A-Za-z0-9.:_-]*) say "✗ This is not an address." "✗ Ce n'est pas une adresse."; SF_HOST=; continue ;; esac
    case "$SF_PORT" in '' | *[!0-9]*) say "✗ The port is a number." "✗ Le port est un nombre."; SF_HOST=; continue ;; esac
  fi
  if tool server/dist/cli/check.js </dev/null >/dev/null 2>&1; then
    say "✓ The game server answers" "✓ Le serveur de jeu répond"
    break
  fi
  say "✗ No answer from $SF_HOST:$SF_PORT." "✗ Pas de réponse de $SF_HOST:$SF_PORT."
  if ! yes_no "Try another address?" "Essayer une autre adresse ?"; then break; fi
  SF_HOST=
done

say "
Access token: in the game, Server Manager > Console > server.GenerateAPIToken.
Or leave it empty: HubKeeper creates it with the server's administrator password (not kept)." "
Token d'accès : dans le jeu, Gestionnaire de serveurs > Console > server.GenerateAPIToken.
Ou laissez vide : HubKeeper le crée avec le mot de passe administrateur du serveur (non conservé)."
while :; do
  ask_secret SF_API_TOKEN "Token (hidden):" "Token (masqué) :"
  if [ -z "$SF_API_TOKEN" ]; then
    ask_secret password "Server administrator password (hidden):" "Mot de passe administrateur du serveur (masqué) :"
    SF_API_TOKEN=$(printf '%s' "$password" | tool server/dist/cli/token.js --stdin 2>/dev/null) || SF_API_TOKEN=
    password=
    if [ -z "$SF_API_TOKEN" ]; then
      say "✗ The token could not be created: wrong password, or server not reachable." "✗ Le token n'a pas pu être créé : mauvais mot de passe, ou serveur injoignable."
      yes_no "Try again?" "Réessayer ?" && continue
      die "Installation stopped, nothing was written." "Installation arrêtée, rien n'a été écrit."
    fi
  fi
  case "$SF_API_TOKEN" in *[!A-Za-z0-9+/=._-]*) say "✗ This does not look like a token." "✗ Cela ne ressemble pas à un token."; continue ;; esac
  if session=$(tool server/dist/cli/check.js </dev/null 2>/dev/null); then
    say "✓ Token accepted. Current game: ${session:-none}" "✓ Token accepté. Partie en cours : ${session:-aucune}"
    break
  else status=$?; fi
  if [ "$status" = 4 ]; then
    say "✗ The game refuses this token." "✗ Le jeu refuse ce token."
    continue
  fi
  say "! The token could not be checked. You can correct it later in .env." "! Le token n'a pas pu être vérifié. Vous pourrez le corriger plus tard dans .env."
  break
done

# ---------------------------------------------------------------- .env and data folder
if [ -d /mnt/user/appdata ]; then uid=99 gid=100 # Unraid
elif [ "$(id -u)" = 0 ]; then uid=${SUDO_UID:-1000} gid=${SUDO_GID:-1000}
else uid=$(id -u) gid=$(id -g); fi
mkdir -p data/none
if [ "$(id -u)" = 0 ]; then chown -R "$uid:$gid" data; fi
secret=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')

umask 077
{
  echo "# Written by install.sh. Holds secrets: do not share it. Other settings: see .env.example"
  echo "SF_HOST=$SF_HOST"
  echo "SF_PORT=$SF_PORT"
  echo "SF_API_TOKEN='$SF_API_TOKEN'"
  echo "SESSION_SECRET=$secret"
  echo
  echo "HUBKEEPER_PORT=3080"
  echo "HUBKEEPER_IMAGE=$IMAGE"
  echo "GUARD_IMAGE=$GUARD"
  echo "PUID=$uid"
  echo "PGID=$gid"
  if [ -n "$GAME" ]; then
    echo
    echo "# Game container on this machine: logs and restart from HubKeeper"
    echo "COMPOSE_PROFILES=docker"
    echo "DOCKER_PROXY_URL=http://docker-proxy:2375"
    echo "DOCKER_CONTAINER_NAME=$GAME"
    echo "DOCKER_GID=$GID"
    if [ -n "$NETWORK" ]; then
      echo "COMPOSE_FILE=docker-compose.yml:docker-compose.game-network.yml"
      echo "GAME_NETWORK=$NETWORK"
    fi
    if [ -n "$FILES" ]; then
      echo "GAME_FILES_DIR='$FILES'"
      echo "GAME_BACKUPS_DIR='$BACKUPS'"
    fi
  fi
  echo
  echo "# Ficsit Remote Monitoring mod (live map and factory): true once it is installed on the server"
  echo "FRM_ENABLED=false"
  echo "FRM_TOKEN="
  echo "NOTIFY_LANG=$(t en fr)"
} >.env.tmp
mv .env.tmp .env
say "✓ Settings written in .env" "✓ Réglages écrits dans .env"

# From here on, .env is the only source.
unset SF_HOST SF_PORT SF_API_TOKEN
start
finish
