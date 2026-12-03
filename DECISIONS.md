# Décisions de conception

Points non précisés dans le cahier des charges, et choix retenus (les plus simples respectant l'esprit du jeu).

## Architecture
- **Simulation d'abord** : toute la logique (`/shared/sim`) a été écrite et testée en premier, avant le rendu,
  afin que les modes Solo (Web Worker) et en ligne (serveur) partagent exactement le même code.
- **Alias `@shared`** résolu par TypeScript (`paths`), Vite, Vitest, esbuild et tsx.
- **Un seul `package.json`** à la racine (pas de workspaces npm) : plus simple à installer et à déployer.
- **Serveur bundlé avec esbuild** (`dist/server.js`), dépendances npm laissées externes.

## Simulation
- Unités : pixels monde (1 tuile = 16 px), secondes. Tick fixe 20 Hz (`DT = 0,05 s`).
- **Génération de carte sans trigonométrie** (bruit Simplex et « angle diamant » purement arithmétiques) pour que
  le client et le serveur produisent bit à bit la même carte à partir de la graine.
- Collisions des Tributs en **boîte 10×10 px** contre la grille de tuiles (glisse le long des murs). Les Tributs ne
  se bloquent pas entre eux.
- Les régions inaccessibles du Canyon sont transformées en falaise ; les coffres ne sont posés que sur des tuiles
  accessibles depuis la Corne (remplissage par diffusion).
- **Morts simultanées** : si tous les survivants tombent au même tick, celui qui a le moins de dégâts en excès
  survit avec 1 PV — il y a toujours exactement un vainqueur. La zone finit à un rayon de 0, ce qui garantit
  la fin de partie.
- **Armure** : absorbe intégralement les coups directs ; les dégâts dans la durée (zone, saignement, poison, faim,
  lave, feu) l'ignorent.
- **Saignement** : causé par les flèches et les dagues lancées (−1 PV/s pendant 6 s), stoppé par le Bandage.
- **Boire** : `E` près d'eau douce (lac, oasis) donne +20 Hydratation et remplit la Gourde (la Gourde n'est pas
  consommée : elle se vide).
- **Buissons** : la machette ou la hache peut faire tomber des baies (rouges ou noires).
- **Esquive** : rend invulnérable aux projectiles pendant sa durée (0,18 s).
- Pendant l'utilisation d'un objet, on se déplace à 50 % ; pendant la charge de l'arc, à 75 %.

## Interface
- Les menus et modales sont en **DOM** (accessibles, saisie de texte native) avec des cadres pixel 9-slice générés
  en code (`border-image`) ; les titres et libellés de boutons sont rendus avec la police bitmap. Le texte courant des
  fiches utilise une police monospace système.
- Le monde, l'écran d'accueil et le HUD sont rendus par PixiJS à une **résolution interne d'environ 480×270**,
  agrandie d'un facteur entier choisi selon la hauteur de la fenêtre.
- **Disposition du clavier** : l'option AZERTY/QWERTY change les touches de déplacement (ZQSD / WASD, via
  `KeyboardEvent.key`) ; les flèches fonctionnent toujours. Par défaut, AZERTY si la langue du navigateur est le
  français.
- Le Dressing propose 4 orientations (le profil gauche est le miroir du profil droit).
- Le **HUD de jeu est dessiné dans PixiJS** (même résolution que le monde, donc parfaitement net et cohérent) ;
  seules les fenêtres qui demandent des clics ou du texte (pause, récapitulatif, chat) restent en DOM.
- `pixi.js/graphics` est importé explicitement dans `client/app.ts` : sans cet import, le build de production de
  Vite ne gardait pas le pipeline de rendu des `Graphics`, qui ne s'affichaient alors plus du tout (sans erreur).
- Le sol est découpé en **blocs de 16×16 tuiles** rendus sur canvas une fois puis mis en cache ; le décor n'existe
  en sprites que pour les tuiles proches de la caméra (création à la demande + pool), ce qui garde quelques
  centaines de sprites au plus sur une carte de 25 600 tuiles.
- Rayon de vision de nuit, du marais et du blizzard : un sprite de « voile percé » (dégradé tramé en 6 niveaux,
  pour rester pixel) centré sur le Tribut, complété par 4 rectangles. Aucun shader requis (marche aussi en Canvas).

## Réseau
- **Prédiction** : le client applique la même fonction partagée `stepMovement` que le serveur à chaque entrée
  envoyée ; à chaque snapshot il repart de l'état autoritaire (dont `lastSeq`), rejoue les entrées non confirmées et
  absorbe l'écart restant par une correction qui décroît en ~100 ms (au-delà de 24 px, on se recale d'un coup).
  Les actions (attaques, ramassage) ne sont pas prédites : leur effet arrive avec le snapshot suivant.
- **Interpolation** des autres entités 100 ms dans le passé, avec une horloge serveur estimée et lissée.
- En spectateur, le serveur suit d'abord le tueur s'il est vivant ; ← → envoie `spectate` vers un autre survivant.
- Le **test de charge** mesure le 99e centile du temps de tick (anneau des 1 200 derniers ticks par partie) plutôt
  que le pire tick isolé, qui dépend surtout des pauses du ramasse-miettes et de la compilation JIT au démarrage.

## Équilibrage
- Mesures faites avec `npm run sim` (parties 100 % bots). Répartition des morts constatée : environ la moitié des
  Tributs tombe dans la première minute (le « bain de sang » de la Corne, voulu), puis les éliminations
  s'étalent jusqu'à la fermeture de la zone. La zone est donc le principal levier de la durée totale.
- Mêlée à **cible unique** (la plus proche dans l'arc de 1,1 rad) : le fauchage de plusieurs cibles rendait la
  Corne beaucoup trop meurtrière une fois les 11 bots regroupés dessus.
- **Ouverture de 12 s** (`CONFIG.bots.openingGrace`) : les bots ne voient comme ennemis que leur agresseur ou,
  pour les fonceurs armés, un Tribut au contact ; un bot désarmé attaqué fuit. Un joueur qui découvre le jeu n'est
  plus éliminé avant d'avoir compris les contrôles.
- **Niveaux de bots** : la seule précision des bots ne suffisait pas à les rendre battables par un débutant (ils
  restent nombreux et coordonnés). Le multiplicateur `dmgVsHuman` ne s'applique qu'aux coups d'un bot sur un
  humain : les combats entre bots, donc la durée des parties et l'équilibrage mesuré par `npm run sim`, ne changent
  pas. Le Solo démarre en Facile par défaut, Normale restant le niveau de référence des parties en ligne.
- **Multijoueur gratuit sans serveur** : GitHub Pages ne sert que des fichiers. Plutôt que de faire tourner la
  partie dans Supabase (pas de calcul en continu possible gratuitement), le navigateur de l'hôte devient le serveur :
  il exécute `RoomManager` tel quel dans un Worker. Supabase ne sert qu'à la mise en relation, par la même table
  et le même principe de lecture périodique que Ricochet (aucune installation, quelques requêtes par connexion).
  Les invités ne lisent la table que pendant la connexion ; l'hôte la lit toutes les secondes tant que son salon
  est ouvert. Canal WebRTC fiable et ordonné : les snapshots contiennent des différentiels d'objets au sol qui ne
  doivent pas être perdus, et la latence supplémentaire est négligeable à 12 joueurs. Pas de serveur TURN gratuit
  fiable : sur un réseau qui bloque les connexions directes, l'invité reçoit un message explicite.
- **Tailles d'arène sans changer la grille** : la carte reste une grille de 160×160 tuiles (protocole, rendu,
  pathfinding, snapshots inchangés). Une arène plus petite est un disque jouable autour de la Corne, le reste
  devenant le champ de force déjà existant. La grande arène est générée exactement comme avant (même graine, même
  carte). La zone de chaque taille est dérivée des paliers de `CONFIG.zone` (rayons ×`zoneScale`, attentes
  ×`timeScale`) : les parties à 4 Tributs durent 2 à 4 min, à 8 environ 5 min, à 12 environ 6 min.
- **Progression locale + code de sauvegarde** : la version web n'a pas de serveur de comptes, et la table Supabase
  de Ricochet efface ses messages au bout de 6 h : elle ne peut pas servir de stockage durable. La progression vit
  donc dans `localStorage` (try/catch), avec un code exportable (JSON en base64 + somme de contrôle) pour changer
  d'appareil. Une sauvegarde en ligne demanderait une table Supabase dédiée (à créer par le propriétaire).
- **Skins par recoloration** : chaque skin est un dégradé appliqué aux pixels du sprite d'origine (métal d'un côté,
  bois/cuir/ornements de l'autre, luminosité conservée) : aucun nouveau dessin à maintenir, et un nouveau skin =
  deux dégradés dans `SKINS`. Les skins sont purement visuels ; ils voyagent dans le profil (validé par le serveur).
- **XP anti-abus léger** : bonus de place et de victoire proportionnels au nombre d'adversaires, multiplicateur de
  difficulté (Débutant ×0,5 → Difficile ×1,3) et victoires comptées seulement à 4 Tributs ou plus, pour qu'enchaîner
  des 1 contre 1 en Débutant ne débloque pas tout en quelques minutes.
