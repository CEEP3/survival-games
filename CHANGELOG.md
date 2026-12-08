# Journal des modifications

## M0 — Squelette
- Monorepo `/client` (Vite + PixiJS v8), `/server` (Node + `ws`), `/shared` (simulation).
- Scripts `npm run dev`, `npm run build && npm start`, `npm test`, `npm run lint`, `npm run format`.
- Serveur unique : client buildé + WebSocket (`/ws`) + `/health` sur le même port.
- Simulation partagée posée dès ce jalon (carte procédurale, Tributs, combat, zone, bots) avec ses tests Vitest
  et le script `npm run sim -- --fast`, pour que tous les jalons suivants s'appuient sur une base testée.

## M1 — Générateur de pixel art
- Utilitaires de dessin pixel par pixel sur canvas hors écran → textures PixiJS (`nearest`), contour automatique,
  flash blanc de dégâts.
- Palettes (carnations, cheveux, yeux, couleurs de District).
- Police bitmap 5×7 dessinée en code, avec accents français composés (É È Ê À Ç Ô Û Î Ï Ù…).
- Tributs en calques (corps, tenue, cheveux, accessoire) recolorés par palette, 3 vues (face, dos, profil miroir
  pour la gauche) × 10 images : attente (2), marche (4), attaque, tir à l'arc, lancer, dégâts.
- 18 icônes d'armes et d'objets, 25 types de tuiles × 4 variantes, 20 décors, coffres, effets, créature mutante.
- Galerie de débogage : `/?gallery`.

## M2 — Écran d'accueil et menus
- Paysage cinématique animé : ciel au lever du soleil en bandes tramées, soleil et halo rayonnant, montagnes en
  escalier sur 3 plans en parallaxe, braises dorées, colline fleurie, cercle des 12 piédestaux autour de la Corne
  d'Abondance (scintillement), étendards aux couleurs des Districts qui flottent.
- Titre SURVIVAL GAMES en police pixel dorée (dégradé, contour, ombre) et emblème original (cercle doré, flèche
  verticale, flamme stylisée).
- Menu en bas d'écran (2×2 boutons) et barre du Tribut (portrait, pseudo, District, Arsenal, Options).
- Modales au cadre pixel 9-slice généré en code : Arsenal (fiches de toutes les armes et objets, arme en vitrine),
  Options (volumes, secousses, particules, AZERTY/QWERTY, dégâts, rappel des contrôles), Partie Rapide (file
  d'attente), Salon Privé (héberger / rejoindre par code, lien `?room=` à copier, réglages de l'hôte, chat).
- Synthétiseur Web Audio et musique d'accueil séquencée.
- Transports réseau : WebSocket (avec jeton de reconnexion) et Web Worker pour le Solo.

## M3 — Dressing
- Aperçu pixel art interactif et rotatif (Face, Profil droit, Dos, Profil gauche) au clic ou au glisser, animation
  d'attente et geste de l'arme en vitrine tenue en main.
- District (12 couleurs), 8 coupes, 6 tenues, 7 signes distinctifs, palettes de carnation, cheveux et yeux,
  bouton « Au hasard ». Sauvegarde locale immédiate.

## M4 — Monde jouable
- Rendu du sol par blocs de 16×16 tuiles dessinés une seule fois puis mis en cache, avec écume sur les rives, faces
  de falaise, bords de lave lumineux et liseré du champ de force.
- Décor créé à la demande pour les tuiles visibles seulement, recyclé (pool) et trié en Y avec les Tributs ; toits
  des cabanes qui s'effacent quand on entre.
- Caméra centrée lissée, bornée aux limites de l'arène, secousses (désactivables).

## M5 — Tributs, combat et objets
- Tributs animés (attente, marche, attaque, arc, lancer, dégâts) orientés selon la visée, arme tenue qui pivote avec
  arc de frappe, camouflage semi-transparent, nage, immobilisation, barre de PV au-dessus des autres Tributs.
- Projectiles (flèches, pierres, armes lancées qui tournoient), objets au sol, pièges, coffres qui s'ouvrent,
  fumée de la corne de brume, corps des éliminés, particules et chiffres de dégâts.
- Entrées clavier/souris (AZERTY ou QWERTY), envoi à 20 Hz, prédiction locale du mouvement avec réconciliation et
  correction douce ; interpolation des autres entités à ~100 ms.

## M6 — HUD et règles de survie
- Barres PV (avec traînée), armure, endurance, énergie et hydratation (masquées en mode arcade), statuts.
- 4 emplacements + carquois, nom de l'objet tenu, barre de charge de l'arc et de progression d'action, invites
  contextuelles (ramasser, ouvrir, boire).
- Mini-carte (zone actuelle et suivante, Tributs visibles, colis), compteur de Tributs restants, chrono, fil des
  éliminations, messages de zone, annonces des Organisateurs, bandeaux (gong, canon, victoire).
- Tableau des Tributs (Tab), carte de l'arène (M), portraits des tombés à la tombée de la nuit, compte à rebours
  des piédestaux.
- Nuit (voile avec rayon de vision tramé), brume du marais, blizzard, mur de feu, brume toxique, bouches de lave
  qui préviennent avant d'entrer en éruption, colis parachutés, zone rendue avec la prochaine limite en pointillés.

## M7 — Solo complet
- Partie Solo contre 11 bots dans un Web Worker (hors ligne) : pause réelle avec Échap, mode spectateur à la mort
  (← → pour changer de Tribut), récapitulatif de fin (place, éliminations, dégâts, objets, temps de survie) avec
  Rejouer / Menu.
- Sons spatialisés (panoramique et volume selon la position à l'écran), pas selon la surface, compte à rebours,
  musique selon le biome et la nuit.

## M8 — Multijoueur
- Même session de jeu pour le Solo, la Partie rapide et le Salon privé ; reconnexion automatique pendant 15 s
  (jeton de session), resynchronisation du décor et des coffres à la reprise.
- Chat des spectateurs (Entrée) en ligne.
- `/health` expose le tick moyen, le 99e centile et le pire tick des parties en cours.
- `npm run bots:load` : lance le vrai serveur et connecte 12 clients WebSocket par salon qui jouent au hasard à
  20 Hz ; échoue si le p99 du tick dépasse 5 ms. Résultat de référence : 4 salons × 12 joueurs, tick moyen
  ≈ 0,4 ms, p99 ≈ 1,9 ms.
- Lien d'invitation `?room=` : l'invité rejoint directement le salon (le paramètre était effacé trop tôt) ;
  « Rejouer » ramène dans le même salon.
- Ouverture des parties : pendant les 12 premières secondes, les bots pillent la Corne et ne combattent que
  leur agresseur (ou, pour les fonceurs armés, un Tribut au contact). Un joueur immobile garde en moyenne 82 PV
  après 11 s, contre 51 avant.

## M9 — Organisateurs de l'arène
- Vérification visuelle de chaque événement (festin, mur de feu, brume toxique, meute, éruption, blizzard, pluie de
  colis) grâce à un outil de débogage du Solo (`?debug`) qui déclenche un événement ciblant le joueur.
- Correction : le mur de feu plantait le rendu (indice d'image de flamme négatif).
- Équilibrage : un coup de mêlée ne touche plus que la cible la plus proche dans l'arc. Avant, un seul coup au
  milieu de la Corne pouvait toucher 5 Tributs et la moitié de l'arène tombait dans les 5 premières secondes
  (test unitaire ajouté).
- Fil des éliminations : les morts dues à l'arène (feu, zone, lave…) affichent leur cause ; seul le nom des
  tueurs reste secret pour les Tributs vivants.

## M10 — Équilibrage et finitions
- Durée des parties : zone étirée (attentes ×1,35 et rayons intermédiaires plus larges, fermeture complète en
  8,7 min). Parties 100 % bots : 6,2 min en moyenne (4,5 à 7,3 min) contre 4,4 min avant.
- Ouverture : un bot désarmé attaqué pendant les 12 premières secondes fuit au lieu de riposter aux poings, ce qui
  évite les réactions en chaîne (une partie pouvait se finir en 30 s).
- Les annonces des Organisateurs passent à la ligne dans la largeur libre entre les barres et la mini-carte.
- Texte du mode spectateur placé au-dessus des emplacements, flèches ← → ajoutées à la police.
- Options effectivement appliquées en jeu : volumes (général, musique, effets), secousses, densité des particules,
  chiffres de dégâts, disposition du clavier.

## M11 — Déploiement
- `Dockerfile` multi-étapes (Node 22 Alpine) : l'image finale ne contient que `dist/` et `ws` (276 Ko de
  dépendances), tourne en utilisateur non root et déclare un `HEALTHCHECK` sur `/health`. Construite et testée.
- `render.yaml` (Blueprint Render) et `fly.toml` (Fly.io, arrêt automatique quand personne ne joue) ; Railway
  utilise directement le Dockerfile.
- README : présentation, contrôles, règles, armes, architecture, scripts, guide de déploiement Render / Fly /
  Railway / Docker / VPS, repères d'équilibrage.
- Correctif : les dépendances avaient disparu de `package.json` (seul le verrou les gardait) ; `pixi.js` est
  passé en dépendance de développement puisque Vite l'intègre au bundle du client.

## M12 — Bonus
- **Contrôles tactiles** (écrans tactiles uniquement) : joystick de déplacement à gauche (poussé à fond = course),
  joystick de visée à droite (poussé loin = attaque maintenue), boutons Esquive, Action, Lancer, Objet suivant,
  Pause, Carte, Tributs ; en spectateur : Tribut précédent/suivant et Colis. Testé en émulation Pixel 7 paysage.
- **Jetons de sponsor** : chaque Tribut éliminé reçoit 1 jeton par partie ; en spectateur, `P` (ou le bouton
  Colis) fait parachuter un colis au Tribut suivi, annoncé à toute l'arène. Validé par le serveur (un seul jeton,
  réservé aux spectateurs, cible vivante) ; test unitaire ajouté.
- **Classement de session** (bouton trophée du menu) : vos parties dans cet onglet (tous modes, Solo compris) et
  le top 10 du serveur depuis son démarrage (`GET /leaderboard`), classé par victoires, puis éliminations, puis
  meilleure place.

## Après mise en ligne — niveaux des bots
- Choix du niveau des bots avant chaque partie Solo (fenêtre « Jouer Solo »), mémorisé dans les préférences :
  **Débutant** (nouveau), Facile (par défaut), Normale, Difficile. Le niveau Débutant est aussi proposé dans les
  salons privés.
- Chaque niveau règle la précision, le temps de réaction, la prudence et un multiplicateur des dégâts infligés
  par un bot à un joueur humain (×0,45 / ×0,7 / ×1 / ×1,15). « Rejouer » garde le niveau choisi.

## Après mise en ligne — salons privés gratuits (pair à pair)
- **Salon privé sur la version web** (GitHub Pages), sans serveur de jeu : l'hôte héberge la partie dans son
  navigateur, les invités le rejoignent avec un code de 4 lettres ou le lien d'invitation `?room=CODE`.
- La logique des salons (`server/rooms.ts` → `shared/rooms.ts`) ne dépend plus de Node : la même tourne sur le
  serveur et dans le Worker de l'hôte (`client/net/room.worker.ts`).
- Connexion WebRTC directe entre navigateurs (`client/net/p2p.ts`) ; mise en relation par la table Supabase de
  Ricochet (`client/net/signal.ts`). Départ de l'hôte détecté : les invités reviennent au menu avec un message.
- « Rejouer » garde la connexion au salon pair à pair. Les salons privés démarrent avec des bots en Facile.
- Correctif : quitter une partie pouvait lever une erreur en libérant les textures du sol.
- Testé dans Chromium : deux onglets, salon, chat, partie lancée, déplacements de l'invité, départ de l'hôte.

## Après mise en ligne — tailles d'arène et choix à l'élimination
- **Tailles d'arène** : Petite (disque de 42 tuiles de rayon), Moyenne (58), Grande (la carte d'origine,
  inchangée). « Auto » choisit selon le nombre de Tributs. Réglage dans la fenêtre Solo et dans les salons privés.
  La zone, sa durée, le nombre de lieux remarquables et de coffres s'adaptent ; mini-carte et carte recadrées.
- **Solo** : nombre de bots réglable (1 à 11).
- **Élimination** : fenêtre « Rester spectateur » / « Quitter la partie » (avec un avertissement pour l'hôte d'un
  salon pair à pair, dont le départ arrête la partie).
- Le récapitulatif affiche la place sur le vrai nombre de Tributs (plus « sur 12 » en dur).
- `npm run sim` alterne les tailles d'arène (4, 8 et 12 Tributs) ; tests ajoutés pour les petites arènes.

## Après mise en ligne — commandes tactiles façon manette
- Gros bouton **ATTAQUE** à droite (maintenir = attaquer ou bander l'arc). Visée automatique sur l'ennemi visible
  le plus proche (sinon dans le sens de la marche) ; glisser depuis le bouton pour viser à la main.
- Autour : **Action** (affiche « Ramasser », « Ouvrir » ou « Boire » et s'illumine quand c'est possible),
  **Esquive**, **Lancer**, **Objet ▸**, **Lâcher**. Joystick de déplacement toujours visible à gauche.
- Détection des écrans tactiles plus large (tablettes) ; conseil de passer en paysage en mode portrait.

## Après mise en ligne — progression, récompenses et skins d'armes
- **Compte** sauvegardé dans le navigateur (`client/progress.ts`) : XP, niveau, parties, victoires,
  éliminations, meilleure place. Écran **Progression** (bouton NIV du menu) avec la liste des récompenses.
- **Récompenses** : au départ 4 coiffures, 4 couleurs de cheveux, toutes les carnations et couleurs d'yeux,
  2 tenues et 2 accessoires ; le reste se débloque par niveau (2 à 15), victoires (1, 3, 5, 10) ou éliminations
  (50). Les options verrouillées sont visibles dans le Dressing avec leur condition.
- **Skins d'armes** : Standard, Bronze (niv. 3), Givre (niv. 8), Obsidienne (niv. 15), Braise (50 éliminations),
  Doré (3 victoires), pour les 7 armes. Choix arme par arme (ou pour toutes d'un coup) dans le Dressing, la fenêtre
  Solo et le salon privé. Transmis aux autres joueurs et affichés sur l'arme tenue et dans les emplacements.
- **Fin de partie** : gains d'XP, passage de niveau et nouvelles récompenses dans le récapitulatif (ou en message
  si on quitte après élimination).
- **Code de sauvegarde** à copier/importer pour garder sa progression sur un autre appareil.
- Le joueur qui élimine un Tribut voit désormais son propre nom dans le fil des éliminations.

## Mise en relation par le serveur de la maison
- Salons privés sans serveur de jeu (mode `?p2p`) : la mise en relation passe par la collection `survival_salons`
  de PocketBase, sur le serveur de la maison, au lieu de la table `ricochet_messages` de Supabase. Messages reçus en
  direct, vérification par seconde en secours, ménage après 6 heures (`serveur/`).
