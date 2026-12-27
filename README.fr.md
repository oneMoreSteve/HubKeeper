# HubKeeper

*[English version](README.md)*

> HubKeeper est un outil communautaire non officiel, sans lien avec Coffee Stain Studios.

Interface web d'administration, auto-hébergée, pour un serveur dédié **Satisfactory 1.x** qui tourne en
Docker (image `robtme/satisfactory-server`) sur Unraid. Pensée pour un usage LAN à 2-3 joueurs,
utilisable depuis un iPhone.

Elle pilote le serveur via son **API HTTPS officielle** (`POST https://<ip>:7777/api/v1`). Le token
admin reste côté backend ; le navigateur ne parle qu'au backend, protégé par mot de passe.

| Version | Fonctionnalités |
|---|---|
| **V1** (livrée) | Tableau de bord (état, session, joueurs, tier, phase, tick rate, rafraîchi toutes les 10 s) · Sauvegardes (lister, sauvegarder, charger, télécharger, importer) · Console « Avancé » avec commandes utiles et historique |
| **V2** (livrée) | Réglages serveur (options, nom, mot de passe joueurs) · Mods installés · Backups automatiques de l'image · Logs Docker en direct et redémarrage du conteneur |
| **V3** (livrée) | Onglet « Usine » via le mod Ficsit Remote Monitoring : énergie, générateurs, machines à l'arrêt et pourquoi, bilan de production, joueurs nommés, alertes avec notifications Discord / ntfy, pause de machines et interrupteurs à distance |

---

## 1. Prérequis

- Le serveur de jeu tourne, est **revendiqué** (claimed) et a un mot de passe administrateur.
- Le port de l'API (= port de jeu, `7777/tcp` par défaut) est joignable depuis le conteneur de l'interface.
- Docker + Docker Compose sur Unraid (plugin *Docker Compose Manager*), ou Node 22 pour un lancement manuel.

## 2. Générer le token admin (`SF_API_TOKEN`)

Le token applicatif est généré par la commande console `server.GenerateAPIToken`. Il **n'expire pas**
et peut être révoqué avec `server.InvalidateAPITokens`.

### Méthode A — depuis le jeu (recommandée)

1. Lancez Satisfactory → **Gestionnaire de serveur** → sélectionnez votre serveur et connectez-vous en administrateur.
2. Onglet **Console** → tapez `server.GenerateAPIToken` → Entrée.
3. Copiez la longue chaîne affichée (deux parties séparées par un point). C'est votre `SF_API_TOKEN`.

### Méthode B — en ligne de commande, sans le jeu

Le dépôt contient un petit utilitaire qui se connecte avec le mot de passe administrateur (saisi au
clavier, jamais stocké) puis exécute la commande pour vous :

```bash
npm ci && npm run build
SF_HOST=192.168.1.10 npm run token
```

> Le conteneur Docker du serveur de jeu n'a pas de console interactive : `docker attach` ne permet
> pas de taper la commande, d'où ces deux méthodes.

## 3. Installation sur Unraid

### 3.1 Récupérer le projet

Dans un terminal Unraid (ou via SSH) :

```bash
mkdir -p /mnt/user/appdata/hubkeeper
cd /mnt/user/appdata/hubkeeper
git clone <URL de ce dépôt> .
cp .env.example .env
```

### 3.2 Renseigner `.env`

Ouvrez `.env` et complétez au minimum :

| Variable | Valeur |
|---|---|
| `SF_HOST` | IP LAN du NAS (ou du conteneur du serveur de jeu) |
| `SF_PORT` | `7777` sauf si vous avez changé `SERVERGAMEPORT` |
| `SF_API_TOKEN` | le token de l'étape 2 |
| `ADMIN_PASSWORD` | mot de passe du compte administrateur créé au premier démarrage (identifiant `ADMIN_USERNAME`, `admin` par défaut) |
| `SESSION_SECRET` | `openssl rand -hex 32` (sinon tout le monde est déconnecté à chaque redémarrage) |
| `IDLE_PAUSE_DAYS` | jours sans joueur avant la pause automatique différée (0 = désactivé) |

Les autres variables sont documentées dans [.env.example](.env.example).

### 3.3 Démarrer avec Docker Compose

Dans l'interface Unraid : **Docker → Compose → Add New Stack**, nom `hubkeeper`, puis collez
le contenu de [docker-compose.yml](docker-compose.yml) (ou pointez la stack sur le dossier cloné) et
cliquez **Compose Up**. En ligne de commande :

```bash
docker compose up -d --build
```

L'interface est alors disponible sur `http://<ip-du-nas>:3080`.

La stack contient deux conteneurs :

- `hubkeeper` : le backend Fastify qui sert aussi le frontend. Tourne en utilisateur
  `99:100` (nobody:users), monte les mods et les backups **en lecture seule** (utile en V2).
- `docker-proxy` : **garde Docker en liste blanche** (`docker-guard/guard.mjs`, aucune dépendance),
  seul conteneur à monter `/var/run/docker.sock`. Elle n'autorise, pour le conteneur fixé par
  `GUARD_CONTAINER`, que `GET …/json` (état), `GET …/logs` (journaux) et `POST …/restart?t≤120` ;
  tout le reste (création de conteneur, exec, autres conteneurs, images, volumes, version…) reçoit
  un 403 sans jamais atteindre le daemon. Utilisateur non root (groupe docker de l'hôte via
  `DOCKER_GID`, 281 par défaut sur Unraid), système de fichiers en lecture seule, aucune capacité.
  L'interface n'accède jamais directement au socket.
- Les deux conteneurs tournent avec `no-new-privileges`, `cap_drop: ALL`, une limite de processus,
  et `hubkeeper` a un système de fichiers en lecture seule (son état est dans `/data/state`).

### 3.4 Vérifier

- `http://<ip-du-nas>:3080/api/health` répond `{"ok":true}`.
- Après connexion, le tableau de bord affiche **En ligne**. S'il affiche **Hors ligne**, voir le dépannage.

## 3 bis. Déploiement recommandé : stack séparée (le jeu n'est jamais touché)

[deploy/unraid/docker-compose.admin.yml](deploy/unraid/docker-compose.admin.yml) ne contient que
l'interface et le proxy Docker. La déployer ou la mettre à jour ne recrée ni ne redémarre jamais le
conteneur `satisfactory-server`, même avec une partie en cours.

Disposition sur le NAS :

```
/mnt/user/appdata/hubkeeper/app       ← code (ce dépôt) + .env
/mnt/user/appdata/hubkeeper/data      ← comptes et état, persistants
```

Première installation : copiez [deploy/unraid/.env.example](deploy/unraid/.env.example) en
`app/.env` (avec `SF_HOST` = IP du NAS), puis :

```bash
cd /mnt/user/appdata/hubkeeper/app
docker compose -f deploy/unraid/docker-compose.admin.yml up -d --build
```

Mises à jour depuis votre Mac (copie du code, construction, redémarrage de l'interface seule ;
`.env` et `data/` du NAS ne sont jamais écrasés) :

```bash
deploy/unraid/deploy.sh root@IP_DU_NAS
```

Les mods sont lus via le dossier `gamefiles/FactoryGame` monté **en lecture seule** : aucun dossier
n'est créé dans les fichiers du jeu.

## 3 ter. Variante : une seule stack avec le jeu

Le dossier [deploy/unraid](deploy/unraid) contient une stack complète qui reprend votre service
`satisfactory-server` **tel quel** et ajoute `hubkeeper` et `docker-proxy`. Comme les trois
services partagent le réseau de la stack, l'interface joint le jeu par son nom (`SF_HOST=satisfactory-server`),
sans passer par l'IP du NAS.

1. **Copier le code sur le NAS** (depuis votre Mac, dans le dossier du projet) :
   ```bash
   deploy/unraid/sync-to-unraid.sh root@IP_DU_NAS
   ```
   ou copiez le dossier du projet (sans `node_modules` ni `dist`) dans
   `/mnt/user/appdata/hubkeeper/app` via le partage SMB.
2. **Dans Unraid → Docker → Compose**, ouvrez votre stack Satisfactory et remplacez son contenu par
   [deploy/unraid/docker-compose.yml](deploy/unraid/docker-compose.yml). Dans l'onglet **Env**, collez
   [deploy/unraid/.env.example](deploy/unraid/.env.example) complété (`SF_API_TOKEN`, `ADMIN_PASSWORD`,
   `SESSION_SECRET`).
3. **Compose Up**. La première construction prend quelques minutes (téléchargement des dépendances).
   Le serveur de jeu n'est pas redémarré : sa définition n'a pas changé.
4. Ouvrez `http://IP_DU_NAS:3080`.

Si vous préférez ne pas toucher à la stack du jeu, créez une stack séparée avec
[docker-compose.yml](docker-compose.yml) à la racine et mettez `SF_HOST=IP_DU_NAS` dans son `.env`.

### Tester d'abord depuis votre Mac, sans rien déployer

```bash
npm ci && npm run build
cp .env.example .env        # puis SF_HOST=IP_DU_NAS, SF_API_TOKEN=..., ADMIN_PASSWORD=...
npm start                   # http://localhost:3080
```

Le backend tourne sur le Mac et parle à l'API du jeu sur le NAS. Les pages Mods, Backups et Docker
afficheront « non configuré » ou « dossier introuvable », c'est attendu : elles dépendent des montages
et du proxy Docker de la stack Unraid.

## 4. Mise à jour

Avec la stack séparée : `deploy/unraid/deploy.sh root@IP_DU_NAS` depuis le poste de développement.
Sinon, sur le NAS :

```bash
cd /mnt/user/appdata/hubkeeper/app
git pull
docker compose -f deploy/unraid/docker-compose.admin.yml up -d --build --no-deps hubkeeper
```

Les sessions web sont conservées si `SESSION_SECRET` est défini. Le token API n'a pas à être régénéré.

## 5. Utilisation

- **Tableau de bord** : état (En ligne / Lent / Chargement… / Hors ligne), session active, joueurs
  connectés sur limite, temps de jeu, tier, phase du projet, palier actif, tick rate. Bouton
  **Arrêter** (avec confirmation) : le processus du jeu s'arrête et Docker relance le conteneur.
- **Sauvegardes** : « Sauvegarder maintenant » (nom horodaté par défaut), liste par session avec la
  session active en tête, **Télécharger** (`.sav`), **Charger** (confirmation obligatoire ; l'état
  passe en *Chargement…* le temps que l'API revienne), **Importer** un `.sav` avec option de
  chargement immédiat.
- **Réglages** : options du serveur (pause automatique, sauvegarde à la déconnexion, intervalle
  d'autosave, redémarrage quotidien, envoi de données, qualité réseau) avec indication des valeurs
  en attente de redémarrage ; options inconnues de l'interface affichées en brut ; renommage du
  serveur ; mot de passe des joueurs (changement ou retrait, avec confirmation).
- **Pause automatique différée** (carte dans Réglages) : le jeu ne sait mettre en pause qu'immédiatement
  quand le dernier joueur part (`FG.DSAutoPause`). Pour que l'usine continue de produire en votre absence
  tout en évitant de faire tourner un serveur vide pendant des semaines, le backend surveille le serveur
  chaque minute et, après `IDLE_PAUSE_DAYS` jours sans aucun joueur (10 par défaut dans l'exemple),
  active la pause automatique du jeu ; dès qu'un joueur se reconnecte, il la désactive. L'état
  (dernière présence) est persisté dans `STATE_DIR` et survit aux redémarrages. 0 désactive la fonction.
- **Pause si l'usine s'arrête (début de partie)** (carte dans Réglages, mod FRM requis) : si moins de
  X % des machines produisent (5 % par défaut) pendant M minutes (15 par défaut) et qu'aucun joueur
  n'est connecté, la partie est mise en pause (`FG.DSAutoPause`, jamais un arrêt du serveur) ; avec
  un joueur en jeu, simple alerte (bandeau, journal, webhook). Si la production reprend avant
  l'échéance, le compteur repart à zéro. La pause se lève au retour d'un joueur ; elle partage son
  état avec la pause différée pour qu'elles ne se contredisent pas. Une fois en pause, le mod ne voit
  plus l'usine repartir : seule l'arrivée d'un joueur relance la partie. À désactiver quand l'usine
  devient autonome.
- **En direct** : tant qu'au moins un joueur est en ligne, le backend relève FRM toutes les 3 s
  (énergie) et 5 s (usine), puis repasse au rythme lent sans joueur (`FRM_LIVE_*_S`). Il pousse
  les relevés aux navigateurs par Server-Sent Events (`/api/live`) : tableau de bord et onglet
  Usine se mettent à jour sans rechargement (pastille « En direct »), avec une notification à
  chaque alerte.
- **À faire** (onglet Usine et tableau de bord) : interventions priorisées (fusible, surcharge,
  carburant, machines à l'arrêt regroupées par zone, stockage plein, trains et drones en
  difficulté), situées par rapport au HUB, avec un lien « intervenir ici » vers la carte.
- **Fond de carte** : le portail ne contient aucune image du jeu. Il affiche la carte que le mod
  FRM installe sur le serveur (`Mods/GameFeatures/FicsitRemoteMonitoring/www/map/map.avif`, lue
  dans le volume des mods), ou une image importée par l'administrateur ; bords réglables.
- **Langue** : anglais ou français, au choix de chacun dans Préférences. Le serveur dédié ne renvoie que
  les noms anglais ; en français, le portail les traduit (objets, bâtiments, fluides, recettes, alertes) grâce à une table générée depuis le wiki officiel
  (`node scripts/build-fr-names.mjs` pour la régénérer). Un nom inconnu reste en anglais.
- **Mods** : liste en lecture seule des mods présents dans `gamefiles/FactoryGame/Mods` (nom,
  version, auteur, « requis côté joueurs »). Nécessite le montage `/data/mods` du compose.
- **Backups** : sauvegardes automatiques faites par l'image à chaque démarrage (`/config/backups`),
  avec date, taille et téléchargement (un dossier est livré en `.tar.gz`). Montage `/data/backups`.
- **Docker** : état du conteneur du serveur de jeu, logs en direct (filtre, pause, stderr en ambre)
  et bouton **Redémarrer** (confirmation), uniquement à travers le `docker-proxy` du compose.
  Sans `DOCKER_PROXY_URL`, la page explique quoi configurer.
- **Avancé** : console `RunCommand` avec boutons pour les commandes réellement utiles côté serveur
  (`help`, lecture de variables, FICSMAS, génération/révocation de tokens) et historique local.
  Les commandes destructrices demandent confirmation.
- **Sur iPhone** : trois onglets en bas (Tableau de bord, Sauvegardes, Réglages) et un menu
  « Plus » pour Mods, Backups, Docker et Avancé.

## 5 bis. V3 — l'onglet « Usine » (mod Ficsit Remote Monitoring)

L'API officielle ne dit rien de l'usine. L'onglet **Usine** s'appuie sur le mod communautaire
[Ficsit Remote Monitoring](https://ficsit.app/mod/FicsitRemoteMonitoring) (FRM), qui depuis sa
version 1.1 répond **sur le port API du jeu** (`{"function":"frm","endpoint":"getPower"}`) : même
hôte, même TLS, aucun port à ouvrir. Le mod est marqué « non requis côté joueurs » : **seul le
serveur** l'installe.

### Ce que vous y voyez
- **Vue d'ensemble** : alertes en cours et historique, énergie (consommation / capacité / batteries),
  machines en production et à l'arrêt, joueurs **avec leurs noms**, jour et heure en jeu.
- **Énergie** : chaque réseau avec jauge, fusible et batteries ; générateurs groupés par type avec
  carburant restant ; interrupteurs (bascule à distance, avec confirmation).
- **Production** : bilan par article (production, consommation, net) et liste des machines
  filtrable par cause d'arrêt : ingrédient manquant, sortie pleine, sans courant, sous-régime, en
  pause, sans recette. Bouton Pause / Relancer par machine.
- **Alertes** (bandeau sur toutes les pages + notifications) : fusible grillé, demande supérieure à
  la capacité, batteries sous 20 % en décharge, générateur sans carburant, alarme nucléaire.

C'est l'outil pour savoir **quand revenir** : si une centrale est à sec ou qu'un fusible a sauté
pendant la nuit, vous le voyez sur votre iPhone (et recevez un message si un webhook est configuré).

### Installer le mod sur le serveur (une fois)
1. Sur un PC, installez le [Satisfactory Mod Manager](https://ficsit.app/) (SMM) ou `ficsit-cli`.
2. Ajoutez une **installation de type serveur dédié** pointant sur le dossier des fichiers du jeu
   (`/mnt/user/appdata/satisfactory/gamefiles`, accessible via le partage SMB du NAS). Avec `ficsit-cli` :
   `ficsit installation add /chemin/vers/gamefiles` puis `ficsit profile mod add FicsitRemoteMonitoring`
   et `ficsit apply`. SML est installé automatiquement.
3. Redémarrez le conteneur `satisfactory-server` (onglet Docker de l'interface, ou Unraid).
4. Vérifiez dans l'onglet **Mods** que *Satisfactory Mod Loader* et *Ficsit Remote Monitoring* apparaissent.
5. Mettez `FRM_ENABLED=true` dans le `.env` de l'interface et relancez-la.
6. Pour les **actions** (pause d'une machine, interrupteurs), renseignez `FRM_TOKEN` : le mod génère un
   token au premier démarrage, lisible dans
   `gamefiles/FactoryGame/Saved/Config/LinuxServer/GameUserSettings.ini`
   (clé `FicsitRemoteMonitoring.Server.uWS.AuthenticationToken`) ou dans les logs du serveur.

Documentation du mod : https://docs.ficsit.app/ficsitremotemonitoring/latest/ (page « Dedicated Server API »).

#### Serveur Linux : deux pièges rencontrés avec FRM 1.5.6 (build 523335)

1. **Emplacement** : FRM est une « fonctionnalité de jeu » Unreal. Il doit se trouver dans
   `gamefiles/FactoryGame/Mods/GameFeatures/FicsitRemoteMonitoring/` (SML reste dans `Mods/SML/`).
   Décompressé directement dans `Mods/`, il se charge mais ne s'active jamais. SMM et ficsit-cli le
   rangent correctement ; c'est l'installation manuelle qui piège.
2. **Port 7777** : sur Linux, le gestionnaire `frm` du port de l'API du jeu ne s'enregistre pas
   (« function 'frm' not found », voir les issues #335 et #338 du mod). Contournement : activer le
   serveur web interne du mod et le lire par le réseau Docker du jeu, sans publier de port :
   - `FicsitRemoteMonitoring.Server.uWS.Autostart` à `True` (l'API officielle le permet :
     `ApplyServerOptions`), puis redémarrer le jeu ;
   - dans le `.env` de l'interface : `FRM_URL=http://satisfactory-server:8080` ;
   - la stack `docker-compose.admin.yml` rejoint pour cela le réseau du jeu (`GAME_NETWORK`, `satisfactory_server_default` par défaut).


### Les douze vues de l'onglet Usine

Chaque vue a sa propre adresse (`/factory/<vue>`) et défile en onglets sur iPhone.

| Vue | Ce qu'elle montre | Sans le mod ? |
|---|---|---|
| Vue d'ensemble | alertes, énergie, machines, joueurs, session | non |
| Objectifs | palier en cours au HUB, phase de l'ascenseur, prochains paliers ; pour chaque pièce : livré, reste, stock dépôt + conteneurs | non |
| Historique | courbes 24 h / 7 jours : joueurs, tick rate, énergie, machines, batteries, production d'un article ; alertes en repères | **oui** (joueurs, tick rate) |
| Mur de machines | une tuile colorée par machine, par recette, type ou état | non |
| Production | bilan par article et liste filtrable des machines (pause / relance) | non |
| Chaînes | graphe extraction → produits finis, goulots d'étranglement | non |
| Énergie | réseaux, batteries, générateurs et carburant, interrupteurs | non |
| Stocks | où est rangé un article, dépôt dimensionnel, conteneurs pleins | non |
| Ressources | extraction par ressource, pureté des foreuses, nœuds libres | non |
| Logistique | trains, drones, véhicules, gares ; trains bloqués, pannes sèches | non |
| Carte | positions de tout ce qui précède, colorées par état (sans fond de carte) | non |
| Journal | chronologie : connexions, paliers, alertes, chat, sauvegardes, actions du portail | **oui** (hors noms et chat) |

Les vues Objectifs, Stocks, Ressources, Logistique, Carte et Chaînes ne lisent le jeu **que lorsqu'on
les ouvre** (avec un cache de 20 s à 1 h selon la donnée) : rien n'est demandé au serveur quand
personne ne regarde. L'historique et le journal sont tenus en continu par le backend
(`STATE_DIR/history.json`, `STATE_DIR/journal.json`) ; `HISTORY_SAMPLE_S` règle l'intervalle (60 s).

### Notifications
`NOTIFY_WEBHOOK_URL` accepte un webhook **Discord**, un sujet **ntfy** (application gratuite,
notifications push sur iPhone sans compte) ou n'importe quelle URL qui reçoit du JSON. `NOTIFY_LANG=fr` les envoie en français. Une alerte
critique envoie aussi un message quand elle est rétablie.

### Charge sur le serveur
Par le port API, les relevés FRM s'exécutent sur le thread de jeu. Les intervalles par défaut
(énergie 15 s, usine 60 s, joueurs 30 s) sont adaptés à une usine de taille moyenne ; augmentez
`FRM_POLL_FACTORY_S` si vous constatez des micro-saccades en jeu.

## 5 ter. Comptes : administrateur et lecteur

Le portail a deux profils :

| | Administrateur | Lecteur |
|---|---|---|
| Nom du portail | « HubKeeper **Admin** » | « HubKeeper **Suivi** » |
| Tableau de bord, Usine, listes des sauvegardes, Mods, Backups | oui | oui, en lecture |
| Sauvegarder, charger, importer, télécharger | oui | non |
| Réglages, Docker, Avancé (console) | oui | écrans masqués |
| Pause d'une machine, interrupteurs | oui | non (état affiché) |
| Gérer les comptes | oui | non |

- Le **premier compte administrateur** est créé au premier démarrage depuis `ADMIN_USERNAME` /
  `ADMIN_PASSWORD`. Ensuite tout se passe dans l'onglet **Compte** : créer un compte lecteur pour
  votre partenaire de jeu, changer un rôle, réinitialiser un mot de passe, supprimer un compte.
- Chacun peut changer son **nom affiché** (salutation « Bonjour … » et en-tête) et son mot de passe.
- Les droits sont vérifiés **côté serveur** : un lecteur reçoit une erreur 403 même s'il appelle l'API
  directement. Un changement de rôle s'applique immédiatement ; changer un mot de passe ferme les
  autres sessions du compte.
- Comptes stockés dans `STATE_DIR/users.json` (mots de passe hachés en scrypt, fichier en 600).
- **Mot de passe admin perdu** : `ADMIN_RESET=true` et un nouveau `ADMIN_PASSWORD`, redémarrez,
  connectez-vous, puis remettez `ADMIN_RESET=false`.

## 6. Sécurité

- `SF_API_TOKEN` n'est lu que par le backend, jamais renvoyé au navigateur, masqué dans les logs.
- Le certificat auto-signé du serveur de jeu est accepté **uniquement** pour `SF_HOST` via un agent
  TLS dédié (pas de `NODE_TLS_REJECT_UNAUTHORIZED=0`). `SF_CERT_FINGERPRINT_SHA256` permet d'épingler
  le certificat.
- Session web : cookie `httpOnly`, `SameSite=Lax`, signé ; 5 tentatives de connexion par minute et par adresse (`LOGIN_MAX_PER_MINUTE`).
- Comptes à rôles (administrateur / lecteur), droits vérifiés par le backend sur chaque route.
- L'interface est prévue pour le LAN. Ne l'exposez pas sur Internet sans reverse proxy HTTPS
  (mettez alors `COOKIE_SECURE=true`).

## 7. Dépannage

| Symptôme | Piste |
|---|---|
| **Hors ligne** alors que le jeu tourne | `SF_HOST`/`SF_PORT` incorrects, ou le port 7777/tcp n'est pas publié par le conteneur du jeu. Testez : `curl -k -X POST https://<ip>:7777/api/v1 -H 'Content-Type: application/json' -d '{"function":"HealthCheck","data":{"ClientCustomData":""}}'` |
| Erreur « Token API refusé » | `SF_API_TOKEN` mal copié ou révoqué par `server.InvalidateAPITokens`. Régénérez-le. |
| Erreur « droits insuffisants » | Le token n'est pas un token applicatif. Utilisez `server.GenerateAPIToken`, pas un token de session. |
| **Chargement…** qui dure | Normal pendant 30 à 90 s après un chargement de save. Au-delà de `LOADING_GRACE_MS` (3 min), l'état repasse à Hors ligne : regardez les logs du conteneur du jeu. |
| Déconnecté après redémarrage du conteneur | Définissez `SESSION_SECRET`. |
| Import de save refusé (`unsupported_save_game`) | Save plus récente ou plus ancienne que la version du serveur. |
| Page Mods ou Backups « dossier introuvable » | Vérifiez les volumes `/data/mods` et `/data/backups` dans `docker-compose.yml` et les droits de lecture pour l'UID 99. |
| Page Docker « opération refusée par la garde Docker » | `GUARD_CONTAINER` (garde) et `DOCKER_CONTAINER_NAME` (admin) doivent désigner le même conteneur ; seuls état, journaux et redémarrage sont permis. |
| Garde Docker : « permission denied » sur le socket | `DOCKER_GID` doit valoir le groupe du socket : `stat -c %g /var/run/docker.sock`. |
| Page Docker « conteneur introuvable » | `DOCKER_CONTAINER_NAME` doit être le nom exact du conteneur du jeu (`docker ps`). |

Logs du backend : `docker logs -f hubkeeper` (`LOG_LEVEL=debug` pour le détail).

## 8. Développement

```bash
npm ci
npm run mock         # faux serveur de jeu HTTPS sur 127.0.0.1:17777 (token: mock-token) + faux proxy Docker sur 12375
SF_HOST=127.0.0.1 SF_PORT=17777 SF_API_TOKEN=mock-token ADMIN_PASSWORD=test1234 \
DOCKER_PROXY_URL=http://127.0.0.1:12375 MODS_DIR=./fixtures/mods BACKUPS_DIR=./fixtures/backups npm run dev
```

Le frontend Vite écoute sur `http://localhost:5173` et proxifie `/api` vers le backend sur `3080`.

```bash
npm run check        # lint + typecheck + tests
npm run build        # web/dist + server/dist
```

Arborescence : `server/` (Fastify, client API dans `server/src/sfapi/`, tests dans `server/test/`),
`web/` (React + Vite + Tailwind).

## Références

- Doc officielle de l'API : `CommunityResources/DedicatedServerAPIDocs.md` dans les fichiers du serveur
  (copie communautaire : https://satisfactory.wiki.gg/wiki/Dedicated_servers/HTTPS_API).
- Image Docker du serveur : https://github.com/robtme/satisfactory-server
- Mod Ficsit Remote Monitoring (V3) : https://docs.ficsit.app/ficsitremotemonitoring/latest/

## Licence

[AGPL-3.0](LICENSE).
