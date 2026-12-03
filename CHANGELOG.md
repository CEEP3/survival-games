# Journal des modifications

## M0 — Squelette
- Monorepo `/client` (Vite + PixiJS v8), `/server` (Node + `ws`), `/shared` (simulation).
- Scripts `npm run dev`, `npm run build && npm start`, `npm test`, `npm run lint`, `npm run format`.
- Serveur unique : client buildé + WebSocket (`/ws`) + `/health` sur le même port.
- Simulation partagée posée dès ce jalon (carte procédurale, Tributs, combat, zone, bots) avec ses tests Vitest
  et le script `npm run sim -- --fast`, pour que tous les jalons suivants s'appuient sur une base testée.
