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
