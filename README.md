# HubKeeper

A self-hosted companion and admin portal for a **Satisfactory 1.x dedicated server**: live map, factory
health, goals, saves and server settings, from a phone or a second screen.

*[Version française](README.fr.md)*

> HubKeeper is an unofficial, community-made tool. It is not affiliated with or endorsed by Coffee Stain
> Studios. Satisfactory is a trademark of its owner. HubKeeper ships no game assets.

- **Know when to come back.** A blown fuse, a dry power plant or a starving line shows up at once, with the
  reason and the place on the map.
- **See your factory.** Real-size machines, conveyors and power grids on a live map that follows the players.
- **Know what to build next.** Current milestone, what is delivered, what is left, what is in storage.
- **Run the server without the game client.** Saves, options, logs, restart, and a pause when nobody plays.
- **Share it safely.** Administrator and viewer accounts. The game token never reaches the browser.
- **English and French**, chosen per person.

HubKeeper never edits your save files. It is designed for a home network and a few players.

## How it works

The backend talks to the server's **official HTTPS API** (`POST https://<ip>:7777/api/v1`) and keeps the
admin token to itself; the browser only talks to the backend, behind a password. Everything about the
factory comes from the community mod
[Ficsit Remote Monitoring](https://ficsit.app/mod/FicsitRemoteMonitoring) (FRM), installed **on the server
only**. Without the mod you still get the dashboard, saves, settings, history and log.

It was built for the Docker image [`robtme/satisfactory-server`](https://github.com/robtme/satisfactory-server)
on Unraid. Other setups should work by adapting the paths in the compose file, but have not been tested.

## Installation

### Requirements

- A running, **claimed** game server with an administrator password.
- The API port (the game port, `7777/tcp` by default) reachable from the HubKeeper container.
- Docker with Docker Compose, or Node 22 to run it by hand.

### 1. Create the API token

In the game: **Server Manager** → your server → log in as administrator → **Console** →
`server.GenerateAPIToken`. Copy the long string: it is your `SF_API_TOKEN`. It does not expire and can be
revoked with `server.InvalidateAPITokens`.

Without the game, this small tool asks for the administrator password (never stored) and does it for you:

```bash
npm ci && npm run build
SF_HOST=192.168.1.10 npm run token
```

### 2. Get the code and fill in `.env`

```bash
mkdir -p /mnt/user/appdata/hubkeeper/app
cd /mnt/user/appdata/hubkeeper/app
git clone <this repository's URL> .
cp .env.example .env
```

| Variable | Value |
|---|---|
| `SF_HOST` | LAN IP of the machine running the game server |
| `SF_PORT` | `7777` unless you changed `SERVERGAMEPORT` |
| `SF_API_TOKEN` | the token from step 1 |
| `ADMIN_PASSWORD` | password of the administrator account created on first start (`ADMIN_USERNAME`, `admin` by default) |
| `SESSION_SECRET` | `openssl rand -hex 32` (otherwise everyone is signed out at each restart) |

The other variables are described in [.env.example](.env.example).

### 3. Start it

```bash
docker compose up -d --build
```

HubKeeper is then at `http://<ip>:3080`, and `http://<ip>:3080/api/health` answers `{"ok":true}`.

Three compose files are provided:

| File | Use |
|---|---|
| [docker-compose.yml](docker-compose.yml) | HubKeeper alone, in its own stack |
| [deploy/unraid/docker-compose.admin.yml](deploy/unraid/docker-compose.admin.yml) | same, also joined to the game's Docker network (needed for FRM on Linux, see below); set `GAME_NETWORK` to that network's name |
| [deploy/unraid/docker-compose.yml](deploy/unraid/docker-compose.yml) | game server and HubKeeper in a single stack |

With the first two, installing or updating HubKeeper never recreates or restarts the game container.

### 4. Install Ficsit Remote Monitoring (recommended)

1. With the [Satisfactory Mod Manager](https://ficsit.app/) or `ficsit-cli`, add a **dedicated server**
   installation pointing to the game files, then add *Ficsit Remote Monitoring*. Its loader (SML) comes with it.
2. Restart the game server. Both mods should appear in HubKeeper's **Mods** page.
3. Set `FRM_ENABLED=true` in `.env` and restart HubKeeper.
4. To pause machines and flip switches remotely, also set `FRM_TOKEN`. The mod generates it on first start in
   `FactoryGame/Saved/Config/LinuxServer/GameUserSettings.ini`
   (`FicsitRemoteMonitoring.Server.uWS.AuthenticationToken`).

**Linux servers, two traps seen with FRM 1.5.6:**

- When installed by hand, the mod must go in `FactoryGame/Mods/GameFeatures/FicsitRemoteMonitoring/`
  (SML stays in `Mods/SML/`). Placed directly in `Mods/`, it loads but never starts.
- The game's API port may answer "function 'frm' not found". Work around it with the mod's own web server:
  set `FicsitRemoteMonitoring.Server.uWS.Autostart` to `True`, restart the game, use
  `docker-compose.admin.yml` and set `FRM_URL=http://satisfactory-server:8080`. No port needs publishing.

### Updating

```bash
cd /mnt/user/appdata/hubkeeper/app
git pull
docker compose up -d --build
```

Add `-f deploy/unraid/docker-compose.admin.yml` if you started it with that file. From a development machine,
`deploy/unraid/deploy.sh root@NAS_IP` copies the code, builds, and restarts HubKeeper only.

## What is inside

| Page | Content |
|---|---|
| Dashboard | server state, session, players, tier, phase, tick rate, what needs attention |
| Companion → Map | live map: machines, conveyors, power grids, resource nodes, collectibles, notes, players; factories, logistics, resources |
| Companion → Now | alerts, prioritised to-do list, players |
| Companion → Machines | machine wall, production balance, chains and bottlenecks, power, storage |
| Companion → Progress | goals, 24 h / 7 day history, log |
| Saves | save, load, download, import |
| Settings | server options, name, player password, automatic pause |
| Mods, Backups, Docker | installed mods, image backups, live logs, restart |
| Advanced | server console |
| Preferences | language, map, notifications, home page; per account or for one screen only |

**Automatic pause.** The game can only pause as soon as the last player leaves. HubKeeper can instead wait
`IDLE_PAUSE_DAYS` days without players, or pause when the factory has stalled with nobody online, and resumes
when someone joins.

**Notifications.** `NOTIFY_WEBHOOK_URL` accepts a Discord webhook, an [ntfy](https://ntfy.sh) topic or any
URL that takes JSON. `NOTIFY_LANG` sets their language (`en` or `fr`).

**Map background.** HubKeeper contains no game image: it shows the map that FRM installs on your server, or one you import.

**Accounts.** Administrators run the server; viewers follow the game without being able to change anything.
Rights are checked by the backend on every route. Lost the administrator password? Set `ADMIN_RESET=true` and
a new `ADMIN_PASSWORD`, restart, sign in, then set it back to `false`.

**Load on the server.** Through the API port, FRM reads run on the game thread. Raise `FRM_POLL_FACTORY_S` and
`FRM_LIVE_FACTORY_S` if you notice stutters.

## Security

- `SF_API_TOKEN` is read by the backend only, never sent to the browser, and masked in the logs.
- The game server's self-signed certificate is accepted for `SF_HOST` only. `SF_CERT_FINGERPRINT_SHA256` pins it.
- Signed `httpOnly`, `SameSite=Lax` session cookie; limited sign-in attempts; passwords hashed with scrypt.
- The Docker socket is mounted only in a tiny separate container ([docker-guard](docker-guard/guard.mjs)) that
  allows three things on one container: state, logs and restart. Everything else gets a 403.
- Containers run without root, without Linux capabilities, on a read-only file system. Mods and backups are mounted read-only.
- HubKeeper is meant for a LAN. Do not expose it to the Internet without an HTTPS reverse proxy
  (then set `COOKIE_SECURE=true`).

## Troubleshooting

| Symptom | Where to look |
|---|---|
| **Offline** while the game is running | wrong `SF_HOST`/`SF_PORT`, or 7777/tcp not published by the game container |
| API token refused | `SF_API_TOKEN` badly copied or revoked: generate a new one |
| **Loading…** for a long time | normal for 30 to 90 s after loading a save; beyond 3 min, check the game container's logs |
| Signed out after each restart | set `SESSION_SECRET` |
| Mods or Backups folder not found | check the volumes in the compose file and read access for UID 99 |
| Docker page: refused by the guard | `GUARD_CONTAINER` and `DOCKER_CONTAINER_NAME` must name the same container |
| Guard: permission denied on the socket | set `DOCKER_GID` to the result of `stat -c %g /var/run/docker.sock` |

Backend logs: `docker logs -f hubkeeper` (`LOG_LEVEL=debug` for details).

## Development

```bash
npm ci
npm run mock      # fake game server on 127.0.0.1:17777 and fake Docker proxy on 12375
SF_HOST=127.0.0.1 SF_PORT=17777 SF_API_TOKEN=mock-token ADMIN_PASSWORD=test1234 \
FRM_ENABLED=true FRM_TOKEN=frm-token STATE_DIR=./.state DOCKER_PROXY_URL=http://127.0.0.1:12375 npm run dev
```

The frontend is at `http://localhost:5173`. `npm run check` runs lint, types and tests; `npm run build` builds everything.

- `server/`: Fastify, TypeScript. `web/`: React, Vite, Tailwind.
- **Translations**: the code is written in English. French texts are in `web/src/i18n/fr.ts` (interface) and
  `server/src/i18n/frTexts.ts` (server); game names come from the official wiki through `scripts/build-fr-names.mjs`.
- Many code comments are still in French. Translating them is a welcome contribution.

## License

[AGPL-3.0](LICENSE): use it, change it, share it. If you offer a modified version to others, even as a hosted
service, you must publish its source code.

Thanks to the authors of [Ficsit Remote Monitoring](https://docs.ficsit.app/ficsitremotemonitoring/latest/),
the [Satisfactory wiki](https://satisfactory.wiki.gg) and `robtme/satisfactory-server`.
