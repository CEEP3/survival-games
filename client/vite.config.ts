import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Chemins relatifs par défaut : le jeu marche à la racine comme dans un sous-dossier
  // (/survival/ derrière Caddy, préversions /preview/…/). BASE_PATH peut toujours l'imposer au build.
  base: process.env.BASE_PATH ?? './',
  root: r('.'),
  publicDir: false,
  resolve: { alias: { '@shared': r('../shared') } },
  server: {
    port: 5173,
    proxy: { '/ws': { target: 'ws://localhost:3000', ws: true }, '/health': 'http://localhost:3000', '/leaderboard': 'http://localhost:3000' },
  },
  build: { outDir: r('../dist/public'), emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 2000 },
  worker: { format: 'es' },
});
