<div align="center">

<img src="docs/images/logo.svg" width="120" alt="Logo de HubKeeper">

# HubKeeper

**Gardez un œil sur votre usine Satisfactory, même quand vous n'êtes pas en jeu.**

Une carte en direct, des alertes claires et les commandes de votre serveur,<br>sur votre téléphone ou sur l'écran à côté de celui où vous jouez.

[L'installer](#linstaller) · [Ce qu'il faut](#ce-quil-faut) · [Documentation](#documentation) · [English](README.md)

<img src="docs/images/map.fr.webp" alt="Carte en direct : machines, convoyeurs, stockage et joueurs" width="100%">

</div>

## Votre usine, vue d'en haut

Chaque machine à sa vraie taille, chaque convoyeur avec son sens, chaque réseau électrique dans sa couleur. La carte
vous suit pendant que vous jouez, montre où sont vos amis, et une machine change de couleur dès qu'elle a un problème.

## Savoir ce qui cloche, et où

Vous revenez en jeu et quelque chose ne tourne pas rond. HubKeeper le sait déjà : le générateur sans charbon, les
fonderies qui attendent du minerai, le conteneur plein. Chaque problème donne sa raison, sa distance et un lien vers
l'endroit sur la carte.

<table>
<tr>
<td width="50%"><img src="docs/images/todo.fr.webp" alt="Liste à faire, le plus urgent en premier"></td>
<td width="50%"><img src="docs/images/dashboard.fr.webp" alt="Tableau de bord"></td>
</tr>
</table>

## Voir ce qui vous ralentit

Ce que chaque ligne produit vraiment, ce qui manque, et ce qu'il reste à livrer pour le prochain palier.

<table>
<tr>
<td width="50%"><img src="docs/images/production.fr.webp" alt="Bilan de production"></td>
<td width="50%"><img src="docs/images/goals.fr.webp" alt="Objectifs"></td>
</tr>
</table>

## Toujours sous la main

<div align="center">
<img src="docs/images/phone-dashboard.fr.webp" width="31%" alt="Tableau de bord sur téléphone">
<img src="docs/images/phone-map.fr.webp" width="31%" alt="Carte sur téléphone">
<img src="docs/images/phone-todo.fr.webp" width="31%" alt="Liste à faire sur téléphone">
</div>

## Votre serveur, sans lancer le jeu

Sauvegardez, chargez, téléchargez ou importez une partie. Changez les options, lisez les journaux, redémarrez. Et
laissez l'usine se mettre en pause toute seule quand personne n'a joué depuis un moment.

<table>
<tr>
<td width="50%"><img src="docs/images/saves.fr.webp" alt="Sauvegardes"></td>
<td width="50%"><img src="docs/images/settings.fr.webp" alt="Réglages du serveur"></td>
</tr>
</table>

<table>
<tr>
<td width="50%"><img src="docs/images/docker.fr.webp" alt="Journaux en direct et redémarrage"></td>
<td width="50%"><img src="docs/images/console.fr.webp" alt="Console du serveur"></td>
</tr>
</table>

## Invitez vos amis avec un QR code

Saisissez un prénom, montrez le code : ils le scannent, choisissent leur mot de passe, et c'est tout. Ils voient
tout et ne peuvent rien casser.

<div align="center"><img src="docs/images/invite.fr.webp" width="70%" alt="Invitation avec un QR code"></div>

## L'installer

Sur la machine qui hébergera HubKeeper, avec Docker :

```bash
git clone https://github.com/oneMoreSteve/HubKeeper.git hubkeeper
cd hubkeeper
./install.sh
```

Le script cherche votre serveur de jeu, demande ce qu'il ne peut pas deviner, puis donne un lien. Ouvrez-le, créez
votre compte, et un court guide fait le reste. **Il ne modifie ni ne redémarre jamais le serveur de jeu.**

## Ce qu'il faut

| | HubKeeper seul | Avec le mod gratuit [Ficsit Remote Monitoring](https://ficsit.app/mod/FicsitRemoteMonitoring) |
|---|:---:|:---:|
| État du serveur, sauvegardes, réglages, console | ✓ | ✓ |
| Comptes, invitations, historique | ✓ | ✓ |
| Carte en direct, machines, énergie, production | | ✓ |
| Alertes, liste à faire, objectifs, noms des joueurs | | ✓ |

Le mod s'installe **sur le serveur seulement** : les joueurs n'ont rien à faire. Il faut aussi un serveur dédié
Satisfactory 1.x et une machine avec Docker. HubKeeper a été conçu avec l'image `robtme/satisfactory-server` sur
Unraid ; les autres installations devraient fonctionner mais n'ont pas été testées.

## Bon à savoir

- **Vos sauvegardes ne sont jamais modifiées.** HubKeeper lit le jeu et utilise ses commandes officielles.
- **Tout reste chez vous.** Aucun compte à créer ailleurs, aucun suivi. Le token du jeu n'atteint jamais le navigateur.
- **Français et anglais**, au choix de chacun.
- **Libre et gratuit**, sous licence [AGPL-3.0](LICENSE).

<sub>HubKeeper est un outil communautaire non officiel, sans lien avec Coffee Stain Studios ni approuvé par eux.
Satisfactory est une marque de son propriétaire. HubKeeper ne contient aucun élément du jeu : le fond de carte vient
du mod installé sur votre serveur. Les captures montrent une usine inventée ; la carte qu'on y voit appartient à
Coffee Stain Studios.</sub>

---

## Documentation

<details>
<summary><b>Comment ça marche</b></summary>

HubKeeper pilote le serveur par son **API HTTPS officielle** (`POST https://<ip>:7777/api/v1`) et garde le token
administrateur pour lui : le navigateur ne parle qu'à HubKeeper, derrière un mot de passe. Tout ce qui concerne
l'usine vient du mod Ficsit Remote Monitoring (FRM), installé sur le serveur seulement.

</details>

<details>
<summary><b>L'installation en détail</b></summary>

- Le serveur de jeu tourne, est **revendiqué** (claimed) et a un mot de passe administrateur.
- Le port de l'API (= port de jeu, `7777/tcp` par défaut) est joignable depuis le conteneur de l'interface.
- Docker + Docker Compose.

```bash
git clone https://github.com/oneMoreSteve/HubKeeper.git hubkeeper
cd hubkeeper
./install.sh
```

Le script trouve le serveur de jeu s'il tourne dans Docker sur la même machine (sinon il demande son adresse),
demande le token d'accès, écrit `.env` (lisible par vous seul) et démarre HubKeeper. Il se termine par un lien qui
ouvre la page de création de votre compte administrateur. **Il ne modifie ni ne redémarre jamais le serveur de jeu.**

Le token d'accès vient du jeu : **Gestionnaire de serveur** → votre serveur → connexion administrateur →
**Console** → `server.GenerateAPIToken`. Laissez la question vide pour que le script le crée avec le mot de passe
administrateur du serveur, qui n'est pas conservé. Le token n'expire pas et se révoque avec
`server.InvalidateAPITokens`.

Quand le dépôt publie des images prêtes, le script les télécharge ; sinon il les construit, en une à trois minutes.

### Première visite

1. Ouvrez le lien donné par le script et choisissez votre nom et votre mot de passe. Sans le lien, HubKeeper
   demande le code d'installation : seule la personne qui l'a installé peut prendre le compte administrateur.
2. Un court guide facultatif vérifie la connexion au jeu, invite les joueurs et règle vos préférences. Aucune alerte
   ne l'interrompt et, pendant les dix minutes qui suivent, seules les alertes critiques s'affichent ; le reste
   attend dans la cloche de la carte. Le guide se rouvre depuis **Préférences**.

### Inviter des joueurs

**Compte → Inviter un joueur** : saisissez un prénom, puis faites scanner le QR code ou envoyez le lien. Il sert une
seule fois, pendant 7 jours, peut être annulé, et ne crée qu'un compte lecteur. L'invité choisit son mot de passe.
Il doit pouvoir joindre HubKeeper : même réseau à la maison, ou VPN.

</details>

<details>
<summary><b>Installer à la main</b></summary>

`cp .env.example .env`, renseignez `SF_HOST` et `SF_API_TOKEN`, puis
`docker compose up -d --build`. Le code d'installation est dans `docker compose logs hubkeeper`. Toutes les
variables sont décrites dans [.env.example](.env.example).

| Fichier compose | Usage |
|---|---|
| [docker-compose.yml](docker-compose.yml) | HubKeeper seul, réglé par `.env` (utilisé par `install.sh`) |
| [docker-compose.game-network.yml](docker-compose.game-network.yml) | ajouté quand le jeu tourne dans Docker sur la même machine |
| [templates/hubkeeper.xml](templates/hubkeeper.xml) | fiche pour la page Docker d'Unraid ; sans la page Docker de HubKeeper (journaux, redémarrage), qui demande les fichiers compose |
| [deploy/unraid/](deploy/unraid) | variantes aux chemins Unraid fixes, dont une avec le serveur de jeu |

La garde Docker (`docker-guard/guard.mjs`) est le seul conteneur qui voit le socket : elle n'autorise que l'état, les
journaux et le redémarrage du conteneur de jeu ; tout le reste reçoit un 403.

</details>

<details>
<summary><b>Installer Ficsit Remote Monitoring</b></summary>

1. Sur un PC, installez le [Satisfactory Mod Manager](https://ficsit.app/) (SMM) ou `ficsit-cli`.
2. Ajoutez une **installation de type serveur dédié** pointant sur le dossier des fichiers du jeu.
   Avec `ficsit-cli` :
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
   - HubKeeper doit pour cela être sur le réseau Docker du jeu (`install.sh` s'en charge quand il trouve le jeu dans Docker).

</details>

<details>
<summary><b>Mettre à jour</b></summary>

```bash
./install.sh update
```

Vos réglages, comptes et sessions sont conservés. Avec la variante Unraid, `deploy/unraid/deploy.sh root@IP_DU_NAS`
copie le code depuis votre poste et ne redémarre que HubKeeper.

</details>

<details>
<summary><b>Pages et options</b></summary>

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
  Compagnon se mettent à jour sans rechargement (pastille « En direct »), avec une notification à
  chaque alerte.
- **À faire** (onglet Compagnon et tableau de bord) : interventions priorisées (fusible, surcharge,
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

</details>

<details>
<summary><b>Vues de l'onglet Compagnon, notifications et charge</b></summary>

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
| Carte | machines, convoyeurs, réseaux électriques, gisements, objets à ramasser, notes et joueurs en direct | non |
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

</details>

<details>
<summary><b>Comptes : administrateur et lecteur</b></summary>

| | Administrateur | Lecteur |
|---|---|---|
| Nom du portail | « HubKeeper **Admin** » | « HubKeeper **Suivi** » |
| Tableau de bord, Compagnon, listes des sauvegardes, Mods, Backups | oui | oui, en lecture |
| Sauvegarder, charger, importer, télécharger | oui | non |
| Réglages, Docker, Avancé (console) | oui | écrans masqués |
| Pause d'une machine, interrupteurs | oui | non (état affiché) |
| Gérer les comptes | oui | non |

- Le **premier compte administrateur** se crée à l'écran au premier démarrage, avec le code
  d'installation. Ensuite tout se passe dans l'onglet **Compte** : inviter un joueur (compte lecteur), changer un rôle, réinitialiser un mot de passe, supprimer un compte.
- Chacun peut changer son **nom affiché** (salutation « Bonjour … » et en-tête) et son mot de passe.
- Les droits sont vérifiés **côté serveur** : un lecteur reçoit une erreur 403 même s'il appelle l'API
  directement. Un changement de rôle s'applique immédiatement ; changer un mot de passe ferme les
  autres sessions du compte.
- Comptes stockés dans `STATE_DIR/users.json` (mots de passe hachés en scrypt, fichier en 600).
- **Mot de passe admin perdu** : `ADMIN_RESET=true` et un nouveau `ADMIN_PASSWORD`, redémarrez,
  connectez-vous, puis remettez `ADMIN_RESET=false`.

</details>

<details>
<summary><b>Sécurité</b></summary>

- `SF_API_TOKEN` n'est lu que par le backend, jamais renvoyé au navigateur, masqué dans les logs.
- Le certificat auto-signé du serveur de jeu est accepté **uniquement** pour `SF_HOST` via un agent
  TLS dédié (pas de `NODE_TLS_REJECT_UNAUTHORIZED=0`). `SF_CERT_FINGERPRINT_SHA256` permet d'épingler
  le certificat.
- Session web : cookie `httpOnly`, `SameSite=Lax`, signé ; 5 tentatives de connexion par minute et par adresse (`LOGIN_MAX_PER_MINUTE`).
- Comptes à rôles (administrateur / lecteur), droits vérifiés par le backend sur chaque route.
- Les actions envoyées par un autre site, ou par un autre service de la même machine, sont refusées. Une politique de sécurité du contenu stricte s'applique à chaque page.
- L'interface est prévue pour le LAN. Ne l'exposez pas sur Internet sans reverse proxy HTTPS
  (mettez alors `COOKIE_SECURE=true` et `PUBLIC_URL`).
- Une faille ? Voir [SECURITY.md](SECURITY.md) (en anglais).

</details>

<details>
<summary><b>Dépannage</b></summary>

| Symptôme | Piste |
|---|---|
| **Hors ligne** alors que le jeu tourne | `SF_HOST`/`SF_PORT` incorrects, ou le port 7777/tcp n'est pas publié par le conteneur du jeu. Testez : `curl -k -X POST https://<ip>:7777/api/v1 -H 'Content-Type: application/json' -d '{"function":"HealthCheck","data":{"ClientCustomData":""}}'` |
| Erreur « Token API refusé » | `SF_API_TOKEN` mal copié ou révoqué par `server.InvalidateAPITokens`. Régénérez-le. |
| Erreur « droits insuffisants » | Le token n'est pas un token applicatif. Utilisez `server.GenerateAPIToken`, pas un token de session. |
| **Chargement…** qui dure | Normal pendant 30 à 90 s après un chargement de save. Au-delà de `LOADING_GRACE_MS` (3 min), l'état repasse à Hors ligne : regardez les logs du conteneur du jeu. |
| Déconnecté après redémarrage du conteneur | Le dossier de données n'est pas conservé, ou l'utilisateur du conteneur ne peut pas y écrire. |
| Import de save refusé (`unsupported_save_game`) | Save plus récente ou plus ancienne que la version du serveur. |
| Page Mods ou Backups « dossier introuvable » | Vérifiez les volumes `/data/mods` et `/data/backups` dans le fichier compose et les droits de lecture pour l'UID 99. |
| Page Docker « opération refusée par la garde Docker » | `GUARD_CONTAINER` (garde) et `DOCKER_CONTAINER_NAME` (admin) doivent désigner le même conteneur ; seuls état, journaux et redémarrage sont permis. |
| Garde Docker : « permission denied » sur le socket | `DOCKER_GID` doit valoir le groupe du socket : `stat -c %g /var/run/docker.sock`. |
| Page Docker « conteneur introuvable » | `DOCKER_CONTAINER_NAME` doit être le nom exact du conteneur du jeu (`docker ps`). |

Logs du backend : `docker logs -f hubkeeper` (`LOG_LEVEL=debug` pour le détail).

</details>

<details>
<summary><b>Développement</b></summary>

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

Les captures de cette page sont faites par `node scripts/screenshots.mjs`, sur une usine inventée (`MOCK_DEMO=1 npm run mock`).

</details>

<details>
<summary><b>Références</b></summary>

- Doc officielle de l'API : `CommunityResources/DedicatedServerAPIDocs.md` dans les fichiers du serveur
  (copie communautaire : https://satisfactory.wiki.gg/wiki/Dedicated_servers/HTTPS_API).
- Image Docker du serveur : https://github.com/robtme/satisfactory-server
- Mod Ficsit Remote Monitoring : https://docs.ficsit.app/ficsitremotemonitoring/latest/

</details>

## Merci

Aux auteurs de [Ficsit Remote Monitoring](https://docs.ficsit.app/ficsitremotemonitoring/latest/), du
[wiki Satisfactory](https://satisfactory.wiki.gg) et de `robtme/satisfactory-server`.
