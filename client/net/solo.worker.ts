// Mode Solo : la simulation partagée tourne dans ce Web Worker, sans serveur (fonctionne hors ligne).
import { MatchHost } from '@shared/host';
import { makeBotSetups } from '@shared/sim/setup';
import { decodeInput, type ClientMsg, type Profile } from '@shared/protocol';
import { TICK_RATE, type ArenaSize, type Difficulty } from '@shared/config';

let host: MatchHost | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const CID = 'local';

function post(d: ArrayBuffer | string) {
  if (typeof d === 'string') (self as any).postMessage(d);
  else (self as any).postMessage(d, [d]);
}

function start(profile: Profile, seed: number, difficulty: Difficulty, bots: number, arena: ArenaSize) {
  stop();
  const setups = makeBotSetups(seed, 1 + Math.max(1, Math.min(11, bots)), [
    { name: profile.name, district: profile.district, appearance: profile.appearance, isBot: false, skins: profile.skins },
  ]);
  host = new MatchHost('solo', { seed, arcade: false, difficulty, arena }, setups);
  host.addClient(CID, 0, post);
  // pas fixe de 50 ms, avec rattrapage si l'onglet a été ralenti
  let next = performance.now();
  const step = 1000 / TICK_RATE;
  timer = setInterval(() => {
    if (!host) return;
    const now = performance.now();
    let n = 0;
    while (now >= next && n < 5) {
      host.step();
      next += step;
      n++;
    }
    if (now - next > 1000) next = now;
    if (host.finished) stop(false);
  }, step / 2);
}

function stop(clear = true) {
  if (timer) clearInterval(timer);
  timer = null;
  if (clear) host = null;
}

self.onmessage = (ev: MessageEvent) => {
  const d = ev.data;
  if (d instanceof ArrayBuffer) {
    const inp = decodeInput(d);
    if (inp && host) host.onInput(CID, inp);
    return;
  }
  if (typeof d === 'object' && d && d.t === 'solo-start') {
    start(d.profile, d.seed >>> 0, d.difficulty ?? 'normal', Number(d.bots) || 11, d.arena ?? 'large');
    return;
  }
  // outil de débogage (?debug) : déclencher un événement des Organisateurs ciblant le joueur
  if (typeof d === 'object' && d && d.t === 'debug-event' && host) {
    const g = host.game;
    g.director.forceTarget = g.tributes[0];
    g.director.trigger(String(d.ev));
    g.director.forceTarget = null;
    return;
  }
  if (typeof d === 'object' && d && d.t === 'debug-tp' && host) {
    const me = host.game.tributes[0];
    me.x = Number(d.x);
    me.y = Number(d.y);
    return;
  }
  if (typeof d === 'string') {
    const msg = JSON.parse(d) as ClientMsg;
    if (!host) return;
    if (msg.t === 'pause') host.paused = msg.paused;
    else if (msg.t === 'spectate') host.onSpectate(CID, msg.target);
    else if (msg.t === 'sponsor') host.onSponsor(CID, msg.target);
    else if (msg.t === 'leave') stop();
  }
};
