// Serveur de production/développement : client buildé + WebSocket + /health sur le même port.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { RoomManager } from '@shared/rooms';
import type { ClientMsg } from '@shared/protocol';

const PORT = Number(process.env.PORT) || 3000;
const here = fileURLToPath(new URL('.', import.meta.url));
// dist/server.js → dist/public ; en dev (tsx) server/index.ts → dist/public
const candidates = [resolve(here, 'public'), resolve(here, '../dist/public')];
const PUBLIC = candidates.find((p) => existsSync(p)) ?? candidates[0];

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

const started = Date.now();
const manager = new RoomManager((m) => console.log(`[${new Date().toISOString()}] ${m}`));

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === '/leaderboard') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(manager.leaderboard()));
    return;
  }
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ok: true, uptime: Math.round((Date.now() - started) / 1000), ...manager.stats() }));
    return;
  }
  try {
    const p = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
    if (p.includes('..')) throw new Error('chemin invalide');
    let file = join(PUBLIC, p);
    const st = await stat(file).catch(() => null);
    if (!st || st.isDirectory()) file = join(PUBLIC, 'index.html');
    const body = await readFile(file);
    const ext = extname(file);
    res.writeHead(200, {
      'content-type': MIME[ext] ?? 'application/octet-stream',
      'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end("Client introuvable. Lancez d'abord `npm run build`.");
  }
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8 * 1024 });

wss.on('connection', (ws: WebSocket) => {
  ws.binaryType = 'arraybuffer';
  const session = manager.connect({
    send: (d) => {
      if (ws.readyState === ws.OPEN) ws.send(d);
    },
    close: () => ws.close(),
  });
  (ws as any).alive = true;
  ws.on('pong', () => ((ws as any).alive = true));
  ws.on('message', (data, isBinary) => {
    try {
      if (isBinary) {
        const buf = data instanceof ArrayBuffer ? data : (data as Buffer).buffer.slice((data as Buffer).byteOffset, (data as Buffer).byteOffset + (data as Buffer).byteLength);
        manager.handleBinary(session, buf as ArrayBuffer);
      } else {
        const msg = JSON.parse(data.toString()) as ClientMsg;
        if (msg && typeof msg.t === 'string') manager.handle(session, msg);
      }
    } catch (e) {
      console.warn('Message invalide', e);
    }
  });
  ws.on('close', () => manager.disconnect(session));
});

// détection des connexions mortes
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!(ws as any).alive) {
      ws.terminate();
      continue;
    }
    (ws as any).alive = false;
    ws.ping();
  }
}, 10000);

server.listen(PORT, () => {
  console.log(`SURVIVAL GAMES : serveur à l'écoute sur http://localhost:${PORT} (client : ${PUBLIC})`);
});

const shutdown = () => {
  clearInterval(heartbeat);
  manager.stop();
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
