// Test de charge : lance le serveur réel, connecte des clients « robots » WebSocket (12 par salon, Partie rapide)
// qui envoient des entrées aléatoires à 20 Hz, puis vérifie via /health que le tick serveur reste < 5 ms par salon.
//   npm run bots:load -- [--rooms 4] [--duration 40]
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';
import { encodeInput, type ClientMsg, type ServerMsg } from '@shared/protocol';
import { randomAppearance } from '@shared/sim/setup';
import { Rng } from '@shared/rng';
import { B_ATTACK, B_ATTACK_EDGE, B_DODGE, B_INTERACT, B_SPRINT, B_THROW } from '@shared/sim/types';
import { MAX_TRIBUTES } from '@shared/config';

const arg = (name: string, def: number) => {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? Number(process.argv[i + 1]) : def;
};
const ROOMS = arg('rooms', 4);
const DURATION = arg('duration', 40);
const PORT = arg('port', 3917);
const LIMIT_MS = 5;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function health() {
  const r = await fetch(`http://127.0.0.1:${PORT}/health`);
  return (await r.json()) as Record<string, number>;
}

function client(i: number, rng: Rng): Promise<{ ws: WebSocket; started: () => boolean }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
    let started = false;
    let seq = 0;
    let timer: ReturnType<typeof setInterval> | null = null;
    let mx = 0;
    let my = 0;
    let aim = 0;
    ws.on('open', () => {
      const profile = { name: `Charge${i}`, district: i % 12, appearance: randomAppearance(rng) };
      ws.send(JSON.stringify({ t: 'hello', profile } satisfies ClientMsg));
    });
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      const msg = JSON.parse(String(data)) as ServerMsg;
      if (msg.t === 'welcome') {
        ws.send(JSON.stringify({ t: 'quick' } satisfies ClientMsg));
        resolve({ ws, started: () => started });
      } else if (msg.t === 'start') {
        started = true;
        timer = setInterval(() => {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (rng.chance(0.05)) {
            mx = rng.int(-1, 1);
            my = rng.int(-1, 1);
          }
          aim += rng.range(-0.3, 0.3);
          let buttons = 0;
          if (rng.chance(0.3)) buttons |= B_SPRINT;
          if (rng.chance(0.2)) buttons |= B_ATTACK | B_ATTACK_EDGE;
          if (rng.chance(0.02)) buttons |= B_DODGE;
          if (rng.chance(0.05)) buttons |= B_INTERACT;
          if (rng.chance(0.01)) buttons |= B_THROW;
          ws.send(encodeInput({ seq: ++seq, mx, my, aim, buttons, slot: rng.int(0, 3) }));
        }, 50);
      } else if (msg.t === 'recap') {
        if (timer) clearInterval(timer);
      }
    });
    ws.on('error', reject);
    ws.on('close', () => timer && clearInterval(timer));
  });
}

async function main() {
  console.log(`Test de charge : ${ROOMS} salon(s) × ${MAX_TRIBUTES} clients, ${DURATION} s, port ${PORT}`);
  const server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const kill = () => server.kill('SIGTERM');
  process.on('exit', kill);
  // attendre que le serveur réponde
  for (let k = 0; ; k++) {
    try {
      await health();
      break;
    } catch {
      if (k > 60) throw new Error('le serveur ne démarre pas');
      await sleep(250);
    }
  }
  const rng = new Rng(1234);
  const clients: { ws: WebSocket; started: () => boolean }[] = [];
  for (let i = 0; i < ROOMS * MAX_TRIBUTES; i++) clients.push(await client(i, rng));
  // les salons rapides démarrent dès qu'ils sont pleins
  for (let k = 0; k < 40 && !clients.every((c) => c.started()); k++) await sleep(250);
  const started = clients.filter((c) => c.started()).length;
  console.log(`${started}/${clients.length} clients en partie.`);
  let worstAvg = 0;
  let worstP99 = 0;
  for (let t = 0; t < DURATION; t += 5) {
    await sleep(5000);
    const h = await health();
    worstAvg = Math.max(worstAvg, h.avgTickMs);
    worstP99 = Math.max(worstP99, h.p99TickMs);
    console.log(`  t=${String(t + 5).padStart(3)} s  parties=${h.matches}  joueurs=${h.players}  tick moyen=${h.avgTickMs} ms  p99=${h.p99TickMs} ms  pire=${h.worstTickMs} ms`);
  }
  for (const c of clients) c.ws.close();
  kill();
  const ok = started === clients.length && worstP99 < LIMIT_MS;
  console.log(
    ok
      ? `OK : tick moyen max ${worstAvg.toFixed(3)} ms, p99 max ${worstP99.toFixed(3)} ms (< ${LIMIT_MS} ms par salon de 12).`
      : `ÉCHEC : p99 ${worstP99.toFixed(3)} ms (limite ${LIMIT_MS} ms) ou clients non démarrés.`,
  );
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
