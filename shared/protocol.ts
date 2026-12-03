// Protocole réseau typé : identique en ligne (WebSocket) et en Solo (Web Worker).
// - Messages de contrôle en JSON (texte).
// - Entrées et snapshots en binaire (ArrayBuffer), positions quantifiées au 1/8 de pixel.
import type { Appearance, GameEvent, Input } from './sim/types';
import type { ArenaSize, Difficulty } from './config';

// =============================================================================
//  Messages JSON
// =============================================================================
export interface Profile {
  name: string;
  district: number;
  appearance: Appearance;
  /** skin de chaque arme (indexé par id d'objet) */
  skins?: number[];
}

export interface LobbySettings {
  bots: number; // 0..11
  difficulty: Difficulty;
  arcade: boolean;
  /** taille de l'arène : 'auto' = selon le nombre de Tributs */
  arena: ArenaSize | 'auto';
}

export interface RosterEntry {
  id: number;
  name: string;
  district: number;
  appearance: Appearance;
  isBot: boolean;
  skins?: number[];
}

export type GameMode = 'solo' | 'quick' | 'private';

export type ClientMsg =
  | { t: 'hello'; profile: Profile; token?: string }
  | { t: 'quick' }
  | { t: 'host' }
  | { t: 'join'; code: string }
  | { t: 'settings'; settings: LobbySettings }
  | { t: 'start' }
  | { t: 'chat'; text: string }
  | { t: 'spectate'; target: number }
  | { t: 'sponsor'; target: number }
  | { t: 'leave' }
  | { t: 'pause'; paused: boolean }
  | { t: 'profile'; profile: Profile };

export interface StatLine {
  id: number;
  name: string;
  district: number;
  isBot: boolean;
  kills: number;
  damage: number;
  items: number;
  survived: number;
  placement: number;
}

export type ServerMsg =
  | { t: 'welcome'; token: string }
  | { t: 'queue'; count: number; max: number; startsIn: number }
  | {
      t: 'lobby';
      code: string;
      players: { name: string; district: number; appearance: Appearance; host: boolean }[];
      settings: LobbySettings;
      youHost: boolean;
    }
  | {
      t: 'start';
      mode: GameMode;
      seed: number;
      you: number;
      arcade: boolean;
      arena: ArenaSize;
      difficulty: Difficulty;
      roster: RosterEntry[];
      opened: number[];
      objs: [number, number, number][];
      time: number;
    }
  | { t: 'chat'; from: string; text: string; channel: 'lobby' | 'spectators' | 'system' }
  | { t: 'recap'; winner: number; stats: StatLine[] }
  | { t: 'error'; msg: string }
  | { t: 'left' };

// =============================================================================
//  Binaire
// =============================================================================
export const MSG_INPUT = 1;
export const MSG_SNAPSHOT = 2;

export class Writer {
  buf: ArrayBuffer;
  view: DataView;
  pos = 0;
  constructor(size = 1024) {
    this.buf = new ArrayBuffer(size);
    this.view = new DataView(this.buf);
  }
  private ensure(n: number) {
    if (this.pos + n <= this.buf.byteLength) return;
    let size = this.buf.byteLength * 2;
    while (size < this.pos + n) size *= 2;
    const nb = new ArrayBuffer(size);
    new Uint8Array(nb).set(new Uint8Array(this.buf, 0, this.pos));
    this.buf = nb;
    this.view = new DataView(nb);
  }
  u8(v: number) {
    this.ensure(1);
    this.view.setUint8(this.pos, v & 0xff);
    this.pos += 1;
  }
  i8(v: number) {
    this.ensure(1);
    this.view.setInt8(this.pos, Math.max(-128, Math.min(127, Math.round(v))));
    this.pos += 1;
  }
  u16(v: number) {
    this.ensure(2);
    this.view.setUint16(this.pos, Math.max(0, Math.min(65535, Math.round(v))));
    this.pos += 2;
  }
  i16(v: number) {
    this.ensure(2);
    this.view.setInt16(this.pos, Math.max(-32768, Math.min(32767, Math.round(v))));
    this.pos += 2;
  }
  u32(v: number) {
    this.ensure(4);
    this.view.setUint32(this.pos, v >>> 0);
    this.pos += 4;
  }
  f32(v: number) {
    this.ensure(4);
    this.view.setFloat32(this.pos, v);
    this.pos += 4;
  }
  bytes(b: Uint8Array) {
    this.ensure(b.length);
    new Uint8Array(this.buf, this.pos, b.length).set(b);
    this.pos += b.length;
  }
  finish(): ArrayBuffer {
    return this.buf.slice(0, this.pos);
  }
}

export class Reader {
  view: DataView;
  pos = 0;
  constructor(public buf: ArrayBuffer) {
    this.view = new DataView(buf);
  }
  u8() {
    return this.view.getUint8(this.pos++);
  }
  i8() {
    return this.view.getInt8(this.pos++);
  }
  u16() {
    const v = this.view.getUint16(this.pos);
    this.pos += 2;
    return v;
  }
  i16() {
    const v = this.view.getInt16(this.pos);
    this.pos += 2;
    return v;
  }
  u32() {
    const v = this.view.getUint32(this.pos);
    this.pos += 4;
    return v;
  }
  f32() {
    const v = this.view.getFloat32(this.pos);
    this.pos += 4;
    return v;
  }
  bytes(n: number) {
    const b = new Uint8Array(this.buf, this.pos, n);
    this.pos += n;
    return b;
  }
}

const Q = 8; // quantification des positions
const ANG = 32767 / Math.PI;
const enc = new TextEncoder();
const dec = new TextDecoder();

export function encodeInput(inp: Input): ArrayBuffer {
  const w = new Writer(16);
  w.u8(MSG_INPUT);
  w.u32(inp.seq);
  w.i8(Math.sign(inp.mx));
  w.i8(Math.sign(inp.my));
  w.i16(normAngle(inp.aim) * ANG);
  w.u16(inp.buttons);
  w.u8(inp.slot);
  return w.finish();
}

export function decodeInput(buf: ArrayBuffer): Input | null {
  if (buf.byteLength < 12) return null;
  const r = new Reader(buf);
  if (r.u8() !== MSG_INPUT) return null;
  return { seq: r.u32(), mx: r.i8(), my: r.i8(), aim: r.i16() / ANG, buttons: r.u16(), slot: Math.min(3, r.u8()) };
}

export function normAngle(a: number) {
  if (!Number.isFinite(a)) return 0;
  a = a % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// --- Snapshot ------------------------------------------------------------------

export interface SnapPrivate {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kbx: number;
  kby: number;
  stamina: number;
  staminaDelay: number;
  dodgeT: number;
  dodgeCd: number;
  dodgeDx: number;
  dodgeDy: number;
  lastSeq: number;
  hp: number;
  armor: number;
  energy: number;
  hydration: number;
  slot: number;
  arrows: number;
  inv: { id: number; n: number }[];
  action: number; // 0 aucune, 1 utilisation, 2 coffre
  actionProgress: number; // 0..1
  charge: number; // -1 si aucune
  status: number; // bits : 1 saigne, 2 empoisonné, 4 immobilisé, 8 caché, 16 nage
}

export const TF_HIDDEN = 1;
export const TF_FLASH = 2;
export const TF_SWIM = 4;
export const TF_DODGE = 8;
export const TF_CHARGE = 16;
export const TF_STUN = 32;
export const TF_USE = 64;
export const TF_BOT = 128;

export interface SnapTribute {
  id: number;
  x: number;
  y: number;
  aim: number;
  held: number;
  flags: number;
  anim: number; // genre d'animation (0..3)
  animT: number; // 0..1
  hp: number;
}
export interface SnapProjectile {
  id: number;
  item: number;
  x: number;
  y: number;
  angle: number;
}
export interface SnapMutt {
  id: number;
  x: number;
  y: number;
  aim: number;
  flash: boolean;
}
export interface SnapItem {
  id: number;
  item: number;
  n: number;
  x: number;
  y: number;
}
export interface SnapHazard {
  kind: number; // 0 feu, 1 brume
  x: number;
  y: number;
  dx: number;
  dy: number;
  len: number;
  left: number;
}

export interface Snapshot {
  tick: number;
  time: number;
  phase: number;
  alive: number;
  flags: number; // 1 blizzard, 2 éruptions, 4 spectateur, 8 réinitialiser les objets
  follow: number;
  me: SnapPrivate;
  tributes: SnapTribute[];
  projectiles: SnapProjectile[];
  mutts: SnapMutt[];
  itemsAdded: SnapItem[];
  itemsRemoved: number[];
  traps: { x: number; y: number; mine: boolean }[];
  smokes: { x: number; y: number; r: number; left: number }[];
  hazards: SnapHazard[];
  parachutes: { id: number; x: number; y: number; left: number }[];
  events: GameEvent[];
}

const pos = (w: Writer, v: number) => w.u16(v * Q);

export function encodeSnapshot(s: Snapshot): ArrayBuffer {
  const w = new Writer(512);
  w.u8(MSG_SNAPSHOT);
  w.u32(s.tick);
  w.f32(s.time);
  w.u8(s.phase);
  w.u8(s.alive);
  w.u8(s.flags);
  w.u8(s.follow);
  const m = s.me;
  w.f32(m.x);
  w.f32(m.y);
  w.f32(m.vx);
  w.f32(m.vy);
  w.f32(m.kbx);
  w.f32(m.kby);
  w.f32(m.stamina);
  w.u8(m.staminaDelay * 100);
  w.u8(Math.max(0, m.dodgeT) * 1000);
  w.u8(m.dodgeCd * 100);
  w.i8(m.dodgeDx * 127);
  w.i8(m.dodgeDy * 127);
  w.u32(m.lastSeq);
  w.u8(Math.ceil(Math.max(0, m.hp)));
  w.u8(Math.ceil(m.armor));
  w.u8(Math.ceil(m.energy));
  w.u8(Math.ceil(m.hydration));
  w.u8(m.slot);
  w.u8(m.arrows);
  for (let i = 0; i < 4; i++) {
    w.u8(m.inv[i]?.id ?? 0);
    w.u8(m.inv[i]?.n ?? 0);
  }
  w.u8(m.action);
  w.u8(m.actionProgress * 255);
  w.u8(m.charge < 0 ? 255 : Math.min(254, m.charge * 100));
  w.u8(m.status);

  w.u8(s.tributes.length);
  for (const t of s.tributes) {
    w.u8(t.id);
    pos(w, t.x);
    pos(w, t.y);
    w.u8(Math.round(((normAngle(t.aim) + Math.PI) / (Math.PI * 2)) * 255));
    w.u8(t.held);
    w.u8(t.flags);
    w.u8((t.anim << 5) | Math.min(31, Math.round(t.animT * 31)));
    w.u8(Math.ceil(Math.max(0, t.hp)));
  }
  w.u8(s.projectiles.length);
  for (const p of s.projectiles) {
    w.u16(p.id);
    w.u8(p.item);
    pos(w, p.x);
    pos(w, p.y);
    w.u8(Math.round(((normAngle(p.angle) + Math.PI) / (Math.PI * 2)) * 255));
  }
  w.u8(s.mutts.length);
  for (const mu of s.mutts) {
    w.u16(mu.id & 0xffff);
    pos(w, mu.x);
    pos(w, mu.y);
    w.u8(Math.round(((normAngle(mu.aim) + Math.PI) / (Math.PI * 2)) * 255));
    w.u8(mu.flash ? 1 : 0);
  }
  w.u16(s.itemsAdded.length);
  for (const it of s.itemsAdded) {
    w.u32(it.id);
    w.u8(it.item);
    w.u8(it.n);
    pos(w, it.x);
    pos(w, it.y);
  }
  w.u16(s.itemsRemoved.length);
  for (const id of s.itemsRemoved) w.u32(id);
  w.u8(s.traps.length);
  for (const t of s.traps) {
    pos(w, t.x);
    pos(w, t.y);
    w.u8(t.mine ? 1 : 0);
  }
  w.u8(s.smokes.length);
  for (const sm of s.smokes) {
    pos(w, sm.x);
    pos(w, sm.y);
    w.u8(sm.r / 2);
    w.u8(sm.left * 10);
  }
  w.u8(s.hazards.length);
  for (const h of s.hazards) {
    w.u8(h.kind);
    pos(w, h.x);
    pos(w, h.y);
    w.i8(h.dx * 127);
    w.i8(h.dy * 127);
    w.u16(h.len);
    w.u8(Math.min(255, h.left));
  }
  w.u8(s.parachutes.length);
  for (const p of s.parachutes) {
    w.u16(p.id & 0xffff);
    pos(w, p.x);
    pos(w, p.y);
    w.u8(p.left * 50);
  }
  if (s.events.length) {
    const b = enc.encode(JSON.stringify(s.events));
    w.u32(b.length);
    w.bytes(b);
  } else w.u32(0);
  return w.finish();
}

const rpos = (r: Reader) => r.u16() / Q;
const rang = (r: Reader) => (r.u8() / 255) * Math.PI * 2 - Math.PI;

export function decodeSnapshot(buf: ArrayBuffer): Snapshot {
  const r = new Reader(buf);
  r.u8();
  const s = {} as Snapshot;
  s.tick = r.u32();
  s.time = r.f32();
  s.phase = r.u8();
  s.alive = r.u8();
  s.flags = r.u8();
  s.follow = r.u8();
  const m = {} as SnapPrivate;
  m.x = r.f32();
  m.y = r.f32();
  m.vx = r.f32();
  m.vy = r.f32();
  m.kbx = r.f32();
  m.kby = r.f32();
  m.stamina = r.f32();
  m.staminaDelay = r.u8() / 100;
  m.dodgeT = r.u8() / 1000;
  m.dodgeCd = r.u8() / 100;
  m.dodgeDx = r.i8() / 127;
  m.dodgeDy = r.i8() / 127;
  m.lastSeq = r.u32();
  m.hp = r.u8();
  m.armor = r.u8();
  m.energy = r.u8();
  m.hydration = r.u8();
  m.slot = r.u8();
  m.arrows = r.u8();
  m.inv = [];
  for (let i = 0; i < 4; i++) m.inv.push({ id: r.u8(), n: r.u8() });
  m.action = r.u8();
  m.actionProgress = r.u8() / 255;
  const ch = r.u8();
  m.charge = ch === 255 ? -1 : ch / 100;
  m.status = r.u8();
  s.me = m;
  s.tributes = [];
  for (let n = r.u8(), i = 0; i < n; i++) {
    const id = r.u8();
    const x = rpos(r);
    const y = rpos(r);
    const aim = rang(r);
    const held = r.u8();
    const flags = r.u8();
    const a = r.u8();
    s.tributes.push({ id, x, y, aim, held, flags, anim: a >> 5, animT: (a & 31) / 31, hp: r.u8() });
  }
  s.projectiles = [];
  for (let n = r.u8(), i = 0; i < n; i++)
    s.projectiles.push({ id: r.u16(), item: r.u8(), x: rpos(r), y: rpos(r), angle: rang(r) });
  s.mutts = [];
  for (let n = r.u8(), i = 0; i < n; i++) s.mutts.push({ id: r.u16(), x: rpos(r), y: rpos(r), aim: rang(r), flash: r.u8() === 1 });
  s.itemsAdded = [];
  for (let n = r.u16(), i = 0; i < n; i++) s.itemsAdded.push({ id: r.u32(), item: r.u8(), n: r.u8(), x: rpos(r), y: rpos(r) });
  s.itemsRemoved = [];
  for (let n = r.u16(), i = 0; i < n; i++) s.itemsRemoved.push(r.u32());
  s.traps = [];
  for (let n = r.u8(), i = 0; i < n; i++) s.traps.push({ x: rpos(r), y: rpos(r), mine: r.u8() === 1 });
  s.smokes = [];
  for (let n = r.u8(), i = 0; i < n; i++) s.smokes.push({ x: rpos(r), y: rpos(r), r: r.u8() * 2, left: r.u8() / 10 });
  s.hazards = [];
  for (let n = r.u8(), i = 0; i < n; i++)
    s.hazards.push({ kind: r.u8(), x: rpos(r), y: rpos(r), dx: r.i8() / 127, dy: r.i8() / 127, len: r.u16(), left: r.u8() });
  s.parachutes = [];
  for (let n = r.u8(), i = 0; i < n; i++) s.parachutes.push({ id: r.u16(), x: rpos(r), y: rpos(r), left: r.u8() / 50 });
  const len = r.u32();
  s.events = len ? JSON.parse(dec.decode(r.bytes(len))) : [];
  return s;
}

export function msgType(data: ArrayBuffer): number {
  return new DataView(data).getUint8(0);
}
