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
