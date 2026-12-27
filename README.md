<div align="center">

<img src="docs/images/logo.svg" width="120" alt="HubKeeper logo">

# HubKeeper

**Keep an eye on your Satisfactory factory, even when you are not in the game.**

A live map, clear alerts and your server's controls,<br>on your phone or on the screen next to the one you play on.

[Install it](#install-it) · [What you need](#what-you-need) · [Documentation](#documentation) · [Français](README.fr.md)

<img src="docs/images/map.en.webp" alt="Live map: machines, conveyors, storage and players" width="100%">

</div>

## Your factory, seen from above

Every machine at its real size, every conveyor with its direction, every power grid in its own colour. The map
follows you while you play, shows where your friends are, and a machine changes colour the moment something is wrong.

## Know what is wrong, and where

You come back to the game and something is off. HubKeeper already knows: the generator with no coal, the smelters
waiting for ore, the full container. Each problem gives its reason, its distance and a link to the spot on the map.

<table>
<tr>
<td width="50%"><img src="docs/images/todo.en.webp" alt="To-do list, most urgent first"></td>
<td width="50%"><img src="docs/images/dashboard.en.webp" alt="Dashboard"></td>
</tr>
</table>

## See what slows you down

What each line really makes, what is missing, and what is left to deliver for the next milestone.

<table>
<tr>
<td width="50%"><img src="docs/images/production.en.webp" alt="Production balance"></td>
<td width="50%"><img src="docs/images/goals.en.webp" alt="Goals"></td>
</tr>
</table>

## Always at hand

<div align="center">
<img src="docs/images/phone-dashboard.en.webp" width="31%" alt="Dashboard on a phone">
<img src="docs/images/phone-map.en.webp" width="31%" alt="Map on a phone">
<img src="docs/images/phone-todo.en.webp" width="31%" alt="To-do list on a phone">
</div>

## Your server, without starting the game

Save, load, download or import a game. Change the options, read the logs, restart. And let the factory pause by
itself when nobody has played for a while.

<table>
<tr>
<td width="50%"><img src="docs/images/saves.en.webp" alt="Saves"></td>
<td width="50%"><img src="docs/images/settings.en.webp" alt="Server settings"></td>
</tr>
</table>

<table>
<tr>
<td width="50%"><img src="docs/images/docker.en.webp" alt="Live logs and restart"></td>
<td width="50%"><img src="docs/images/console.en.webp" alt="Server console"></td>
</tr>
</table>

## Invite your friends with a QR code

Type a first name, show the code: they scan it, choose their password, and they are in. They see everything and
can break nothing.

<div align="center"><img src="docs/images/invite.en.webp" width="70%" alt="Invitation with a QR code"></div>

## Install it

On the machine that will host HubKeeper, with Docker:

```bash
git clone https://github.com/oneMoreSteve/HubKeeper.git hubkeeper
cd hubkeeper
./install.sh
```

The script looks for your game server, asks for what it cannot guess, then gives you a link. Open it, create your
account, and a short guide does the rest. **It never changes or restarts the game server.**

## What you need

| | HubKeeper alone | With the free mod [Ficsit Remote Monitoring](https://ficsit.app/mod/FicsitRemoteMonitoring) |
|---|:---:|:---:|
| Server state, saves, settings, console | ✓ | ✓ |
| Accounts, invitations, history | ✓ | ✓ |
| Live map, machines, power, production | | ✓ |
| Alerts, to-do list, goals, players' names | | ✓ |

The mod goes **on the server only**: players have nothing to install. You also need a Satisfactory 1.x dedicated
server and a machine with Docker. HubKeeper was built with the `robtme/satisfactory-server` image on Unraid;
other setups should work but have not been tested.

## Good to know

- **Your save files are never edited.** HubKeeper reads the game and uses its official commands.
- **It stays at home.** No account to create elsewhere, no tracking. The game's access token never reaches the browser.
- **English and French**, chosen by each person.
- **Free and open source**, under the [AGPL-3.0](LICENSE) license.

<sub>HubKeeper is an unofficial, community-made tool. It is not affiliated with or endorsed by Coffee Stain Studios.
Satisfactory is a trademark of its owner. HubKeeper ships no game assets: the map background
comes from the mod installed on your server. The screenshots show an invented factory; the map they show belongs to
Coffee Stain Studios.</sub>

---

## Documentation

<details>
<summary><b>How it works</b></summary>

The backend talks to the server's **official HTTPS API** (`POST https://<ip>:7777/api/v1`) and keeps the
admin token to itself; the browser only talks to the backend, behind a password. Everything about the
factory comes from the community mod
[Ficsit Remote Monitoring](https://ficsit.app/mod/FicsitRemoteMonitoring) (FRM), installed **on the server
only**. Without the mod you still get the dashboard, saves, settings, history and log.

It was built for the Docker image [`robtme/satisfactory-server`](https://github.com/robtme/satisfactory-server)
on Unraid. Other setups should work by adapting the paths in the compose file, but have not been tested.

</details>

<details>
<summary><b>Installation in detail</b></summary>

- A running, **claimed** game server with an administrator password.
- The API port (the game port, `7777/tcp` by default) reachable from the HubKeeper container.
- Docker with Docker Compose v2.

```bash
git clone https://github.com/oneMoreSteve/HubKeeper.git hubkeeper
cd hubkeeper
./install.sh
```

The script finds the game server if it runs in Docker on the same machine (otherwise it asks for its address),
asks for the access token, writes `.env` (readable by you only) and starts HubKeeper. It ends with a link that
opens the page where you create your administrator account. **It never changes or restarts the game server.**

The access token comes from the game: **Server Manager** → your server → log in as administrator →
**Console** → `server.GenerateAPIToken`. Leave the question empty to let the script create it with the server's
administrator password, which is not kept. The token does not expire and can be revoked with
`server.InvalidateAPITokens`.

When the repository publishes ready-made images, the script downloads them; otherwise it builds them, which
takes one to three minutes.

### First visit

1. Open the link given by the script and choose your name and password. Without the link, HubKeeper asks for the
   installation code: only the person who installed it can take the administrator account.
2. A short optional guide checks the connection to the game, invites the players and sets your preferences.
   No alert interrupts it, and for the ten minutes that follow only critical alerts show up; the rest waits in the
   map's bell. The guide can be opened again from **Preferences**.

### Inviting players

**Account → Invite a player**: type a first name, then have the QR code scanned or send the link. It works once,
for 7 days, can be cancelled, and only creates a viewer account. The guest chooses their own password. They must be
able to reach HubKeeper: same home network, or VPN.

</details>

<details>
<summary><b>Install by hand</b></summary>

`cp .env.example .env`, set `SF_HOST` and `SF_API_TOKEN`, then
`docker compose up -d --build`. The installation code is in `docker compose logs hubkeeper`. All variables are
described in [.env.example](.env.example).

| Compose file | Use |
|---|---|
| [docker-compose.yml](docker-compose.yml) | HubKeeper alone, set up by `.env` (used by `install.sh`) |
| [docker-compose.game-network.yml](docker-compose.game-network.yml) | added to it when the game runs in Docker on the same machine |
| [templates/hubkeeper.xml](templates/hubkeeper.xml) | template for Unraid's Docker page; without the Docker page of HubKeeper (logs, restart), which needs the compose files |
| [deploy/unraid/](deploy/unraid) | variants with fixed Unraid paths, including one with the game server |

</details>

<details>
<summary><b>Install Ficsit Remote Monitoring</b></summary>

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
  set `FicsitRemoteMonitoring.Server.uWS.Autostart` to `True`, restart the game, and set
  `FRM_URL=http://satisfactory-server:8080`. HubKeeper must be on the game's Docker network, which `install.sh`
  takes care of when it finds the game in Docker. No port needs publishing.

</details>

<details>
<summary><b>Update</b></summary>

```bash
./install.sh update
```

Your settings, accounts and sessions are kept. With the Unraid variant, from a development machine,
`deploy/unraid/deploy.sh root@NAS_IP` copies the code, builds, and restarts HubKeeper only.

</details>

<details>
<summary><b>Pages and options</b></summary>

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

</details>

<details>
<summary><b>Security</b></summary>

- `SF_API_TOKEN` is read by the backend only, never sent to the browser, and masked in the logs.
- The game server's self-signed certificate is accepted for `SF_HOST` only. `SF_CERT_FINGERPRINT_SHA256` pins it.
- Signed `httpOnly`, `SameSite=Lax` session cookie; limited sign-in attempts; passwords hashed with scrypt.
- Actions sent by another site, or by another service of the same machine, are refused. A strict content security policy applies to every page.
- The Docker socket is mounted only in a tiny separate container ([docker-guard](docker-guard/guard.mjs)) that
  allows three things on one container: state, logs and restart. Everything else gets a 403.
- Containers run without root, without Linux capabilities, on a read-only file system. Mods and backups are mounted read-only.
- HubKeeper is meant for a LAN. Do not expose it to the Internet without an HTTPS reverse proxy
  (then set `COOKIE_SECURE=true` and `PUBLIC_URL`).
- Found a flaw? See [SECURITY.md](SECURITY.md).

</details>

<details>
<summary><b>Troubleshooting</b></summary>

| Symptom | Where to look |
|---|---|
| **Offline** while the game is running | wrong `SF_HOST`/`SF_PORT`, or 7777/tcp not published by the game container |
| API token refused | `SF_API_TOKEN` badly copied or revoked: generate a new one |
| **Loading…** for a long time | normal for 30 to 90 s after loading a save; beyond 3 min, check the game container's logs |
| Signed out after each restart | the data folder is not kept, or not writable by the container's user |
| Mods or Backups folder not found | check the volumes in the compose file and read access for UID 99 |
| Docker page: refused by the guard | `GUARD_CONTAINER` and `DOCKER_CONTAINER_NAME` must name the same container |
| Guard: permission denied on the socket | set `DOCKER_GID` to the result of `stat -c %g /var/run/docker.sock` |

Backend logs: `docker logs -f hubkeeper` (`LOG_LEVEL=debug` for details).

</details>

<details>
<summary><b>Development</b></summary>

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

The README screenshots are made by `node scripts/screenshots.mjs`, on an invented factory (`MOCK_DEMO=1 npm run mock`).

</details>

## Thanks

To the authors of [Ficsit Remote Monitoring](https://docs.ficsit.app/ficsitremotemonitoring/latest/),
the [Satisfactory wiki](https://satisfactory.wiki.gg) and `robtme/satisfactory-server`.
