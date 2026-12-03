// IA des bots : profils Rusher / Flanker / Scavenger, machine à états, A*, perception limitée.
import { CONFIG, TILE, MAP_TILES, type Difficulty } from '../config';
import { I, ITEMS, weaponScore, isThrowable, QUIVER_MAX } from '../items';
import { Rng } from '../rng';
import { G, GROUND, OBJECT } from '../tiles';
import { lineClear, tileIndex } from '../map';
import { Pathfinder } from './pathfind';
import { zoneAt, nightAt, ventState } from './world';
import { heldItem, hasBow, findSlot } from './inventory';
import {
  B_ALT_EDGE, B_ATTACK, B_ATTACK_EDGE, B_DODGE, B_INTERACT, B_SPRINT, emptyInput,
  type BotProfile, type GroundItem, type Input, type Mutt, type Tribute,
} from './types';
import type { Game } from './game';

const BC = CONFIG.bots;
const N = MAP_TILES;

export type BotState = 'loot' | 'hunt' | 'fight' | 'flee' | 'heal' | 'zone' | 'hide';

interface Shared {
  pf: Pathfinder;
  tick: number;
  paths: number;
  water: number[];
}
const SHARED = new WeakMap<Game, Shared>();
function shared(game: Game): Shared {
  let s = SHARED.get(game);
  if (!s) {
    const water: number[] = [];
    const m = game.map;
    for (let y = 2; y < N - 2; y += 2)
      for (let x = 2; x < N - 2; x += 2) {
        const i = y * N + x;
        if (GROUND[m.ground[i]].fresh && !GROUND[m.ground[i]].water) water.push(i);
      }
    s = { pf: new Pathfinder(m), tick: -1, paths: 0, water };
    SHARED.set(game, s);
  }
  return s;
}

/** À appeler quand un objet de la carte change (arbre abattu…). */
export function notifyTileChanged(game: Game, i: number) {
  SHARED.get(game)?.pf.updateTile(i);
}

const PROFILE_NAMES: BotProfile[] = ['rusher', 'flanker', 'scavenger'];
export function profileFor(i: number): BotProfile {
  return PROFILE_NAMES[i % 3];
}

export class BotBrain {
  state: BotState = 'loot';
  private rng: Rng;
  private diff: { aimError: number; reaction: number; caution: number; dmgVsHuman: number };
  private target = -1;
  private targetMutt = -1;
  private spottedAt = 0;
  private lastSeen: { x: number; y: number; t: number } | null = null;
  private goal: { x: number; y: number } | null = null;
  private goalItem = -1;
  private goalChest = -1;
  private path: number[] = [];
  private pathIdx = 0;
  private pathGoal = -1;
  private pathTime = -99;
  private nextDecision = 0;
  private strafe = 1;
  private strafeT = 0;
  private stuckT = 0;
  private lastPos = { x: 0, y: 0, t: 0 };
  private jitterUntil = 0;
  private jitter = { x: 0, y: 0 };
  private aimNoise = 0;
  private chargeGoal = 0.6;
  private wantInteract = false;
  private interactCd = 0;
  private wantUse = false;
  private wantSlot = 0;
  private wantThrow = false;
  private sprint = false;
  private hideSpot: { x: number; y: number } | null = null;
  private exploreGoal: { x: number; y: number } | null = null;
  private lastAttacker = -1;
  private flankSide: number;
  private dodgeCd = 0;

  constructor(
    public id: number,
    public profile: BotProfile,
    difficulty: Difficulty,
    seed: number,
  ) {
    this.rng = new Rng(seed);
    this.diff = BC.difficulty[difficulty] ?? BC.difficulty.normal;
    this.flankSide = this.rng.chance(0.5) ? 1 : -1;
    this.nextDecision = this.rng.range(0, BC.decisionInterval);
  }

  think(game: Game, t: Tribute): Input {
    const inp = emptyInput();
    inp.slot = t.slot;
    inp.aim = t.aim;
    if (game.phase === 'pedestal') {
      inp.aim = Math.atan2(game.map.cy - t.y, game.map.cx - t.x);
      return inp;
    }
    if (game.phase !== 'play') return inp;
    const sh = shared(game);
    if (sh.tick !== game.tick) {
      sh.tick = game.tick;
      sh.paths = 0;
    }
    const now = game.time;
    this.interactCd = Math.max(0, this.interactCd - 0.05);
    this.dodgeCd = Math.max(0, this.dodgeCd - 0.05);

    // --- Perception ---
    const vr = game.viewRadius(t.x, t.y, BC.viewRange);
    let enemy: Tribute | null = null;
    let enemyD = Infinity;
    if (t.lastHitBy >= 0 && now - t.lastHitTime < 3) this.lastAttacker = t.lastHitBy;
    // ouverture : on ne voit comme ennemis que son agresseur (et, pour un fonceur armé, qui est au contact)
    const opening = game.playTime < BC.openingGrace;
    const armed = opening && t.inv.some((s) => weaponScore(s.id) > weaponScore(I.FISTS));
    for (const o of game.tributes) {
      if (!o.alive || o.id === t.id) continue;
      if (!game.canSee(t.x, t.y, vr, o)) continue;
      const d = Math.hypot(o.x - t.x, o.y - t.y);
      if (opening && o.id !== this.lastAttacker && !(this.profile === 'rusher' && armed && d < 2.5 * TILE)) continue;
      let score = d;
      if (this.profile === 'rusher') score = d * 0.8;
      if (o.id === this.target) score *= 0.6;
      if (o.id === this.lastAttacker) score *= 0.5;
      if (this.profile === 'flanker') score *= 0.6 + o.hp / 250;
      if (score < enemyD) {
        enemyD = score;
        enemy = o;
      }
    }
    let mutt: Mutt | null = null;
    for (const m of game.mutts) {
      const d = Math.hypot(m.x - t.x, m.y - t.y);
      if (d < 6 * TILE && (!mutt || d < Math.hypot(mutt.x - t.x, mutt.y - t.y))) mutt = m;
    }
    if (enemy) {
      if (this.target !== enemy.id) {
        this.target = enemy.id;
        this.spottedAt = now;
      }
      this.lastSeen = { x: enemy.x, y: enemy.y, t: now };
    } else if (this.lastSeen && now - this.lastSeen.t > 6) {
      this.target = -1;
      this.lastSeen = null;
    }

    // --- Décision (périodique) ---
    if (now >= this.nextDecision) {
      this.nextDecision = now + BC.decisionInterval + this.rng.range(0, 0.1);
      this.decide(game, t, enemy, mutt);
    }

    // --- Exécution ---
    let mx = 0;
    let my = 0;
    this.sprint = false;
    let attack = false;
    let aimAt: { x: number; y: number; vx: number; vy: number } | null = null;
    const zone = zoneAt(game.playTime, game.map.arena);
    const dCenter = Math.hypot(t.x - game.map.cx, t.y - game.map.cy);

    // dangers immédiats : éruptions, murs de feu, brume toxique
    const danger = this.dangerVector(game, t);

    switch (this.state) {
      case 'fight': {
        const tgt = this.targetMutt >= 0 ? game.mutts.find((m) => m.id === this.targetMutt) : enemy;
        if (!tgt) {
          this.state = 'hunt';
          break;
        }
        const tvx = 'vx' in tgt ? tgt.vx : 0;
        const tvy = 'vy' in tgt ? tgt.vy : 0;
        aimAt = { x: tgt.x, y: tgt.y, vx: tvx, vy: tvy };
        const d = Math.hypot(tgt.x - t.x, tgt.y - t.y);
        const w = this.chooseWeapon(t, d);
        this.wantSlot = w.slot;
        const def = ITEMS[w.item];
        const ranged = w.item === I.BOW || w.item === I.SLING || w.throwIt;
        let desired: number;
        if (ranged) desired = w.item === I.BOW ? 7 * TILE : 5 * TILE;
        else desired = (def.range ?? TILE) * 0.75 + 4;
        // approche / recul + strafe
        const ux = (tgt.x - t.x) / (d || 1);
        const uy = (tgt.y - t.y) / (d || 1);
        this.strafeT -= 0.05;
        if (this.strafeT <= 0) {
          this.strafe = this.rng.chance(0.5) ? 1 : -1;
          this.strafeT = this.rng.range(0.5, 1.4);
        }
        let ax = 0;
        let ay = 0;
        if (d > desired + 4) {
          ax = ux;
          ay = uy;
          if (this.profile === 'flanker' && d > 3 * TILE) {
            ax += -uy * this.flankSide * 0.8;
            ay += ux * this.flankSide * 0.8;
          }
        } else if (d < desired - 10 && ranged) {
          ax = -ux;
          ay = -uy;
        }
        const strafeK = ranged ? 0.8 : d < desired + 8 ? 0.6 : 0.2;
        ax += -uy * this.strafe * strafeK;
        ay += ux * this.strafe * strafeK;
        if (d > 5 * TILE && !lineClear(game.map, t.x, t.y, tgt.x, tgt.y)) {
          this.moveTo(game, t, tgt.x, tgt.y);
          const v = this.followPath(game, t);
          ax = v.x;
          ay = v.y;
        }
        mx = ax;
        my = ay;
        const ready = now - this.spottedAt > this.diff.reaction;
        if (ready && t.slot === w.slot) {
          if (w.item === I.BOW) {
            if (t.chargeT < 0 || t.chargeT < this.chargeGoal) attack = true;
            else {
              attack = false;
              this.chargeGoal = this.rng.range(0.45, 1.0);
              this.aimNoise = this.rng.range(-1, 1) * this.diff.aimError;
            }
          } else if (w.throwIt) {
            if (d < (def.throwRange ?? 8 * TILE) * 0.85 && t.atkCd <= 0) {
              this.wantThrow = true;
              this.aimNoise = this.rng.range(-1, 1) * this.diff.aimError;
            }
          } else if (ranged) {
            attack = d < (def.range ?? 8 * TILE) * 0.9;
            if (t.atkCd <= 0.05) this.aimNoise = this.rng.range(-1, 1) * this.diff.aimError;
          } else {
            attack = d < (def.range ?? TILE) + 10;
            if (t.atkCd <= 0.05) this.aimNoise = this.rng.range(-0.5, 0.5) * this.diff.aimError;
          }
        }
        // esquive réactive
        if (this.dodgeCd <= 0 && 'chargeT' in tgt && (tgt as Tribute).chargeT > 0.3 && d < 10 * TILE) {
          if (this.rng.chance(0.15 * (1 - this.diff.aimError * 2))) {
            inp.buttons |= B_DODGE;
            this.dodgeCd = 2.5;
            mx = -uy * this.strafe;
            my = ux * this.strafe;
          }
        }
        break;
      }
      case 'flee': {
        const from = enemy ?? (this.lastSeen ? this.lastSeen : null);
        if (from) {
          let fx = t.x - from.x;
          let fy = t.y - from.y;
          // rester dans la zone
          const towardC = { x: game.map.cx - t.x, y: game.map.cy - t.y };
          const lc = Math.hypot(towardC.x, towardC.y) || 1;
          if (dCenter > zone.r * 0.7) {
            fx += (towardC.x / lc) * 60;
            fy += (towardC.y / lc) * 60;
          }
          const l = Math.hypot(fx, fy) || 1;
          const gx = t.x + (fx / l) * 6 * TILE;
          const gy = t.y + (fy / l) * 6 * TILE;
          this.moveTo(game, t, gx, gy);
          const v = this.followPath(game, t);
          mx = v.x;
          my = v.y;
          this.sprint = true;
          if (enemy && Math.hypot(enemy.x - t.x, enemy.y - t.y) < 3 * TILE) {
            const fh = findSlot(t, I.FOGHORN);
            if (fh >= 0) {
              this.wantSlot = fh;
              this.wantUse = true;
            } else {
              // acculé : se défendre
              aimAt = { x: enemy.x, y: enemy.y, vx: enemy.vx, vy: enemy.vy };
              this.wantSlot = this.chooseWeapon(t, Math.hypot(enemy.x - t.x, enemy.y - t.y)).slot;
              attack = true;
            }
          }
        }
        break;
      }
      case 'heal': {
        const hs = this.healSlot(t);
        if (hs >= 0) {
          this.wantSlot = hs;
          if (t.slot === hs && !t.action) this.wantUse = true;
        }
        break;
      }
      case 'hide': {
        if (this.hideSpot) {
          const d = Math.hypot(this.hideSpot.x - t.x, this.hideSpot.y - t.y);
          if (d > 5) {
            this.moveTo(game, t, this.hideSpot.x, this.hideSpot.y);
            const v = this.followPath(game, t);
            mx = v.x;
            my = v.y;
          }
        }
        break;
      }
      default: {
        if (this.goal) {
          this.moveTo(game, t, this.goal.x, this.goal.y);
          const v = this.followPath(game, t);
          mx = v.x;
          my = v.y;
          const d = Math.hypot(this.goal.x - t.x, this.goal.y - t.y);
          if (this.state === 'zone' || (this.profile === 'rusher' && game.playTime < 15)) this.sprint = true;
          if (this.goalItem >= 0 && d < CONFIG.tribute.pickupRange - 4 && this.interactCd <= 0) {
            this.prepareSlotForPickup(game, t);
            this.wantInteract = true;
          }
          if (this.goalChest >= 0 && d < CONFIG.tribute.interactRange - 6) {
            mx = 0;
            my = 0;
            if (!t.action && this.interactCd <= 0) this.wantInteract = true;
          }
        }
        // se nourrir / boire en chemin
        this.maintain(t);
      }
    }

    if (danger) {
      mx = danger.x;
      my = danger.y;
      this.sprint = true;
    }
    // hors zone : priorité absolue
    if (dCenter > zone.r - 6 && this.state !== 'zone' && game.playTime > 5) {
      const l = dCenter || 1;
      if (!enemy || enemyD > 3 * TILE) {
        this.moveTo(game, t, game.map.cx, game.map.cy);
        const v = this.followPath(game, t);
        mx = v.x || (game.map.cx - t.x) / l;
        my = v.y || (game.map.cy - t.y) / l;
        this.sprint = true;
      }
    }

    // anti-blocage
    if (now - this.lastPos.t > 1) {
      const moved = Math.hypot(t.x - this.lastPos.x, t.y - this.lastPos.y);
      if (moved < 4 && (mx !== 0 || my !== 0)) this.stuckT++;
      else this.stuckT = 0;
      if (this.stuckT >= 2) {
        this.path = [];
        this.pathTime = -99;
        this.jitterUntil = now + 0.6;
        const a = this.rng.next() * Math.PI * 2;
        this.jitter = { x: Math.cos(a), y: Math.sin(a) };
        this.stuckT = 0;
        this.goalChest = -1;
        if (this.goalItem >= 0) this.goalItem = -1;
        this.exploreGoal = null;
      }
      this.lastPos = { x: t.x, y: t.y, t: now };
    }
    if (now < this.jitterUntil) {
      mx = this.jitter.x;
      my = this.jitter.y;
    }

    // visée
    if (aimAt) {
      const held = heldItem(t);
      const speed =
        held === I.BOW ? ITEMS[I.BOW].projSpeed! : held === I.SLING ? ITEMS[I.SLING].projSpeed! : this.wantThrow ? 300 : 0;
      let ax = aimAt.x;
      let ay = aimAt.y;
      if (speed > 0) {
        const tt = Math.hypot(ax - t.x, ay - t.y) / speed;
        ax += aimAt.vx * tt * (1 - this.diff.aimError);
        ay += aimAt.vy * tt * (1 - this.diff.aimError);
      }
      inp.aim = Math.atan2(ay - t.y, ax - t.x) + this.aimNoise;
    } else if (mx !== 0 || my !== 0) {
      inp.aim = Math.atan2(my, mx);
    }

    inp.mx = mx;
    inp.my = my;
    inp.slot = this.wantSlot;
    if (this.sprint && t.stamina > 20) inp.buttons |= B_SPRINT;
    if (attack) inp.buttons |= B_ATTACK;
    if (this.wantThrow && t.slot === this.wantSlot) {
      inp.buttons |= B_ALT_EDGE;
      this.wantThrow = false;
    }
    if (this.wantUse && t.slot === this.wantSlot) {
      inp.buttons |= B_ATTACK_EDGE;
      this.wantUse = false;
    }
    if (this.wantInteract) {
      inp.buttons |= B_INTERACT;
      this.wantInteract = false;
      this.interactCd = 0.6;
    }
    return inp;
  }

  // ---------------------------------------------------------------------------
  private decide(game: Game, t: Tribute, enemy: Tribute | null, mutt: Mutt | null) {
    const now = game.time;
    const pt = game.playTime;
    const zone = zoneAt(pt, game.map.arena);
    const dCenter = Math.hypot(t.x - game.map.cx, t.y - game.map.cy);
    const enemyD = enemy ? Math.hypot(enemy.x - t.x, enemy.y - t.y) : Infinity;
    const power = this.power(t);
    this.targetMutt = -1;

    // 1. Zone : anticiper le rétrécissement
    const speed = CONFIG.tribute.walkSpeed * 0.85;
    const safeR = zone.showNext ? zone.nextR : zone.r;
    const margin = 3 * TILE;
    const needZone =
      dCenter > zone.r - margin ||
      (zone.showNext && dCenter > safeR - margin && (dCenter - safeR) / speed + 6 > zone.timer);
    if (needZone && !(enemy && enemyD < 3 * TILE)) {
      this.state = 'zone';
      const r = Math.max(0, safeR * 0.55);
      const l = dCenter || 1;
      this.goal = { x: game.map.cx + ((t.x - game.map.cx) / l) * r, y: game.map.cy + ((t.y - game.map.cy) / l) * r };
      this.goalItem = -1;
      this.goalChest = -1;
      return;
    }

    // 2. Fuite
    const hasHeal = this.healSlot(t) >= 0;
    const fleeHp = BC.fleeThreshold + this.diff.caution * 20 - (this.profile === 'rusher' ? 12 : 0);
    if (enemy && t.hp < fleeHp && enemy.hp > t.hp * 0.8 && enemyD < 9 * TILE && game.aliveCount() > 2) {
      this.state = 'flee';
      return;
    }

    // 3. Créature
    if (mutt) {
      this.state = 'fight';
      this.targetMutt = mutt.id;
      return;
    }

    // 4. Combat (pendant l'ouverture, un bot désarmé fuit son agresseur au lieu de riposter aux poings)
    if (enemy && pt < BC.openingGrace && !t.inv.some((s) => weaponScore(s.id) > weaponScore(I.FISTS))) {
      this.state = 'flee';
      return;
    }
    if (enemy) {
      const theirPower = this.power(enemy);
      let engage = true;
      if (this.profile === 'scavenger')
        engage = power >= theirPower * 0.9 || enemyD < 3 * TILE || t.id === enemy.lastHitBy || pt > 240;
      if (this.profile === 'flanker') engage = enemyD < 8 * TILE || power > theirPower * 1.1;
      if (t.hp < 30 && enemyD > 5 * TILE && !hasBow(t)) engage = false;
      if (engage) {
        this.state = 'fight';
        return;
      }
      if (enemyD < 7 * TILE && pt >= BC.openingGrace) {
        this.state = 'flee';
        return;
      }
    }

    // 5. Soin
    if ((t.hp < BC.healThreshold || (t.bleedT > 0 && findSlot(t, I.BANDAGE) >= 0)) && hasHeal) {
      this.state = 'heal';
      return;
    }
    const vest = findSlot(t, I.VEST);
    if (vest >= 0 && t.armor < 60) {
      this.wantSlot = vest;
      if (t.slot === vest && !t.action) this.wantUse = true;
    }

    // 6. Se cacher (nuit ou blessé sans soin)
    const night = nightAt(pt).night;
    if ((night && this.profile !== 'rusher' && this.rng.chance(0.8)) || (t.hp < 35 && !hasHeal)) {
      if (!this.hideSpot || Math.hypot(this.hideSpot.x - t.x, this.hideSpot.y - t.y) > 14 * TILE) this.hideSpot = this.findCamo(game, t);
      if (this.hideSpot && Math.hypot(this.hideSpot.x - game.map.cx, this.hideSpot.y - game.map.cy) < safeR - margin) {
        this.state = 'hide';
        return;
      }
    }
    this.hideSpot = null;

    // 7. Butin
    this.state = 'loot';
    const item = this.findItem(game, t);
    if (item) {
      this.goal = { x: item.x, y: item.y };
      this.goalItem = item.id;
      this.goalChest = -1;
      return;
    }
    this.goalItem = -1;
    const chest = this.findChest(game, t, safeR);
    if (chest >= 0) {
      const ch = game.map.chests[chest];
      this.goal = { x: ch.x, y: ch.y + 10 };
      this.goalChest = chest;
      return;
    }
    this.goalChest = -1;

    // 8. Eau
    if (t.hydration < 35 && findSlot(t, I.GOURD) < 0) {
      const w = this.nearestWater(game, t);
      if (w) {
        this.goal = w;
        if (Math.hypot(w.x - t.x, w.y - t.y) < 2 * TILE && this.interactCd <= 0) this.wantInteract = true;
        return;
      }
    }

    // 9. Chasse / exploration
    this.state = 'hunt';
    if (this.lastSeen && now - this.lastSeen.t < 6 && this.profile !== 'scavenger') {
      this.goal = { x: this.lastSeen.x, y: this.lastSeen.y };
      return;
    }
    if (!this.exploreGoal || Math.hypot(this.exploreGoal.x - t.x, this.exploreGoal.y - t.y) < 2 * TILE || this.rng.chance(0.03)) {
      const late = zone.phase >= 3 || pt > 200;
      const r = late ? safeR * 0.4 : Math.min(safeR * 0.8, 55 * TILE);
      for (let k = 0; k < 10; k++) {
        const a = this.rng.next() * Math.PI * 2;
        const rr = Math.sqrt(this.rng.next()) * r;
        const x = game.map.cx + Math.cos(a) * rr;
        const y = game.map.cy + Math.sin(a) * rr;
        const j = tileIndex(x, y);
        if (j >= 0 && game.map.reach[j] && !GROUND[game.map.ground[j]].water) {
          this.exploreGoal = { x, y };
          break;
        }
      }
    }
    this.goal = this.exploreGoal;
  }

  private power(t: Tribute): number {
    let best = 1;
    for (const s of t.inv) best = Math.max(best, weaponScore(s.id) * (s.id === I.BOW && t.arrows === 0 ? 0.2 : 1));
    return (t.hp + t.armor * 0.8) * (0.5 + best / 6);
  }

  private chooseWeapon(t: Tribute, d: number): { slot: number; item: I; throwIt: boolean } {
    let best = { slot: t.slot, item: heldItem(t), throwIt: false, score: -1 };
    for (let i = 0; i < 4; i++) {
      const s = t.inv[i];
      if (s.id === I.NONE) continue;
      const def = ITEMS[s.id];
      let score = -1;
      let throwIt = false;
      if (s.id === I.BOW) score = t.arrows > 0 && d > 2.5 * TILE ? 10 : -1;
      else if (s.id === I.SLING) score = d > 2 * TILE ? 3.5 : 0.5;
      else if (def.kind === 'melee') {
        score = weaponScore(s.id);
        if (d > (def.range ?? TILE) + 2.5 * TILE && isThrowable(s.id) && d < (def.throwRange ?? 0) * 0.8) {
          if (s.id === I.DAGGER || this.rng.chance(0.4)) {
            score += 2;
            throwIt = true;
          }
        }
      }
      if (score > best.score) best = { slot: i, item: s.id, throwIt, score };
    }
    if (best.score < 0) {
      // poings : un emplacement vide
      const empty = t.inv.findIndex((s) => s.id === I.NONE);
      if (empty >= 0) return { slot: empty, item: I.FISTS, throwIt: false };
    }
    return best;
  }

  private healSlot(t: Tribute): number {
    const m = findSlot(t, I.MEDKIT);
    if (m >= 0) return m;
    return findSlot(t, I.BANDAGE);
  }

  private maintain(t: Tribute) {
    if (t.action) return;
    if (t.energy < 40) {
      let s = findSlot(t, I.RATIONS);
      if (s < 0) s = findSlot(t, I.BERRIES_RED);
      if (s >= 0) {
        this.wantSlot = s;
        if (t.slot === s) this.wantUse = true;
        return;
      }
    }
    if (t.hydration < 45) {
      const s = findSlot(t, I.GOURD);
      if (s >= 0 && t.inv[s].n > 0) {
        this.wantSlot = s;
        if (t.slot === s) this.wantUse = true;
        return;
      }
    }
    // tenir la meilleure arme en main
    let bi = -1;
    let bs = 0;
    for (let i = 0; i < 4; i++) {
      const sc = weaponScore(t.inv[i].id) * (t.inv[i].id === I.BOW && t.arrows === 0 ? 0.1 : 1);
      if (sc > bs) {
        bs = sc;
        bi = i;
      }
    }
    if (bi >= 0 && !this.wantUse) this.wantSlot = bi;
  }

  private itemValue(t: Tribute, id: I): number {
    const have = (x: I) => t.inv.some((s) => s.id === x);
    const myBest = Math.max(0, ...t.inv.map((s) => weaponScore(s.id)));
    const ws = weaponScore(id);
    if (ws > 0) {
      if (id === I.BOW && have(I.BOW)) return 0;
      if (id === I.DAGGER && t.inv.some((s) => s.id === I.DAGGER && s.n < 3)) return 3;
      return ws > myBest ? 5 + ws : have(id) ? 0 : 1;
    }
    switch (id) {
      case I.ARROWS: return hasBow(t) && t.arrows < QUIVER_MAX ? 6 : 0;
      case I.MEDKIT: return 5;
      case I.VEST: return t.armor < 60 ? 6 : 1;
      case I.BANDAGE: return have(I.BANDAGE) ? 1 : 3;
      case I.RATIONS: return t.energy < 70 ? 3 : 1;
      case I.GOURD: return have(I.GOURD) ? 0 : 3;
      case I.BERRIES_RED: return t.energy < 60 ? 2 : 0.5;
      case I.BERRIES_BLACK: return 0;
      case I.FOGHORN: return have(I.FOGHORN) ? 0 : 2;
      case I.SNARE: return have(I.SNARE) ? 0 : 1.5;
      default: return 0;
    }
  }

  private findItem(game: Game, t: Tribute): GroundItem | null {
    let best: GroundItem | null = null;
    let bs = 0;
    const full = t.inv.every((s) => s.id !== I.NONE);
    const range = (game.playTime < 20 && this.profile === 'rusher' ? 16 : 13) * TILE;
    const vr = game.viewRadius(t.x, t.y, range);
    for (const it of game.items) {
      const d = Math.hypot(it.x - t.x, it.y - t.y);
      if (d > vr) continue;
      let v = this.itemValue(t, it.item);
      if (full && it.item !== I.ARROWS && v < 5) continue;
      if (v <= 0.6) continue;
      // les scavengers évitent la Corne au début
      if (this.profile === 'scavenger' && game.playTime < 25 && Math.hypot(it.x - game.map.cx, it.y - game.map.cy) < 8 * TILE)
        v *= 0.1;
      const s = v / (1 + d / (4 * TILE));
      if (s > bs) {
        bs = s;
        best = it;
      }
    }
    return best;
  }

  private findChest(game: Game, t: Tribute, safeR: number): number {
    let best = -1;
    let bd = Infinity;
    const range = 28 * TILE;
    for (const ch of game.map.chests) {
      if (game.chestOpen[ch.id]) continue;
      const d = Math.hypot(ch.x - t.x, ch.y - t.y);
      if (d > range) continue;
      if (Math.hypot(ch.x - game.map.cx, ch.y - game.map.cy) > safeR - 2 * TILE) continue;
      let s = d;
      if (this.profile === 'scavenger' && game.playTime < 25 && Math.hypot(ch.x - game.map.cx, ch.y - game.map.cy) < 10 * TILE) s += 40 * TILE;
      if (s < bd) {
        bd = s;
        best = ch.id;
      }
    }
    return best;
  }

  private prepareSlotForPickup(game: Game, t: Tribute) {
    if (t.inv.some((s) => s.id === I.NONE)) return;
    const it = game.items.find((x) => x.id === this.goalItem);
    if (!it || it.item === I.ARROWS) return;
    // remplacer l'objet le moins utile
    let worst = 0;
    let wv = Infinity;
    for (let i = 0; i < 4; i++) {
      const v = this.itemValue({ ...t, inv: t.inv.map((s, k) => (k === i ? { id: I.NONE, n: 0 } : s)) } as Tribute, t.inv[i].id);
      if (v < wv) {
        wv = v;
        worst = i;
      }
    }
    this.wantSlot = worst;
  }

  private findCamo(game: Game, t: Tribute): { x: number; y: number } | null {
    const tx0 = Math.floor(t.x / TILE);
    const ty0 = Math.floor(t.y / TILE);
    let best: { x: number; y: number } | null = null;
    let bd = Infinity;
    for (let dy = -9; dy <= 9; dy++)
      for (let dx = -9; dx <= 9; dx++) {
        const x = tx0 + dx;
        const y = ty0 + dy;
        if (x < 2 || y < 2 || x >= N - 2 || y >= N - 2) continue;
        const i = y * N + x;
        if (!game.map.reach[i]) continue;
        if (!(GROUND[game.map.ground[i]].camo || OBJECT[game.map.obj[i]].camo)) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = { x: x * TILE + 8, y: y * TILE + 8 };
        }
      }
    return best;
  }

  private nearestWater(game: Game, t: Tribute): { x: number; y: number } | null {
    const sh = shared(game);
    let best = -1;
    let bd = (35 * TILE) ** 2;
    for (const i of sh.water) {
      const x = (i % N) * TILE + 8;
      const y = Math.floor(i / N) * TILE + 8;
      const d = (x - t.x) ** 2 + (y - t.y) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (best < 0) return null;
    return { x: (best % N) * TILE + 8, y: Math.floor(best / N) * TILE + 8 };
  }

  private dangerVector(game: Game, t: Tribute): { x: number; y: number } | null {
    const boost = game.time < game.eruptionBoostUntil;
    for (const v of game.map.vents) {
      const d = Math.hypot(t.x - v.x, t.y - v.y);
      if (d < CONFIG.combat.eruptionRadius + 10 && ventState(v, game.time, boost) !== 0)
        return { x: (t.x - v.x) / (d || 1), y: (t.y - v.y) / (d || 1) };
    }
    for (const h of game.hazards) {
      if (h.kind === 'toxic') {
        const d = Math.hypot(t.x - h.x, t.y - h.y);
        if (d < h.len + 2 * TILE) return { x: (t.x - h.x) / (d || 1) + h.dy * 0.5, y: (t.y - h.y) / (d || 1) - h.dx * 0.5 };
      } else {
        const rx = t.x - h.x;
        const ry = t.y - h.y;
        const along = rx * h.dx + ry * h.dy;
        const perp = -rx * h.dy + ry * h.dx;
        if (along > -3 * TILE && along < 6 * TILE && Math.abs(perp) < h.len / 2 + TILE) {
          // fuir sur le côté le plus proche du bord du front
          const side = perp > 0 ? 1 : -1;
          return { x: -h.dy * side + h.dx * 0.6, y: h.dx * side + h.dy * 0.6 };
        }
      }
    }
    const gi = tileIndex(t.x, t.y);
    if (gi >= 0 && game.map.ground[gi] === G.LAVA) return { x: (game.map.cx - t.x) / 100, y: (game.map.cy - t.y) / 100 };
    return null;
  }

  // ---------------------------------------------------------------------------
  //  Déplacement
  // ---------------------------------------------------------------------------
  private moveTo(game: Game, t: Tribute, gx: number, gy: number) {
    const sh = shared(game);
    const gtx = Math.max(0, Math.min(N - 1, Math.floor(gx / TILE)));
    const gty = Math.max(0, Math.min(N - 1, Math.floor(gy / TILE)));
    const gi = gty * N + gtx;
    const now = game.time;
    const d = Math.hypot(gx - t.x, gy - t.y);
    // ligne droite si dégagée et proche
    if (d < 7 * TILE && this.walkLineClear(sh.pf, t.x, t.y, gx, gy)) {
      this.path = [gi];
      this.pathIdx = 0;
      this.pathGoal = gi;
      (this as any).direct = { x: gx, y: gy };
      return;
    }
    (this as any).direct = null;
    const goalMoved = this.pathGoal < 0 || Math.abs((this.pathGoal % N) - gtx) + Math.abs(Math.floor(this.pathGoal / N) - gty) > 2;
    const stale = now - this.pathTime > 3 || this.pathIdx >= this.path.length;
    if ((goalMoved || stale) && sh.paths < BC.maxPathsPerTick) {
      sh.paths++;
      const p = sh.pf.find(Math.floor(t.x / TILE), Math.floor(t.y / TILE), gtx, gty, BC.pathNodeBudget);
      this.path = p ?? [];
      this.pathIdx = 0;
      this.pathGoal = gi;
      this.pathTime = now;
    }
  }

  private followPath(game: Game, t: Tribute): { x: number; y: number } {
    const direct = (this as any).direct as { x: number; y: number } | null;
    if (direct) {
      const dx = direct.x - t.x;
      const dy = direct.y - t.y;
      const l = Math.hypot(dx, dy);
      if (l < 3) return { x: 0, y: 0 };
      return { x: dx / l, y: dy / l };
    }
    const sh = shared(game);
    while (this.pathIdx < this.path.length) {
      const i = this.path[this.pathIdx];
      const wx = (i % N) * TILE + 8;
      const wy = Math.floor(i / N) * TILE + 8;
      const dx = wx - t.x;
      const dy = wy - t.y;
      const l = Math.hypot(dx, dy);
      if (l < 5) {
        this.pathIdx++;
        continue;
      }
      // raccourci
      if (this.pathIdx + 2 < this.path.length) {
        const j = this.path[this.pathIdx + 2];
        const jx = (j % N) * TILE + 8;
        const jy = Math.floor(j / N) * TILE + 8;
        if (this.walkLineClear(sh.pf, t.x, t.y, jx, jy)) {
          this.pathIdx++;
          continue;
        }
      }
      return { x: dx / l, y: dy / l };
    }
    if (this.goal) {
      const dx = this.goal.x - t.x;
      const dy = this.goal.y - t.y;
      const l = Math.hypot(dx, dy);
      if (l > 3 && l < 2 * TILE) return { x: dx / l, y: dy / l };
    }
    return { x: 0, y: 0 };
  }

  private walkLineClear(pf: Pathfinder, x0: number, y0: number, x1: number, y1: number): boolean {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const steps = Math.ceil(dist / 6);
    const r = CONFIG.tribute.radius;
    for (let s = 1; s <= steps; s++) {
      const k = s / steps;
      const x = x0 + dx * k;
      const y = y0 + dy * k;
      for (const [ox, oy] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
        const tx = Math.floor((x + ox) / TILE);
        const ty = Math.floor((y + oy) / TILE);
        if (tx < 0 || ty < 0 || tx >= N || ty >= N) return false;
        const c = pf.cost[ty * N + tx];
        if (c === Infinity || c > 5) return false;
      }
    }
    return true;
  }
}
