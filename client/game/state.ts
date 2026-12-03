// État client : snapshots, interpolation des autres entités (~100 ms), prédiction + réconciliation du joueur.
import { CONFIG, DT, MAP_TILES } from '@shared/config';
import { generateMap, type GameMap } from '@shared/map';
import { stepMovement } from '@shared/sim/movement';
import type { Input, MoveState } from '@shared/sim/types';
import { B_DODGE, B_SPRINT } from '@shared/sim/types';
import type { RosterEntry, ServerMsg, SnapItem, SnapTribute, Snapshot } from '@shared/protocol';
import { TF_CHARGE } from '@shared/protocol';

interface Sample {
  t: number;
  x: number;
  y: number;
  a: number;
}

export interface Track<T> {
  hist: Sample[];
  last: T;
  tick: number;
}

const INTERP = CONFIG.net.interpDelay;

function lerpAngle(a: number, b: number, k: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

export function sampleAt(hist: Sample[], t: number): Sample | null {
  if (!hist.length) return null;
  if (t <= hist[0].t) return hist[0];
  for (let i = hist.length - 1; i >= 0; i--) {
    if (hist[i].t <= t) {
      const a = hist[i];
      const b = hist[i + 1];
      if (!b) return a;
      const k = (t - a.t) / (b.t - a.t || 1);
      return { t, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, a: lerpAngle(a.a, b.a, k) };
    }
  }
  return hist[hist.length - 1];
}

export class ClientState {
  map: GameMap;
  you: number;
  roster: RosterEntry[];
  arcade: boolean;
  mode: string;
  snap: Snapshot | null = null;
  prevSnap: Snapshot | null = null;
  offset: number | null = null;
  tributes = new Map<number, Track<SnapTribute>>();
  mutts = new Map<number, Track<{ id: number; flash: boolean }>>();
  projectiles = new Map<number, Track<{ id: number; item: number }>>();
  items = new Map<number, SnapItem>();
  chestOpen: Uint8Array;
  dead = new Set<number>();
  killers = new Map<number, number>();
  objDirty: number[] = [];
  // prédiction
  pred: MoveState | null = null;
  predPrev = { x: 0, y: 0 };
  pending: { inp: Input; mult: number }[] = [];
  corr = { x: 0, y: 0 };
  acc = 0;

  constructor(start: Extract<ServerMsg, { t: 'start' }>) {
    this.map = generateMap(start.seed, start.arena ?? 'large');
    this.you = start.you;
    this.roster = start.roster;
    this.arcade = start.arcade;
    this.mode = start.mode;
    this.chestOpen = new Uint8Array(this.map.chests.length);
    for (const id of start.opened) this.chestOpen[id] = 1;
    for (const [tx, ty, o] of start.objs) {
      this.map.obj[ty * MAP_TILES + tx] = o;
      this.objDirty.push(ty * MAP_TILES + tx);
    }
  }

  now() {
    return performance.now() / 1000;
  }
  serverNow() {
    return this.now() + (this.offset ?? 0);
  }
  renderTime() {
    return this.serverNow() - INTERP;
  }

  get following() {
    return this.snap ? this.snap.follow : this.you;
  }
  get spectating() {
    return !!this.snap && (this.snap.flags & 4) !== 0;
  }

  applySnapshot(s: Snapshot) {
    const sample = s.time - this.now();
    if (this.offset === null || Math.abs(sample - this.offset) > 1) this.offset = sample;
    else this.offset += (sample - this.offset) * 0.08;
    this.prevSnap = this.snap;
    this.snap = s;
    const keep = 24;
    for (const t of s.tributes) {
      let tr = this.tributes.get(t.id);
      if (!tr || s.tick - tr.tick > 4) {
        tr = { hist: [], last: t, tick: s.tick };
        this.tributes.set(t.id, tr);
      }
      tr.hist.push({ t: s.time, x: t.x, y: t.y, a: t.aim });
      if (tr.hist.length > keep) tr.hist.shift();
      tr.last = t;
      tr.tick = s.tick;
    }
    for (const m of s.mutts) {
      let tr = this.mutts.get(m.id);
      if (!tr || s.tick - tr.tick > 4) {
        tr = { hist: [], last: m, tick: s.tick };
        this.mutts.set(m.id, tr);
      }
      tr.hist.push({ t: s.time, x: m.x, y: m.y, a: m.aim });
      if (tr.hist.length > keep) tr.hist.shift();
      tr.last = m;
      tr.tick = s.tick;
    }
    for (const p of s.projectiles) {
      let tr = this.projectiles.get(p.id);
      if (!tr || s.tick - tr.tick > 4) {
        tr = { hist: [], last: p, tick: s.tick };
        this.projectiles.set(p.id, tr);
      }
      tr.hist.push({ t: s.time, x: p.x, y: p.y, a: p.angle });
      if (tr.hist.length > 8) tr.hist.shift();
      tr.last = p;
      tr.tick = s.tick;
    }
    for (const map of [this.tributes, this.mutts, this.projectiles] as Map<number, Track<any>>[])
      for (const [id, tr] of map) if (s.tick - tr.tick > 40) map.delete(id);

    if (s.flags & 8) this.items.clear();
    for (const it of s.itemsAdded) this.items.set(it.id, it);
    for (const id of s.itemsRemoved) this.items.delete(id);

    for (const e of s.events) {
      if (e.t === 'obj') {
        const i = e.ty * MAP_TILES + e.tx;
        this.map.obj[i] = e.o;
        this.objDirty.push(i);
      } else if (e.t === 'chest') this.chestOpen[e.id] = 1;
      else if (e.t === 'cannon') {
        this.dead.add(e.victim);
        this.killers.set(e.victim, e.killer);
      }
    }
    this.reconcile(s);
  }

  /** Visible dans le dernier snapshot ? */
  visible(tr: Track<any>) {
    return !!this.snap && tr.tick === this.snap.tick;
  }

  // ---------------------------------------------------------------------------
  //  Prédiction
  // ---------------------------------------------------------------------------
  private moveMult(s: Snapshot) {
    const me = s.me;
    if (s.phase !== 1) return 0;
    if (me.status & 4) return 0;
    if (me.action === 1) return CONFIG.tribute.useMoveMult;
    if (me.charge >= 0) return 0.75;
    return 1;
  }

  canPredict() {
    const s = this.snap;
    return !!s && !this.spectating && s.follow === this.you && s.phase === 1;
  }

  /** Applique localement une entrée envoyée au serveur. */
  predict(inp: Input) {
    if (!this.pred || !this.snap) return;
    const mult = this.moveMult(this.snap);
    this.predPrev = { x: this.pred.x, y: this.pred.y };
    this.step(this.pred, inp, mult);
    this.pending.push({ inp, mult });
    if (this.pending.length > 60) this.pending.shift();
  }

  private step(st: MoveState, inp: Input, mult: number) {
    stepMovement(
      this.map, st,
      { mx: inp.mx, my: inp.my, sprint: (inp.buttons & B_SPRINT) !== 0, dodge: (inp.buttons & B_DODGE) !== 0, aim: inp.aim, speedMult: mult },
      DT,
    );
  }

  private reconcile(s: Snapshot) {
    const me = s.me;
    if (this.spectating || s.follow !== this.you || s.phase !== 1) {
      this.pred = null;
      this.pending = [];
      return;
    }
    const old = this.pred ? { x: this.pred.x + this.corr.x, y: this.pred.y + this.corr.y } : null;
    const st: MoveState = {
      x: me.x, y: me.y, vx: me.vx, vy: me.vy, kbx: me.kbx, kby: me.kby, stamina: me.stamina,
      staminaDelay: me.staminaDelay, dodgeT: me.dodgeT, dodgeCd: me.dodgeCd, dodgeDx: me.dodgeDx, dodgeDy: me.dodgeDy,
    };
    this.pending = this.pending.filter((p) => p.inp.seq > me.lastSeq);
    for (const p of this.pending) this.step(st, p.inp, p.mult);
    if (old) {
      const ex = old.x - st.x;
      const ey = old.y - st.y;
      if (ex * ex + ey * ey < 24 * 24) this.corr = { x: ex, y: ey };
      else this.corr = { x: 0, y: 0 };
    } else this.predPrev = { x: st.x, y: st.y };
    this.pred = st;
  }

  /** Position affichée du joueur local (lissée). */
  localPos(alpha: number): { x: number; y: number } | null {
    if (!this.pred) return null;
    const x = this.predPrev.x + (this.pred.x - this.predPrev.x) * alpha + this.corr.x;
    const y = this.predPrev.y + (this.pred.y - this.predPrev.y) * alpha + this.corr.y;
    return { x, y };
  }

  decayCorrection(dt: number) {
    const k = Math.min(1, dt * 12);
    this.corr.x -= this.corr.x * k;
    this.corr.y -= this.corr.y * k;
  }

  isCharging(t: SnapTribute) {
    return (t.flags & TF_CHARGE) !== 0;
  }
}
