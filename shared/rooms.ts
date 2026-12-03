// Salons : Partie Rapide (matchmaking) et Salons Privés (code à 5 lettres).
// Sans dépendance Node ni DOM : tourne sur le serveur ET dans le navigateur de l'hôte d'un salon pair à pair.
import { MatchHost, tickStats } from './host';
import { ARENA_SIZES, WEAPON_SKIN_COUNT, CONFIG, DIFFICULTIES, MAX_TRIBUTES, TICK_RATE, arenaForCount } from './config';
import type { ClientMsg, LobbySettings, Profile, ServerMsg, StatLine } from './protocol';

function randomHex(bytes: number): string {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface LeaderEntry {
  name: string;
  district: number;
  matches: number;
  wins: number;
  kills: number;
  best: number;
  at: number;
}
import { decodeInput } from './protocol';
import { makeBotSetups } from './sim/setup';
import { randomSeed } from './rng';
import { sanitizeName } from './names';
import type { PlayerSetup } from './sim/types';

export interface Conn {
  send(data: string | ArrayBuffer): void;
  close(): void;
}

export class Session {
  id = randomHex(6);
  token = randomHex(12);
  profile: Profile | null = null;
  room: Room | null = null;
  tribute = -1;
  connected = true;
  chatTimes: number[] = [];
  inputCount = 0;
  inputWindow = 0;
  constructor(public conn: Conn) {}
  send(msg: ServerMsg) {
    if (this.connected) this.conn.send(JSON.stringify(msg));
  }
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export class Room {
  players: Session[] = [];
  host: MatchHost | null = null;
  hostSession: Session | null = null;
  settings: LobbySettings = { bots: 11, difficulty: 'easy', arcade: false, arena: 'auto' };
  queueStart = 0;
  private loop: ReturnType<typeof setTimeout> | null = null;
  constructor(
    public manager: RoomManager,
    public mode: 'quick' | 'private',
    public code: string,
  ) {}

  get inMatch() {
    return !!this.host && !this.host.finished;
  }

  add(s: Session) {
    if (this.players.length >= MAX_TRIBUTES) return false;
    if (this.inMatch) return false;
    s.room = this;
    s.tribute = -1;
    this.players.push(s);
    if (this.mode === 'private' && !this.hostSession) this.hostSession = s;
    if (this.mode === 'quick' && this.players.length === 1) this.queueStart = Date.now();
    this.broadcastLobby();
    if (this.mode === 'quick' && this.players.length >= MAX_TRIBUTES) this.start();
    return true;
  }

  remove(s: Session) {
    const i = this.players.indexOf(s);
    if (i >= 0) this.players.splice(i, 1);
    if (this.host) this.host.removeClient(s.id);
    s.room = null;
    if (this.hostSession === s) this.hostSession = this.players[0] ?? null;
    if (!this.inMatch) this.broadcastLobby();
    if (this.players.length === 0 && (!this.inMatch || this.players.every((p) => !p.connected))) this.manager.dispose(this);
  }

  broadcastLobby() {
    if (this.inMatch) return;
    for (const p of this.players) {
      if (this.mode === 'quick') {
        const left = Math.max(0, CONFIG.net.quickMatchWait - (Date.now() - this.queueStart) / 1000);
        p.send({ t: 'queue', count: this.players.length, max: MAX_TRIBUTES, startsIn: Math.ceil(left) });
      } else {
        p.send({
          t: 'lobby', code: this.code, settings: this.settings, youHost: p === this.hostSession,
          players: this.players.map((q) => ({
            name: q.profile!.name, district: q.profile!.district, appearance: q.profile!.appearance, host: q === this.hostSession,
          })),
        });
      }
    }
  }

  tickQueue() {
    if (this.mode !== 'quick' || this.inMatch || this.players.length === 0) return;
    const waited = (Date.now() - this.queueStart) / 1000;
    if (waited >= CONFIG.net.quickMatchWait) this.start();
    else this.broadcastLobby();
  }

  start() {
    if (this.inMatch || this.players.length === 0) return;
    const seed = randomSeed();
    const humans: PlayerSetup[] = [];
    const used = new Set<number>();
    for (const p of this.players) {
      let d = p.profile!.district;
      if (used.has(d)) d = [...Array(12).keys()].find((k) => !used.has(k)) ?? d;
      used.add(d);
      humans.push({ name: p.profile!.name, district: d, appearance: p.profile!.appearance, isBot: false, skins: p.profile!.skins });
    }
    let total = MAX_TRIBUTES;
    if (this.mode === 'private') total = Math.max(2, Math.min(MAX_TRIBUTES, humans.length + this.settings.bots));
    const setups = makeBotSetups(seed, total, humans);
    const settings =
      this.mode === 'private'
        ? {
            seed, arcade: this.settings.arcade, difficulty: this.settings.difficulty,
            arena: this.settings.arena === 'auto' ? arenaForCount(total) : this.settings.arena,
          }
        : { seed, arcade: false, difficulty: 'normal' as const };
    this.host = new MatchHost(this.mode, settings, setups);
    this.players.forEach((p, i) => {
      p.tribute = i;
      this.host!.addClient(p.id, i, (d) => p.connected && p.conn.send(d));
    });
    this.manager.log(`Partie lancée (${this.mode} ${this.code}) : ${humans.length} humain(s), ${total - humans.length} bot(s)`);
    this.runLoop();
  }

  private runLoop() {
    const stepMs = 1000 / TICK_RATE;
    let next = performance.now();
    const tick = () => {
      if (!this.host) return;
      const now = performance.now();
      let n = 0;
      while (now >= next && n < 4) {
        this.host.step();
        next += stepMs;
        n++;
      }
      if (now - next > 500) next = now; // trop de retard : on rattrape d'un coup
      if (this.host.finished) {
        this.endMatch();
        return;
      }
      if (this.players.length > 0 && this.players.every((p) => !p.connected) && this.host.game.time > 30) {
        // plus personne : on arrête
        this.endMatch();
        this.manager.dispose(this);
        return;
      }
      this.loop = setTimeout(tick, Math.max(1, next - performance.now()));
    };
    this.loop = setTimeout(tick, 0);
  }

  private endMatch() {
    if (this.loop) clearTimeout(this.loop);
    this.loop = null;
    const host = this.host;
    if (host) this.manager.recordTick(host.maxTickMs);
    // classement de session : uniquement les parties allées jusqu'au bout
    if (host?.finished) {
      const stats = host.game.stats();
      for (const p of this.players) {
        const line = stats.find((l) => l.id === p.tribute);
        if (line && p.profile) this.manager.recordResult(p.token, p.profile.name, p.profile.district, line);
      }
    }
    // retirer les déconnectés
    for (const p of this.players.slice()) if (!p.connected) this.remove(p);
    for (const p of this.players) p.tribute = -1;
    if (this.mode === 'quick') {
      // le salon rapide se dissout : les joueurs reviennent au menu
      for (const p of this.players) p.room = null;
      this.players = [];
      this.manager.dispose(this);
    } else {
      this.host = null;
      this.broadcastLobby();
    }
  }

  dispose() {
    if (this.loop) clearTimeout(this.loop);
    this.loop = null;
    this.host = null;
  }

  chat(s: Session, text: string) {
    // eslint-disable-next-line no-control-regex
    const clean = String(text).replace(/[\u0000-\u001f]/g, '').trim().slice(0, CONFIG.net.chatMaxLength);
    if (!clean) return;
    const now = Date.now();
    s.chatTimes = s.chatTimes.filter((t) => now - t < 8000);
    if (s.chatTimes.length >= CONFIG.net.chatBurst) {
      s.send({ t: 'chat', from: '', text: 'Doucement ! Attendez un peu avant de reparler.', channel: 'system' });
      return;
    }
    s.chatTimes.push(now);
    const from = s.profile?.name ?? '?';
    if (!this.inMatch) {
      for (const p of this.players) p.send({ t: 'chat', from, text: clean, channel: 'lobby' });
      return;
    }
    // en partie : uniquement entre spectateurs (Tributs morts)
    const g = this.host!.game;
    const me = g.tributes[s.tribute];
    if (me && me.alive && g.phase !== 'ended') {
      s.send({ t: 'chat', from: '', text: 'Les Tributs vivants ne peuvent pas parler.', channel: 'system' });
      return;
    }
    for (const p of this.players) {
      const t = g.tributes[p.tribute];
      if (!t || !t.alive || g.phase === 'ended') p.send({ t: 'chat', from, text: clean, channel: 'spectators' });
    }
  }
}

export class RoomManager {
  rooms = new Map<string, Room>();
  sessions = new Map<string, Session>(); // par jeton
  quick: Room | null = null;
  worstTick = 0;
  private timer: ReturnType<typeof setInterval>;
  constructor(public log: (m: string) => void = console.log) {
    this.timer = setInterval(() => {
      for (const r of this.rooms.values()) r.tickQueue();
      // nettoyage des sessions déconnectées depuis longtemps
      const now = Date.now();
      for (const [tok, s] of this.sessions)
        if (!s.connected && now - ((s as any).disconnectedAt ?? now) > CONFIG.match.reconnectTokenTtl * 1000 + 5000) {
          if (s.room) s.room.remove(s);
          this.sessions.delete(tok);
        }
    }, 1000);
  }
  stop() {
    clearInterval(this.timer);
    for (const r of this.rooms.values()) r.dispose();
  }

  /** Classement de la session du serveur (en mémoire, par jeton de joueur). */
  board = new Map<string, LeaderEntry>();
  recordResult(token: string, name: string, district: number, line: StatLine) {
    let e = this.board.get(token);
    if (!e) {
      e = { name, district, matches: 0, wins: 0, kills: 0, best: 99, at: 0 };
      this.board.set(token, e);
    }
    e.name = name;
    e.district = district;
    e.matches++;
    e.kills += line.kills;
    if (line.placement === 1) e.wins++;
    e.best = Math.min(e.best, line.placement);
    e.at = Date.now();
    if (this.board.size > 500) {
      const oldest = [...this.board.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      this.board.delete(oldest[0]);
    }
  }
  leaderboard(limit = 10): Omit<LeaderEntry, 'at'>[] {
    return [...this.board.values()]
      .sort((a, b) => b.wins - a.wins || b.kills - a.kills || a.best - b.best || b.matches - a.matches)
      .slice(0, limit)
      .map(({ at: _at, ...rest }) => rest);
  }

  recordTick(ms: number) {
    this.worstTick = Math.max(this.worstTick, ms);
  }

  /** Code imposé pour le prochain salon privé (salon pair à pair : le code de mise en relation). */
  fixedCode: string | null = null;

  newCode(): string {
    if (this.fixedCode && !this.rooms.has(this.fixedCode)) return this.fixedCode;
    for (;;) {
      let c = '';
      for (let i = 0; i < 5; i++) c += LETTERS[Math.floor(Math.random() * LETTERS.length)];
      if (!this.rooms.has(c)) return c;
    }
  }

  dispose(r: Room) {
    r.dispose();
    this.rooms.delete(r.code);
    if (this.quick === r) this.quick = null;
  }

  stats() {
    let players = 0;
    let matches = 0;
    let worst = this.worstTick;
    let avgSum = 0;
    let p99 = 0;
    for (const r of this.rooms.values()) {
      players += r.players.filter((p) => p.connected).length;
      if (r.inMatch && r.host) {
        matches++;
        const ts = tickStats(r.host);
        avgSum += ts.avg;
        p99 = Math.max(p99, ts.p99);
        worst = Math.max(worst, r.host.maxTickMs);
      }
    }
    const r2 = (v: number) => Number(v.toFixed(3));
    return { rooms: this.rooms.size, matches, players, avgTickMs: r2(matches ? avgSum / matches : 0), p99TickMs: r2(p99), worstTickMs: r2(worst) };
  }

  connect(conn: Conn): Session {
    return new Session(conn);
  }

  disconnect(s: Session) {
    s.connected = false;
    (s as any).disconnectedAt = Date.now();
    const r = s.room;
    if (!r) {
      this.sessions.delete(s.token);
      return;
    }
    if (r.inMatch) {
      r.host!.dropClient(s.id);
    } else r.remove(s);
  }

  handleBinary(s: Session, data: ArrayBuffer) {
    const r = s.room;
    if (!r || !r.host || s.tribute < 0) return;
    // limite de débit : 40 entrées/s
    const now = Date.now();
    if (now - s.inputWindow > 1000) {
      s.inputWindow = now;
      s.inputCount = 0;
    }
    if (++s.inputCount > 40) return;
    const inp = decodeInput(data);
    if (inp) r.host.onInput(s.id, inp);
  }

  handle(s: Session, msg: ClientMsg) {
    switch (msg.t) {
      case 'hello': {
        s.profile = cleanProfile(msg.profile);
        // reconnexion ?
        if (msg.token) {
          const old = this.sessions.get(msg.token);
          if (old && !old.connected && old.room && old.room.inMatch && old.tribute >= 0) {
            const room = old.room;
            this.sessions.delete(old.token);
            const idx = room.players.indexOf(old);
            s.room = room;
            s.tribute = old.tribute;
            s.token = old.token;
            if (idx >= 0) room.players[idx] = s;
            room.host!.removeClient(old.id);
            this.sessions.set(s.token, s);
            s.send({ t: 'welcome', token: s.token });
            room.host!.addClient(s.id, s.tribute, (d) => s.connected && s.conn.send(d));
            this.log(`Reconnexion de ${s.profile.name} (${room.code})`);
            return;
          }
        }
        this.sessions.set(s.token, s);
        s.send({ t: 'welcome', token: s.token });
        return;
      }
      case 'profile':
        s.profile = cleanProfile(msg.profile);
        s.room?.broadcastLobby();
        return;
      case 'quick': {
        if (!s.profile || s.room) return;
        if (!this.quick || this.quick.inMatch || this.quick.players.length >= MAX_TRIBUTES) {
          this.quick = new Room(this, 'quick', 'Q' + this.newCode().slice(1));
          this.rooms.set(this.quick.code, this.quick);
        }
        this.quick.add(s);
        return;
      }
      case 'host': {
        if (!s.profile || s.room) return;
        const r = new Room(this, 'private', this.newCode());
        this.rooms.set(r.code, r);
        r.add(s);
        return;
      }
      case 'join': {
        if (!s.profile || s.room) return;
        const code = String(msg.code ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
        const r = this.rooms.get(code);
        if (!r || r.mode !== 'private') return s.send({ t: 'error', msg: 'Salon introuvable.' });
        if (r.inMatch) return s.send({ t: 'error', msg: 'Une partie est déjà en cours dans ce salon.' });
        if (!r.add(s)) s.send({ t: 'error', msg: 'Le salon est complet.' });
        return;
      }
      case 'settings': {
        const r = s.room;
        if (!r || r.mode !== 'private' || r.hostSession !== s || r.inMatch) return;
        const st = msg.settings;
        r.settings = {
          bots: Math.max(0, Math.min(11, Math.floor(Number(st.bots) || 0))),
          difficulty: DIFFICULTIES.includes(st.difficulty) ? st.difficulty : 'normal',
          arcade: !!st.arcade,
          arena: st.arena === 'auto' || ARENA_SIZES.includes(st.arena) ? st.arena : 'auto',
        };
        r.broadcastLobby();
        return;
      }
      case 'start': {
        const r = s.room;
        if (!r || r.mode !== 'private' || r.hostSession !== s || r.inMatch) return;
        r.start();
        return;
      }
      case 'chat':
        s.room?.chat(s, msg.text);
        return;
      case 'sponsor':
        s.room?.host?.onSponsor(s.id, Number(msg.target));
        return;
      case 'spectate':
        if (s.room?.host) s.room.host.onSpectate(s.id, Number(msg.target));
        return;
      case 'leave': {
        const r = s.room;
        if (!r) return;
        r.remove(s);
        s.tribute = -1;
        s.send({ t: 'left' });
        return;
      }
    }
  }
}

function cleanProfile(p: any): Profile {
  const a = p?.appearance ?? {};
  const n = (v: any, max: number) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
  return {
    name: sanitizeName(p?.name),
    district: n(p?.district, 11),
    appearance: {
      hair: n(a.hair, 7), hairColor: n(a.hairColor, 7), skin: n(a.skin, 5), eyes: n(a.eyes, 4),
      outfit: n(a.outfit, 5), accessory: n(a.accessory, 7),
    },
    skins: Array.isArray(p?.skins) ? p.skins.slice(0, 32).map((v: any) => n(v, WEAPON_SKIN_COUNT - 1)) : undefined,
  };
}
