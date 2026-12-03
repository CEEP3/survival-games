// Hôte de partie : fait tourner une `Game` pour un ensemble de clients, quel que soit le transport
// (WebSocket côté serveur, postMessage dans le Web Worker du mode Solo).
import { CONFIG, TICK_RATE, TILE } from './config';
import { Game } from './sim/game';
import type { GameEvent, Input, MatchSettings, PlayerSetup } from './sim/types';
import {
  encodeSnapshot, type GameMode, type RosterEntry, type ServerMsg, type Snapshot, type SnapItem,
  TF_BOT, TF_CHARGE, TF_DODGE, TF_FLASH, TF_HIDDEN, TF_STUN, TF_SWIM, TF_USE,
} from './protocol';
import { heldItem } from './sim/inventory';

export interface HostClient {
  cid: string;
  tribute: number;
  send: (data: ArrayBuffer | string) => void;
  queue: Input[];
  spectate: number;
  known: Map<number, number>;
  resetItems: boolean;
  connected: boolean;
  recapSent: boolean;
  tokens: number;
}

const GLOBAL_EVENTS = new Set(['gong', 'cannon', 'announce', 'nightfall', 'zone', 'win', 'obj', 'chest']);

export class MatchHost {
  game: Game;
  clients = new Map<string, HostClient>();
  roster: RosterEntry[];
  objs: [number, number, number][] = [];
  paused = false;
  recapAt = -1;
  finished = false;
  lastTickMs = 0;
  maxTickMs = 0;
  /** Derniers temps de tick (anneau) pour les statistiques de charge. */
  tickSamples = new Float32Array(1200);
  tickCount = 0;

  constructor(
    public mode: GameMode,
    settings: MatchSettings,
    setups: PlayerSetup[],
  ) {
    this.game = new Game(settings, setups);
    this.roster = this.game.tributes.map((t) => ({
      id: t.id, name: t.name, district: t.district, appearance: t.appearance, isBot: t.isBot, skins: t.skins,
    }));
  }

  addClient(cid: string, tribute: number, send: (data: ArrayBuffer | string) => void) {
    const c: HostClient = {
      cid, tribute, send, queue: [], spectate: -1, known: new Map(), resetItems: true, connected: true, recapSent: false,
      tokens: CONFIG.match.sponsorTokens,
    };
    this.clients.set(cid, c);
    const t = this.game.tributes[tribute];
    if (t) {
      t.connected = true;
      t.disconnectT = 0;
    }
    const opened: number[] = [];
    this.game.chestOpen.forEach((v, i) => v && opened.push(i));
    this.sendJson(c, {
      t: 'start', mode: this.mode, seed: this.game.settings.seed, you: tribute, arcade: this.game.settings.arcade, arena: this.game.map.arena, difficulty: this.game.settings.difficulty,
      roster: this.roster, opened, objs: this.objs, time: this.game.time,
    });
    return c;
  }

  /** Déconnexion : le Tribut reste immobile (délai de grâce géré par la simulation). */
  dropClient(cid: string) {
    const c = this.clients.get(cid);
    if (!c) return;
    c.connected = false;
    const t = this.game.tributes[c.tribute];
    if (t) t.connected = false;
  }

  removeClient(cid: string) {
    this.dropClient(cid);
    this.clients.delete(cid);
  }

  onInput(cid: string, inp: Input) {
    const c = this.clients.get(cid);
    if (!c) return;
    c.queue.push(inp);
    if (c.queue.length > CONFIG.net.maxInputQueue) {
      // trop d'avance : fusionner les plus anciennes
      const a = c.queue.shift()!;
      c.queue[0].buttons |= a.buttons & ~0x7;
    }
  }

  /** Un spectateur dépense un jeton pour envoyer un colis à un Tribut vivant. */
  onSponsor(cid: string, target: number): boolean {
    const c = this.clients.get(cid);
    const g = this.game;
    if (!c || c.tokens <= 0 || g.phase !== 'play') return false;
    const me = g.tributes[c.tribute];
    if (me && me.alive) return false;
    const t = g.tributes[target];
    if (!t || !t.alive) return false;
    c.tokens--;
    g.director.sponsor(t, me?.name ?? 'Un spectateur');
    return true;
  }

  onSpectate(cid: string, target: number) {
    const c = this.clients.get(cid);
    if (!c) return;
    const t = this.game.tributes[target];
    if (t && t.alive) {
      c.spectate = target;
      c.resetItems = true;
      c.known.clear();
    }
  }

  sendJson(c: HostClient, msg: ServerMsg) {
    c.send(JSON.stringify(msg));
  }
  broadcast(msg: ServerMsg) {
    const s = JSON.stringify(msg);
    for (const c of this.clients.values()) if (c.connected) c.send(s);
  }

  step() {
    if (this.paused || this.finished) return;
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const g = this.game;
    for (const c of this.clients.values()) {
      const inp = c.queue.shift();
      if (inp) g.setInput(c.tribute, inp);
    }
    g.step();
    const events = g.events;
    g.events = [];
    for (const e of events) if (e.t === 'obj') this.objs.push([e.tx, e.ty, e.o]);
    for (const c of this.clients.values()) if (c.connected) c.send(this.buildSnapshot(c, events));
    if (g.phase === 'ended' && this.recapAt < 0) this.recapAt = g.time + CONFIG.match.endDelay;
    if (this.recapAt >= 0 && g.time >= this.recapAt) {
      this.finished = true;
      this.broadcast({ t: 'recap', winner: g.winner, stats: g.stats() });
    }
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastTickMs = t1 - t0;
    this.maxTickMs = Math.max(this.maxTickMs, this.lastTickMs);
    this.tickSamples[this.tickCount++ % this.tickSamples.length] = this.lastTickMs;
  }

  private followTarget(c: HostClient): number {
    const g = this.game;
    const me = g.tributes[c.tribute];
    if (me && me.alive) return me.id;
    const s = g.tributes[c.spectate];
    if (s && s.alive) return s.id;
    // suivre le tueur s'il est vivant, sinon le premier survivant
    const killer = me ? g.tributes[me.killerId] : undefined;
    const pick = killer && killer.alive ? killer : g.tributes.find((t) => t.alive);
    if (pick && pick.id !== c.spectate) {
      c.spectate = pick.id;
      c.resetItems = true;
      c.known.clear();
    }
    return pick ? pick.id : c.tribute;
  }

  buildSnapshot(c: HostClient, events: GameEvent[]): ArrayBuffer {
    const g = this.game;
    const followId = this.followTarget(c);
    const f = g.tributes[followId];
    const me = g.tributes[c.tribute];
    const spectator = !me || !me.alive;
    const cx = f.x;
    const cy = f.y;
    const HW = CONFIG.match.viewHalfW;
    const HH = CONFIG.match.viewHalfH;
    const inBox = (x: number, y: number, m = 0) => Math.abs(x - cx) < HW + m && Math.abs(y - cy) < HH + m;
    const vr = spectator ? Infinity : g.viewRadius(cx, cy, Infinity);

    const tributes = [];
    for (const t of g.tributes) {
      if (!t.alive) continue;
      if (!inBox(t.x, t.y, TILE)) continue;
      if (t.id !== followId && !spectator && !g.canSee(cx, cy, vr, t)) continue;
      let flags = 0;
      if (t.hidden) flags |= TF_HIDDEN;
      if (t.flashT > 0) flags |= TF_FLASH;
      if (t.swimming) flags |= TF_SWIM;
      if (t.dodgeT > 0) flags |= TF_DODGE;
      if (t.chargeT >= 0) flags |= TF_CHARGE;
      if (t.stunT > 0) flags |= TF_STUN;
      if (t.action) flags |= TF_USE;
      if (t.isBot) flags |= TF_BOT;
      tributes.push({
        id: t.id, x: t.x, y: t.y, aim: t.aim, held: heldItem(t), flags, anim: t.animKind,
        animT: t.animT > 0 ? t.animT / 0.25 : 0, hp: t.hp,
      });
    }
    const projectiles = g.projectiles
      .filter((p) => inBox(p.x, p.y, 2 * TILE))
      .map((p) => ({ id: p.id, item: p.item, x: p.x, y: p.y, angle: Math.atan2(p.vy, p.vx) }));
    const mutts = g.mutts
      .filter((m) => inBox(m.x, m.y, TILE) && (spectator || g.canSee(cx, cy, vr, m)))
      .map((m) => ({ id: m.id, x: m.x, y: m.y, aim: m.aim, flash: m.flashT > 0 }));

    // Objets au sol : envoi différentiel (ajouts / retraits)
    const itemsAdded: SnapItem[] = [];
    const itemsRemoved: number[] = [];
    const visible = new Map<number, number>();
    for (const it of g.items) {
      if (!inBox(it.x, it.y, 3 * TILE)) continue;
      visible.set(it.id, it.n);
      // nouvel objet, ou pile dont la quantité a changé
      if (c.known.get(it.id) !== it.n) itemsAdded.push({ id: it.id, item: it.item, n: it.n, x: it.x, y: it.y });
    }
    for (const id of c.known.keys()) if (!visible.has(id)) itemsRemoved.push(id);
    c.known = visible;
    let flags = 0;
    if (g.time < g.blizzardUntil) flags |= 1;
    if (g.time < g.eruptionBoostUntil) flags |= 2;
    if (spectator) flags |= 4;
    if (c.resetItems) {
      flags |= 8;
      c.resetItems = false;
    }

    const traps = g.traps
      .filter((t) => inBox(t.x, t.y) && (t.owner === followId || spectator || (t.x - cx) ** 2 + (t.y - cy) ** 2 < CONFIG.combat.snareVisibleRange ** 2))
      .map((t) => ({ x: t.x, y: t.y, mine: t.owner === followId }));
    const smokes = g.smokes.filter((s) => inBox(s.x, s.y, s.r)).map((s) => ({ x: s.x, y: s.y, r: s.r, left: s.until - g.time }));
    const hazards = g.hazards.map((h) => ({
      kind: h.kind === 'fire' ? 0 : 1, x: h.x, y: h.y, dx: h.dx, dy: h.dy, len: h.len, left: h.until - g.time,
    }));
    const parachutes = g.parachutes.map((p) => ({ id: p.id, x: p.x, y: p.y, left: p.land - g.time }));

    const evs: GameEvent[] = [];
    for (const e of events) {
      if (GLOBAL_EVENTS.has(e.t)) {
        if (e.t === 'cannon' && !spectator && e.victim !== c.tribute && e.killer >= 0 && e.killer !== c.tribute) evs.push({ ...e, killer: -9 });
        else evs.push(e);
      } else if ('x' in e && inBox(e.x, e.y, 4 * TILE)) evs.push(e);
    }

    const snap: Snapshot = {
      tick: g.tick, time: g.time, phase: g.phase === 'pedestal' ? 0 : g.phase === 'play' ? 1 : 2,
      alive: g.aliveCount(), flags, follow: followId,
      me: {
        x: f.x, y: f.y, vx: f.vx, vy: f.vy, kbx: f.kbx, kby: f.kby, stamina: f.stamina, staminaDelay: f.staminaDelay,
        dodgeT: f.dodgeT, dodgeCd: f.dodgeCd, dodgeDx: f.dodgeDx, dodgeDy: f.dodgeDy,
        lastSeq: f.id === c.tribute ? f.lastInput : 0, hp: f.hp, armor: f.armor, energy: f.energy,
        hydration: f.hydration, slot: f.slot, arrows: f.arrows, inv: f.inv,
        action: f.action ? (f.action.kind === 'use' ? 1 : 2) : 0,
        actionProgress: f.action ? f.action.t / f.action.total : 0, charge: f.chargeT,
        status: (f.bleedT > 0 ? 1 : 0) | (f.poisonT > 0 ? 2 : 0) | (f.stunT > 0 ? 4 : 0) | (f.hidden ? 8 : 0) | (f.swimming ? 16 : 0),
      },
      tributes, projectiles, mutts, itemsAdded, itemsRemoved, traps, smokes, hazards, parachutes, events: evs,
    };
    return encodeSnapshot(snap);
  }
}

export const TICK_MS = 1000 / TICK_RATE;

/** Moyenne et 99e centile des derniers ticks d'un hôte. */
export function tickStats(h: MatchHost): { avg: number; p99: number; n: number } {
  const n = Math.min(h.tickCount, h.tickSamples.length);
  if (!n) return { avg: 0, p99: 0, n: 0 };
  const arr = Array.from(h.tickSamples.subarray(0, n)).sort((a, b) => a - b);
  const avg = arr.reduce((a, b) => a + b, 0) / n;
  return { avg, p99: arr[Math.min(n - 1, Math.floor(n * 0.99))], n };
}
