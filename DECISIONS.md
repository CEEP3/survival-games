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
