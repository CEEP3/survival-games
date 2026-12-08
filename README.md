# SURVIVAL GAMES : L'Arène

Jeu de survie multijoueur en vue de dessus, en pixel art, jouable dans le navigateur en un clic.
Douze Tributs se réveillent sur leur piédestal autour de la Corne d'Abondance, au centre d'une arène générée
procéduralement. Au gong, chacun choisit : foncer vers les armes de la Corne ou fuir vers les biomes. La zone se
resserre, les Organisateurs multiplient les surprises… et seul le dernier debout gagne.

- **Solo** contre 1 à 11 bots, entièrement dans le navigateur (fonctionne hors ligne), avec 4 niveaux de bots au
  choix : Débutant, Facile, Normale, Difficile.
- **Trois tailles d'arène** : Petite, Moyenne, Grande (la carte d'origine), ou Auto selon le nombre de Tributs
  (jusqu'à 5 : petite ; 6 à 9 : moyenne ; 10 à 12 : grande).
- **Partie rapide** : matchmaking automatique, les places libres sont complétées par des bots (serveur de jeu).
- **Salon privé** : code ou lien `?room=CODE` à partager, réglages de l'hôte, chat de salon. Fonctionne aussi sur
  la version web gratuite (GitHub Pages), sans serveur de jeu : voir « Salon privé sans serveur ».

Version en ligne : <https://ceep3.github.io/survival-games/>

Tout le pixel art est dessiné par le code et tous les sons sont synthétisés en direct (Web Audio) : le projet ne
contient aucune image ni aucun fichier audio.

## Démarrage rapide

Node 20 ou plus récent.

```bash
npm install
```

```bash
npm run dev
```

Ouvrez <http://localhost:5173> (client Vite avec rechargement à chaud ; le serveur de jeu tourne sur le port 3000).

Production locale (un seul processus sert le client, le WebSocket et `/health`) :

```bash
npm run build
```

```bash
npm start
```

Puis <http://localhost:3000>. Le port se règle avec la variable `PORT`.

## Contrôles

| Touche | Action |
| --- | --- |
| ZQSD (AZERTY) ou WASD (QWERTY), flèches | Se déplacer |
| Souris | Viser |
| Clic gauche | Attaquer / utiliser l'objet tenu (maintenir pour bander l'arc) |
| Clic droit ou R | Lancer l'arme tenue / tirer à l'arc |
| Maj | Courir (consomme l'endurance) |
| Espace | Esquiver (roulade rapide ; les projectiles passent au travers) |
| E | Ramasser, ouvrir un coffre, boire à une source |
| G | Lâcher l'objet tenu |
| 1 à 4 ou molette | Changer d'emplacement |
| Tab (maintenir) | Tableau des Tributs |
| M | Carte de l'arène |
| Échap | Pause (vraie pause en Solo) |
| ← → (spectateur) | Changer de Tribut suivi |
| Entrée (spectateur en ligne) | Chat des spectateurs |
| P (spectateur) | Dépenser votre jeton de sponsor : un colis pour le Tribut suivi |

La disposition AZERTY/QWERTY se choisit dans **Options** (AZERTY par défaut si le navigateur est en français).

**Sur téléphone ou tablette** (en paysage) : joystick à gauche pour se déplacer (poussé à fond pour courir) ;
à droite, gros bouton **Attaque** (maintenir ; visée automatique sur l'ennemi le plus proche, ou glisser depuis
le bouton pour viser), entouré de **Action** (Ramasser / Ouvrir / Boire), **Esquive**, **Lancer**, **Objet ▸**
et **Lâcher**.

## Règles

- **Piédestaux** : 10 s d'attente, puis le gong. Personne ne peut être blessé avant.
- **Zone** : 7 phases. La prochaine limite est annoncée 20 s avant chaque resserrement (cercle en pointillés sur la
  carte). Les dégâts de zone augmentent à chaque phase et ignorent l'armure.
- **Survie** : l'énergie et l'hydratation baissent avec le temps ; vides, elles font perdre des PV. On mange des
  rations ou des baies (les noires sont toxiques), on boit aux sources d'eau douce ou avec une gourde.
  Le **mode Arcade** (salon privé) désactive la faim et la soif.
- **Jour et nuit** : 3 min de jour, 1 min 30 de nuit. La nuit réduit la vision ; à la tombée de la nuit, le ciel
  montre les portraits des Tributs tombés dans la journée.
- **Biomes** (3 à 6 par partie sur 9) : plaine, forêt, savane, désert (cactus, oasis), canyon, toundra gelée
  (glace glissante, blizzard), marais (brume, poison), terres volcaniques (lave, éruptions), lac (nage).
- **Coffres** de 4 niveaux de rareté, plus nombreux et meilleurs loin de la Corne et dans les lieux remarquables
  (cabane, ruines, tour de guet, campement, grotte).
- **Organisateurs** : festin à la Corne, mur de feu, brume toxique, meute de créatures, éruption, blizzard, colis
  de sponsors parachutés.
- **Canon** : chaque élimination est annoncée ; le nom du tueur reste secret pour les Tributs encore en vie.
- **Progression** (bouton NIV du menu) : chaque partie rapporte de l'XP (participation, éliminations, place,
  victoire ; × difficulté des bots). Les niveaux, les victoires (à partir de 4 Tributs) et les éliminations
  débloquent coiffures, couleurs, tenues, accessoires et **skins d'armes** (Bronze, Givre, Obsidienne, Braise,
  Doré), choisis arme par arme dans **Skins d'armes** (Dressing, fenêtre Solo, salon privé) et visibles par tous.
  Sauvegarde dans le navigateur, transférable avec un **code de sauvegarde** (Progression → Copier / Importer).
- **Élimination** : une fenêtre propose de rester spectateur ou de quitter la partie.
- **Spectateurs** : une fois éliminé, on suit les survivants, on discute avec les autres spectateurs (en ligne)
  et on dispose d'un **jeton de sponsor** pour faire parachuter un colis au Tribut de son choix.
- **Classement** (trophée du menu) : vos résultats de la session et le top 10 du serveur.

## Armes et objets

| Objet | Dégâts | Notes |
| --- | --- | --- |
| Poings | 6 | toujours disponibles |
| Dague de Chasse | 14 (lancer 22) | rapide, fait saigner, se lance (pile de 3) |
| Machette | 22 | coupe les buissons |
| Lance | 26 | longue allonge, se lance |
| Hache de Bûcheron | 34 | lente, fort recul, abat les arbres |
| Trident Doré | 30 (lancer 45) | rare (Corne, festin) |
| Arc Long | 20 à 40 selon la charge | flèches limitées à 10 dans le carquois |
| Fronde | 10 | munitions infinies, mais faible |
| Piège à collet | 15 | immobilise ; les autres ne le voient que de très près |
| Corne de Brume | — | nuage de fumée qui bloque la vue |
| Trousse de Soin / Bandage | +45 / +15 PV | le bandage arrête le saignement |
| Gilet Pare-Coups | +45 armure | l'armure absorbe les coups directs |
| Rations, baies, gourde | énergie / eau | voir l'Arsenal en jeu |

Toutes les fiches sont consultables dans l'**Arsenal** du menu. Les valeurs vivent dans `shared/items.ts`.

## Architecture

```
client/   TypeScript + Vite + PixiJS v8 (rendu ~480×270 agrandi d'un facteur entier, sans lissage)
  gfx/      générateurs de pixel art : Tributs en calques, objets, tuiles, décors, police bitmap 5×7
  scenes/   écran d'accueil cinématique, galerie de débogage (/?gallery)
  ui/       menus et modales en DOM (cadres pixel 9-slice générés), Dressing
  game/     session de jeu : état client, rendu du monde, HUD, entrées
  net/      transports WebSocket et Web Worker (Solo)
  audio/    synthétiseur Web Audio (effets et musique séquencée)
  i18n/fr.ts  tous les textes de l'interface
server/   Node + ws : fichiers statiques, WebSocket /ws, /health, salons, matchmaking, reconnexion
shared/   simulation déterministe sans dépendance DOM ni Node (tourne sur le serveur ET dans le Worker Solo)
  config.ts   tous les paramètres d'équilibrage
  items.ts    données des armes et objets
  map.ts      génération de l'arène (bruit Simplex, biomes en secteurs, lieux, coffres, accessibilité)
  sim/        jeu, déplacements, inventaire, bots, pathfinding A*, Organisateurs
  protocol.ts messages JSON + snapshots binaires
  host.ts     hôte de partie indépendant du transport (serveur et Worker)
tests/    tests Vitest
```

- **Serveur autoritaire** à 20 ticks/s. Les clients envoient leurs entrées ; le serveur renvoie des **snapshots
  binaires** (positions quantifiées au 1/8 de pixel, angles sur 1 octet, objets au sol en différentiel, entités
  hors de vue ou cachées non envoyées).
- **Prédiction côté client** du joueur local avec la même fonction de déplacement que le serveur, réconciliation
  à chaque snapshot ; **interpolation** des autres entités 100 ms dans le passé.
- **Reconnexion** pendant 15 s grâce à un jeton gardé en `sessionStorage` : le Tribut attend sans bouger.
- Le **Solo** fait tourner exactement le même `MatchHost` dans un Web Worker : aucune différence de règles.
- Les choix techniques et leurs raisons sont détaillés dans [DECISIONS.md](DECISIONS.md), l'historique dans
  [CHANGELOG.md](CHANGELOG.md).

## Scripts

| Commande | Rôle |
| --- | --- |
| `npm run dev` | serveur (tsx watch) + client Vite |
| `npm run build` | client dans `dist/public`, serveur dans `dist/server.js` |
| `npm start` | lance la version de production |
| `npm test` | tests unitaires (Vitest) |
| `npm run typecheck` / `npm run lint` / `npm run format` | TypeScript strict, ESLint, Prettier |
| `npm run sim -- --fast` | 50 parties 100 % bots en accéléré ; échoue s'il n'y a pas exactement un vainqueur |
| `npm run bots:load` | lance le serveur, connecte 12 clients par salon (4 salons par défaut) et vérifie que le tick reste < 5 ms (99e centile) |

Outils de débogage : `/?gallery` montre tous les sprites générés ; `/?debug` expose la session dans
`window.__game` et permet, en Solo, de déclencher les événements des Organisateurs depuis la console.

## Déploiement

Le jeu est **un seul processus Node** qui sert le client, le WebSocket (`/ws`) et `/health` sur le même port
(variable `PORT`). Les salons vivent en mémoire : déployez **une seule instance** (pas de mise à l'échelle
horizontale sans répartition par salon). Tous les hébergeurs ci-dessous gèrent les WebSockets et HTTPS.

### Docker (partout)

```bash
docker build -t survival-games .
```

```bash
docker run -p 3000:3000 survival-games
```

L'image (Node 22 Alpine, multi-étapes) ne contient que `dist/` et `ws`, tourne en utilisateur non root et déclare
un `HEALTHCHECK` sur `/health`.

### Salon privé sans serveur de jeu (mode `?p2p`)

Avec `?p2p` dans l'adresse, quand le serveur de jeu ne répond pas (ou dans une construction statique
`VITE_STATIC=1`), les salons privés fonctionnent **en pair à pair**, sans le serveur de jeu :

1. L'hôte clique sur **Héberger** : son navigateur fait tourner la logique du serveur (`shared/rooms.ts`, la même
   que sur le serveur Node) dans un Web Worker, et reçoit un code de 4 lettres.
2. Il partage le lien `https://…/survival/?p2p&room=CODE`. L'invité qui l'ouvre envoie une demande d'entrée.
3. La mise en relation (offre et réponse WebRTC, 3 messages) passe par la collection `survival_salons` de
   PocketBase, sur le serveur de la maison (`/pb/api/`) : messages reçus en direct, avec une vérification par
   seconde en secours.
4. Ensuite tout circule directement entre navigateurs (canal de données WebRTC fiable et ordonné).

Limites : jusqu'à 12 joueurs ; la partie s'arrête si l'hôte ferme son onglet ; une connexion directe peut échouer
sur certains réseaux très restrictifs (certains réseaux mobiles ou d'entreprise), faute de serveur relais (TURN).
Pour tester en local sans serveur : `?p2p&signal=local` (mise en relation entre onglets du même navigateur).

La collection est créée par `serveur/pb_migrations/` ; `serveur/pb_hooks/survival-games.pb.js` efface les messages
de plus de 6 heures. Après une fusion sur `main`, le déployeur du serveur installe ce dossier dans PocketBase.

### Render

1. Poussez le dépôt sur GitHub.
2. Sur Render : **New → Blueprint**, choisissez le dépôt : `render.yaml` crée un service web Docker avec
   `/health` comme contrôle de santé.
3. Sans Blueprint : **New → Web Service**, runtime **Docker**, Health Check Path `/health`. Render fournit `PORT`.

Le plan gratuit met le service en veille après une période d'inactivité : la première visite prend alors
quelques dizaines de secondes.

### Fly.io

```bash
fly launch --copy-config --no-deploy
```

```bash
fly deploy
```

`fly.toml` expose le port 3000 en HTTPS, vérifie `/health` et arrête la machine quand personne ne joue.
Changez `app` si le nom est déjà pris et `primary_region` selon vos joueurs (`cdg` = Paris).

### Railway

1. **New Project → Deploy from GitHub repo**.
2. Railway détecte le `Dockerfile` et fournit `PORT` automatiquement.
3. Dans **Settings → Networking**, générez un domaine public ; réglez le Healthcheck Path sur `/health`.

### Sans Docker (VPS, PaaS Node)

```bash
npm ci && npm run build && npm start
```

Derrière un proxy inverse (nginx, Caddy), transmettez les en-têtes `Upgrade` et `Connection` sur `/ws`.

## Équilibrage

Toutes les valeurs sont dans `shared/config.ts` (combat, survie, zone, nuit, Organisateurs, bots, réseau) et
`shared/items.ts` (armes et objets). Repères mesurés avec `npm run sim` :

- Parties 100 % bots : 6,2 min en moyenne (4,5 à 7,3 min) ; la zone se ferme complètement en 8,7 min.
- Environ la moitié des Tributs tombe dans la première minute (bain de sang de la Corne), le reste s'étale jusqu'à
  la fin de la zone.
- Coût serveur : ~0,01 ms par tick de simulation ; 4 salons de 12 joueurs réels : tick moyen ~0,4 ms, p99 ~1,9 ms.

Pour rendre les parties plus longues, augmentez les `wait` des phases de `CONFIG.zone` ; pour une Corne moins
meurtrière, augmentez `CONFIG.bots.openingGrace` ou baissez les dégâts dans `shared/items.ts`.

## Propriété intellectuelle

Univers, noms, emblème et graphismes sont originaux. Le jeu reprend des mots courants (Tribut, District,
Corne d'Abondance, arène, piédestal, gong) mais aucun nom, logo, personnage ni citation d'une œuvre existante.
