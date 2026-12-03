// Simulation autoritaire d'une partie. Ne dépend ni du DOM ni de Node.
import { CONFIG, DT, TILE, MAP_TILES } from '../config';
import { I, ITEMS, LOOT_TABLES, HORN_LOOT, defaultCount, isThrowable, QUIVER_MAX } from '../items';
import { Rng } from '../rng';
import { G, O, GROUND, OBJECT, Biome } from '../tiles';
import { generateMap, type GameMap, tileIndex, blocksShotAt, nearFreshWater } from '../map';
import { stepMovement, groundAt, moveBox } from './movement';
import { addItem, emptyInventory, heldItem, consumeSlot, dropSlot, hasBow } from './inventory';
import { zoneAt, zonePhases, nightAt, ventState } from './world';
import {
  B_ALT, B_ALT_EDGE, B_ATTACK, B_ATTACK_EDGE, B_DODGE, B_DROP, B_INTERACT, B_SPRINT, B_THROW,
  type GameEvent, type GroundItem, type Hazard, type Input, type MatchSettings, type Mutt, type Parachute,
  type PlayerSetup, type Projectile, type Smoke, type Trap, type Tribute, emptyInput,
} from './types';
import { BotBrain, notifyTileChanged } from './bots';
import { Director } from './director';

const C = CONFIG.tribute;
const CB = CONFIG.combat;

export type Phase = 'pedestal' | 'play' | 'ended';

export const ATTACKER_ENV = -1;
export const ATTACKER_MUTT = -2;
export const ATTACKER_ZONE = -3;

export class Game {
  map: GameMap;
  settings: MatchSettings;
  private botDmgVsHuman = 1;
  rng: Rng;
  time = 0;
  tick = 0;
  phase: Phase = 'pedestal';
  readonly gongTime = CONFIG.match.pedestalTime;
  tributes: Tribute[] = [];
  projectiles: Projectile[] = [];
  items: GroundItem[] = [];
  traps: Trap[] = [];
  smokes: Smoke[] = [];
  mutts: Mutt[] = [];
  parachutes: Parachute[] = [];
  hazards: Hazard[] = [];
  chestOpen: Uint8Array;
  events: GameEvent[] = [];
  inputs = new Map<number, Input>();
  brains = new Map<number, BotBrain>();
  director: Director;
  winner = -1;
  endTime = 0;
  blizzardUntil = 0;
  eruptionBoostUntil = 0;
  lastDeathTime = 0;
  private nextId = 1;
  private fallen: number[] = [];
  private wasNight = false;
  private zoneAnnounced = -1;
  private zoneShrinkAnnounced = -1;
  private ventHit = new Map<number, number>();

  constructor(settings: MatchSettings, players: PlayerSetup[], map?: GameMap) {
    this.settings = settings;
    this.botDmgVsHuman = (CONFIG.bots.difficulty[settings.difficulty] ?? CONFIG.bots.difficulty.normal).dmgVsHuman;
    this.map = map ?? generateMap(settings.seed, settings.arena ?? 'large');
    this.rng = new Rng(settings.seed ^ 0x51ed);
    this.chestOpen = new Uint8Array(this.map.chests.length);
    const order = this.rng.shuffle(players.map((_, i) => i));
    players.forEach((p, i) => {
      const ped = this.map.pedestals[order[i] % this.map.pedestals.length];
      const t = makeTribute(i, p, ped.x, ped.y);
      t.aim = Math.atan2(this.map.cy - ped.y, this.map.cx - ped.x);
      this.tributes.push(t);
      if (p.isBot) this.brains.set(i, new BotBrain(i, t.profile, settings.difficulty, settings.seed + i * 7919));
    });
    this.director = new Director(this);
    this.spawnHornLoot();
  }

  get playTime() {
    return this.time - this.gongTime;
  }
  aliveCount() {
    let n = 0;
    for (const t of this.tributes) if (t.alive) n++;
    return n;
  }
  newId() {
    return this.nextId++;
  }
  emit(e: GameEvent) {
    this.events.push(e);
  }

  private spawnHornLoot() {
    const cx = this.map.cx;
    const cy = this.map.cy;
    const loot = HORN_LOOT.slice();
    for (let i = 0; i < loot.length; i++) {
      // Disposé en arc devant l'ouverture de la Corne et autour d'elle.
      const ring = i < 9 ? 1 : 2;
      const a = i < 9 ? (i / 9) * Math.PI * 0.9 + Math.PI * 0.05 : ((i - 9) / (loot.length - 9)) * Math.PI * 2;
      const rr = ring === 1 ? 26 + this.rng.range(0, 10) : 44 + this.rng.range(0, 14);
      let x = cx - 8 + Math.cos(a) * rr;
      let y = cy - 8 + Math.sin(a) * rr + (ring === 1 ? 12 : 0);
      const ti = tileIndex(x, y);
      if (ti < 0 || OBJECT[this.map.obj[ti]].solid) {
        x = cx + this.rng.range(-20, 20);
        y = cy + 30;
      }
      this.spawnItem(loot[i], defaultCount(loot[i]), x, y);
    }
  }

  spawnItem(item: I, n: number, x: number, y: number) {
    if (item === I.NONE || item === I.FISTS || n <= 0) return;
    // éviter de poser un objet dans un mur
    const ti = tileIndex(x, y);
    if (ti < 0 || GROUND[this.map.ground[ti]].solid || OBJECT[this.map.obj[ti]].solid) {
      x = Math.floor(x / TILE) * TILE + TILE / 2;
      y = Math.floor(y / TILE) * TILE + TILE / 2;
      let ok = false;
      for (let r = 1; r < 4 && !ok; r++)
        for (let d = 0; d < 8 && !ok; d++) {
          const nx = x + Math.round(Math.cos((d * Math.PI) / 4)) * TILE * r;
          const ny = y + Math.round(Math.sin((d * Math.PI) / 4)) * TILE * r;
          const j = tileIndex(nx, ny);
          if (j >= 0 && !GROUND[this.map.ground[j]].solid && !OBJECT[this.map.obj[j]].solid) {
            x = nx;
            y = ny;
            ok = true;
          }
        }
    }
    const it: GroundItem = { id: this.newId(), item, n, x, y };
    this.items.push(it);
    return it;
  }

  setInput(id: number, inp: Input) {
    const prev = this.inputs.get(id);
    if (prev) {
      // conserver les fronts montants non encore consommés
      const edges = B_DODGE | B_INTERACT | B_DROP | B_THROW | B_ATTACK_EDGE | B_ALT_EDGE;
      inp = { ...inp, buttons: inp.buttons | (prev.buttons & edges) };
    }
    this.inputs.set(id, inp);
  }

  // ===========================================================================
  //  Boucle principale
  // ===========================================================================
  step() {
    if (this.phase === 'ended') {
      this.time += DT;
      this.tick++;
      return;
    }
    this.time += DT;
    this.tick++;
    if (this.phase === 'pedestal' && this.time >= this.gongTime) {
      this.phase = 'play';
      this.lastDeathTime = this.time;
      this.emit({ t: 'gong' });
    }

    for (const t of this.tributes) {
      if (!t.alive) continue;
      let inp: Input;
      const brain = this.brains.get(t.id);
      if (brain) inp = brain.think(this, t);
      else {
        inp = this.inputs.get(t.id) ?? emptyInput();
        // les fronts montants ne valent qu'un tick
        const cur = this.inputs.get(t.id);
        if (cur)
          this.inputs.set(t.id, {
            ...cur,
            buttons: cur.buttons & ~(B_DODGE | B_INTERACT | B_DROP | B_THROW | B_ATTACK_EDGE | B_ALT_EDGE),
          });
        if (!t.connected) inp = { ...emptyInput(), aim: t.aim, slot: t.slot };
      }
      this.updateTribute(t, inp);
    }

    if (this.phase === 'play') {
      this.updateProjectiles();
      this.updateTraps();
      this.updateMutts();
      this.updateHazards();
      this.updateParachutes();
      this.updateEnvironment();
      this.director.update(DT);
    }
    this.smokes = this.smokes.filter((s) => s.until > this.time);
    this.processDeaths();
  }

  // ===========================================================================
  //  Tributs
  // ===========================================================================
  private updateTribute(t: Tribute, inp: Input) {
    const dt = DT;
    t.aim = Number.isFinite(inp.aim) ? inp.aim : t.aim;
    if (inp.slot >= 0 && inp.slot < 4 && inp.slot !== t.slot) {
      t.slot = inp.slot;
      t.chargeT = -1;
      if (t.action && t.action.kind === 'use') t.action = null;
    }
    t.atkCd = Math.max(0, t.atkCd - dt);
    t.flashT = Math.max(0, t.flashT - dt);
    t.stunT = Math.max(0, t.stunT - dt);
    t.animT = Math.max(0, t.animT - dt);
    t.cactusCd = Math.max(0, t.cactusCd - dt);
    t.drinkCd = Math.max(0, t.drinkCd - dt);
    t.lastInput = inp.seq;

    if (!t.connected && !t.isBot) {
      t.disconnectT += dt;
      if (t.disconnectT > C.disconnectGrace && this.phase === 'play') {
        t.hp = 0;
        t.lastHitBy = ATTACKER_ENV;
      }
    }

    if (this.phase !== 'play') {
      t.prevButtons = inp.buttons;
      return;
    }

    const b = inp.buttons;
    const pressed = b & ~t.prevButtons;
    const attackHeld = (b & B_ATTACK) !== 0;
    const altHeld = (b & B_ALT) !== 0;
    const attackEdge = (b & B_ATTACK_EDGE) !== 0 || (pressed & B_ATTACK) !== 0;
    const altEdge = (b & B_ALT_EDGE) !== 0 || (pressed & B_ALT) !== 0;

    let speedMult = 1;
    if (t.stunT > 0) speedMult = 0;
    else if (t.action?.kind === 'use') speedMult = C.useMoveMult;
    else if (t.chargeT >= 0) speedMult = 0.75;

    const moving = inp.mx !== 0 || inp.my !== 0;
    if (t.action?.kind === 'chest' && moving) t.action = null;

    const dodged = stepMovement(
      this.map, t,
      { mx: inp.mx, my: inp.my, sprint: (b & B_SPRINT) !== 0, dodge: (b & B_DODGE) !== 0, aim: t.aim, speedMult },
      dt,
    );
    if (dodged) {
      this.emit({ t: 'dodge', id: t.id, x: t.x, y: t.y });
      if (t.action?.kind === 'chest') t.action = null;
    }
    const g = GROUND[groundAt(this.map, t.x, t.y)];
    t.swimming = g.water;
    const ti = tileIndex(t.x, t.y);
    const camo = ti >= 0 && (g.camo || OBJECT[this.map.obj[ti]].camo);
    t.hidden = camo && !t.swimming && this.time - t.lastAttackT > C.hiddenRevealAfterAttack;

    // Actions en cours
    if (t.action) {
      t.action.t += dt;
      if (t.action.t >= t.action.total) {
        const a = t.action;
        t.action = null;
        if (a.kind === 'chest') this.openChest(t, a.target);
        else this.completeUse(t, a.target);
      }
    }

    if (b & B_INTERACT) this.interact(t);
    if (b & B_DROP) {
      const s = dropSlot(t, t.slot);
      if (s) {
        this.spawnItem(s.id, s.n, t.x + Math.cos(t.aim) * 8, t.y + Math.sin(t.aim) * 8);
        t.chargeT = -1;
      }
    }

    // Combat
    const canFight = !t.swimming && t.stunT <= 0 && !(t.action && t.action.kind === 'use');
    const held = heldItem(t);
    const def = ITEMS[held];
    if (!canFight) {
      t.chargeT = -1;
    } else if (def.kind === 'melee') {
      if ((altEdge || (b & B_THROW)) && isThrowable(held)) this.throwHeld(t, held);
      else if (attackHeld && t.atkCd <= 0) this.melee(t, held);
    } else if (held === I.BOW) {
      const charging = attackHeld || altHeld;
      if (charging && t.arrows > 0 && t.atkCd <= 0) {
        if (t.chargeT < 0) t.chargeT = 0;
        else t.chargeT = Math.min(def.maxCharge! + 0.5, t.chargeT + dt);
      } else if (!charging && t.chargeT >= 0) {
        if (t.chargeT >= def.minCharge! - 0.001) this.fireBow(t);
        t.chargeT = -1;
      }
    } else if (held === I.SLING) {
      if ((attackHeld || altHeld) && t.atkCd <= 0) this.fireSling(t);
    } else if (held === I.SNARE) {
      if (attackEdge) this.placeSnare(t);
    } else if (def.kind === 'consumable') {
      if (attackEdge && !t.action) this.startUse(t);
    }

    this.updateStatus(t, dt);
    t.prevButtons = b & (B_ATTACK | B_ALT | B_SPRINT);
  }

  private updateStatus(t: Tribute, dt: number) {
    if (t.bleedT > 0) {
      t.bleedT -= dt;
      this.damage(t, CB.bleedDps * dt, t.lastHitBy, 'bleed', { silent: true });
    }
    if (t.poisonT > 0) {
      t.poisonT -= dt;
      this.damage(t, CB.poisonDps * dt, ATTACKER_ENV, 'poison', { silent: true });
    }
    // Lave
    const gi = groundAt(this.map, t.x, t.y);
    if (gi === G.LAVA) this.damage(t, CB.lavaDps * dt, ATTACKER_ENV, 'lava', { silent: true });
    // Cactus au contact
    if (t.cactusCd <= 0) {
      const r = C.radius + 2;
      outer: for (let oy = -r; oy <= r; oy += r)
        for (let ox = -r; ox <= r; ox += r) {
          const j = tileIndex(t.x + ox, t.y + oy);
          if (j >= 0 && OBJECT[this.map.obj[j]].hurt) {
            this.damage(t, CB.cactusDamage, ATTACKER_ENV, 'cactus', {});
            t.cactusCd = CB.cactusCooldown;
            break outer;
          }
        }
    }
    // Survie
    if (!this.settings.arcade) {
      const S = CONFIG.survival;
      t.energy = Math.max(0, t.energy - S.energyDrain * dt);
      t.hydration = Math.max(0, t.hydration - S.hydrationDrain * dt);
      if (t.energy <= 0 || t.hydration <= 0) {
        t.starveAcc += dt;
        if (t.starveAcc >= S.starveInterval) {
          t.starveAcc = 0;
          this.damage(t, S.starveDamage, ATTACKER_ENV, t.energy <= 0 ? 'hunger' : 'thirst', { silent: true });
        }
      } else t.starveAcc = 0;
    }
  }

  private interact(t: Tribute) {
    // 1. ramasser
    let best: GroundItem | null = null;
    let bd = C.pickupRange * C.pickupRange;
    for (const it of this.items) {
      const d = (it.x - t.x) ** 2 + (it.y - t.y) ** 2;
      if (d < bd) {
        if (it.item === I.ARROWS && !hasBow(t)) continue;
        bd = d;
        best = it;
      }
    }
    if (best) {
      this.pickup(t, best, true);
      return;
    }
    // 2. coffre
    let bc = -1;
    let bcd = C.interactRange * C.interactRange;
    for (const ch of this.map.chests) {
      if (this.chestOpen[ch.id]) continue;
      const d = (ch.x - t.x) ** 2 + (ch.y - t.y) ** 2;
      if (d < bcd) {
        bcd = d;
        bc = ch.id;
      }
    }
    if (bc >= 0) {
      t.action = { kind: 'chest', t: 0, total: CONFIG.loot.chestOpenTime, target: bc };
      return;
    }
    // 3. boire / remplir la gourde
    if (t.drinkCd <= 0 && nearFreshWater(this.map, t.x, t.y)) {
      t.drinkCd = CONFIG.survival.drinkCooldown;
      t.hydration = Math.min(CONFIG.survival.hydrationMax, t.hydration + CONFIG.survival.drinkAmount);
      for (const s of t.inv) if (s.id === I.GOURD) s.n = 1;
      this.emit({ t: 'drink', id: t.id, x: t.x, y: t.y });
    }
  }

  pickup(t: Tribute, it: GroundItem, allowSwap: boolean): boolean {
    const r = addItem(t, it.item, it.n, allowSwap);
    if (r.taken <= 0) return false;
    if (r.taken >= it.n) this.items.splice(this.items.indexOf(it), 1);
    else it.n -= r.taken;
    if (r.swapped && r.swapped.id !== I.NONE) this.spawnItem(r.swapped.id, r.swapped.n, t.x, t.y + 4);
    t.itemsFound++;
    this.emit({ t: 'pickup', id: t.id, item: it.item, x: t.x, y: t.y });
    return true;
  }

  openChest(t: Tribute, id: number) {
    if (this.chestOpen[id]) return;
    const ch = this.map.chests[id];
    if ((ch.x - t.x) ** 2 + (ch.y - t.y) ** 2 > (C.interactRange + 8) ** 2) return;
    this.chestOpen[id] = 1;
    const n = ch.tier >= 2 ? this.rng.int(2, 3) : this.rng.int(1, 2);
    for (let i = 0; i < n; i++) {
      const item = this.rng.weighted(LOOT_TABLES[ch.tier]);
      const a = (i / n) * Math.PI * 2 + this.rng.next();
      this.spawnItem(item, defaultCount(item), ch.x + Math.cos(a) * 9, ch.y + 6 + Math.sin(a) * 6);
    }
    this.emit({ t: 'chest', id, x: ch.x, y: ch.y });
  }

  private startUse(t: Tribute) {
    const s = t.inv[t.slot];
    if (!s || s.id === I.NONE) return;
    const def = ITEMS[s.id];
    if (s.id === I.GOURD && s.n <= 0) return;
    if (s.id === I.FOGHORN) {
      this.smokes.push({ id: this.newId(), x: t.x, y: t.y, r: 4 * TILE, until: this.time + 8 });
      consumeSlot(t, t.slot);
      this.emit({ t: 'use', id: t.id, item: I.FOGHORN, x: t.x, y: t.y });
      return;
    }
    t.action = { kind: 'use', t: 0, total: def.useTime ?? 0.5, target: t.slot };
  }

  private completeUse(t: Tribute, slot: number) {
    const s = t.inv[slot];
    if (!s || s.id === I.NONE) return;
    const id = s.id;
    const def = ITEMS[id];
    if (def.heal) t.hp = Math.min(C.maxHp, t.hp + def.heal);
    if (def.armor) t.armor = Math.min(C.maxArmor, t.armor + def.armor);
    if (def.energy) t.energy = Math.min(100, t.energy + def.energy);
    if (id === I.BANDAGE) t.bleedT = 0;
    if (id === I.BERRIES_BLACK) t.poisonT = CB.poisonTime;
    if (id === I.GOURD) {
      if (s.n <= 0) return;
      t.hydration = Math.min(100, t.hydration + def.hydration!);
      s.n = 0;
    } else consumeSlot(t, slot);
    this.emit({ t: 'use', id: t.id, item: id, x: t.x, y: t.y });
  }

  // ===========================================================================
  //  Combat
  // ===========================================================================
  private melee(t: Tribute, item: I) {
    const def = ITEMS[item];
    t.atkCd = def.cooldown!;
    t.animKind = 1;
    t.animT = 0.22;
    t.lastAttackT = this.time;
    this.emit({ t: 'swing', id: t.id, item, x: t.x, y: t.y });
    const reach = def.range! + C.radius + 2;
    const ca = Math.cos(t.aim);
    const sa = Math.sin(t.aim);
    const kb = item === I.AXE ? CB.axeKnockback : item === I.FISTS ? 60 : CB.knockback * 0.5;
    // Une seule cible : la plus proche dans l'arc (Tribut ou créature). Sans cela, un coup au milieu de la mêlée
    // de la Corne touchait tout le monde à la fois et décimait la moitié des Tributs en quelques secondes.
    const inArc = (dx: number, dy: number, d: number) => d <= 4 || Math.acos(Math.max(-1, Math.min(1, (dx * ca + dy * sa) / d))) <= CB.meleeArc;
    let best: Tribute | null = null;
    let bestMutt: Mutt | null = null;
    let bestD = Infinity;
    for (const o of this.tributes) {
      if (o === t || !o.alive) continue;
      const dx = o.x - t.x;
      const dy = o.y - t.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > reach + C.radius || d >= bestD || !inArc(dx, dy, d)) continue;
      if (!this.clearShot(t.x, t.y, o.x, o.y)) continue;
      best = o;
      bestD = d;
    }
    for (const m of this.mutts) {
      const dx = m.x - t.x;
      const dy = m.y - t.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > reach + 6 || d >= bestD || !inArc(dx, dy, d)) continue;
      best = null;
      bestMutt = m;
      bestD = d;
    }
    if (best) this.damage(best, def.damage!, t.id, item === I.FISTS ? 'fists' : def.key, { kbx: ca * kb, kby: sa * kb });
    else if (bestMutt) this.damageMutt(bestMutt, def.damage!, t.id, ca * kb, sa * kb);
    // Interaction avec le décor
    if (item === I.MACHETE || item === I.AXE) {
      for (const dist of [10, 18]) {
        const j = tileIndex(t.x + ca * dist, t.y + sa * dist);
        if (j < 0) continue;
        const o = this.map.obj[j];
        const props = OBJECT[o];
        if ((item === I.MACHETE && props.cut) || (item === I.AXE && (props.chop || props.cut))) {
          const nobj = item === I.AXE && props.chop && o !== O.CACTUS ? O.STUMP : O.NONE;
          this.setObj(j % MAP_TILES, Math.floor(j / MAP_TILES), nobj);
          if (o === O.BUSH && this.rng.chance(0.25)) {
            const berry = this.rng.chance(0.6) ? I.BERRIES_RED : I.BERRIES_BLACK;
            this.spawnItem(berry, 1, t.x + ca * dist, t.y + sa * dist);
          }
          break;
        }
      }
    }
  }

  setObj(tx: number, ty: number, o: O) {
    this.map.obj[ty * MAP_TILES + tx] = o;
    notifyTileChanged(this, ty * MAP_TILES + tx);
    this.emit({ t: 'obj', tx, ty, o });
  }

  private clearShot(x0: number, y0: number, x1: number, y1: number) {
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    return !blocksShotAt(this.map, Math.floor(mx / TILE), Math.floor(my / TILE));
  }

  private throwHeld(t: Tribute, item: I) {
    const def = ITEMS[item];
    if (t.atkCd > 0) return;
    consumeSlot(t, t.slot);
    t.atkCd = 0.45;
    t.animKind = 3;
    t.animT = 0.25;
    t.lastAttackT = this.time;
    this.spawnProjectile(t, item, def.throwDamage!, def.throwSpeed!, def.throwRange!, item === I.DAGGER);
    this.emit({ t: 'shoot', id: t.id, item, x: t.x, y: t.y });
  }

  private fireBow(t: Tribute) {
    const def = ITEMS[I.BOW];
    if (t.arrows <= 0) return;
    const k = Math.max(0, Math.min(1, (t.chargeT - def.minCharge!) / (def.maxCharge! - def.minCharge!)));
    const dmg = def.minDamage! + (def.maxDamage! - def.minDamage!) * k;
    t.arrows--;
    t.atkCd = def.cooldown!;
    t.animKind = 2;
    t.animT = 0.2;
    t.lastAttackT = this.time;
    this.spawnProjectile(t, I.ARROWS, dmg, def.projSpeed! * (0.7 + 0.3 * k), def.range! * (0.6 + 0.4 * k), true);
    this.emit({ t: 'shoot', id: t.id, item: I.BOW, x: t.x, y: t.y });
  }

  private fireSling(t: Tribute) {
    const def = ITEMS[I.SLING];
    t.atkCd = def.cooldown!;
    t.animKind = 3;
    t.animT = 0.2;
    t.lastAttackT = this.time;
    this.spawnProjectile(t, I.SLING, def.damage!, def.projSpeed!, def.range!, false);
    this.emit({ t: 'shoot', id: t.id, item: I.SLING, x: t.x, y: t.y });
  }

  private spawnProjectile(t: Tribute, item: I, dmg: number, speed: number, range: number, bleed: boolean) {
    const ca = Math.cos(t.aim);
    const sa = Math.sin(t.aim);
    this.projectiles.push({
      id: this.newId() & 0xffff, item, x: t.x + ca * 6, y: t.y + sa * 6, vx: ca * speed, vy: sa * speed,
      owner: t.id, dmg, dist: range, bleed,
    });
  }

  private placeSnare(t: Tribute) {
    const x = t.x + Math.cos(t.aim) * 10;
    const y = t.y + Math.sin(t.aim) * 10;
    const j = tileIndex(x, y);
    if (j < 0 || GROUND[this.map.ground[j]].solid || OBJECT[this.map.obj[j]].solid || GROUND[this.map.ground[j]].water) return;
    consumeSlot(t, t.slot);
    this.traps.push({ id: this.newId(), x, y, owner: t.id });
    this.emit({ t: 'use', id: t.id, item: I.SNARE, x, y });
  }

  private updateProjectiles() {
    const keep: Projectile[] = [];
    for (const p of this.projectiles) {
      const speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
      const travel = Math.min(p.dist, speed * DT);
      const steps = Math.max(1, Math.ceil(travel / 5));
      const sx = (p.vx / speed) * (travel / steps);
      const sy = (p.vy / speed) * (travel / steps);
      let dead = false;
      for (let s = 0; s < steps && !dead; s++) {
        const nx = p.x + sx;
        const ny = p.y + sy;
        if (blocksShotAt(this.map, Math.floor(nx / TILE), Math.floor(ny / TILE))) {
          this.landProjectile(p, p.x, p.y);
          dead = true;
          break;
        }
        p.x = nx;
        p.y = ny;
        p.dist -= Math.sqrt(sx * sx + sy * sy);
        for (const o of this.tributes) {
          if (!o.alive || o.id === p.owner) continue;
          const rr = C.radius + CB.projectileHitRadius;
          if ((o.x - p.x) ** 2 + (o.y - p.y) ** 2 < rr * rr) {
            if (o.dodgeT > 0) continue;
            const kb = 50;
            this.damage(o, p.dmg, p.owner, ITEMS[p.item].key, {
              kbx: (p.vx / speed) * kb, kby: (p.vy / speed) * kb, bleed: p.bleed,
            });
            this.landProjectile(p, p.x, p.y);
            dead = true;
            break;
          }
        }
        if (dead) break;
        for (const m of this.mutts) {
          if ((m.x - p.x) ** 2 + (m.y - p.y) ** 2 < 100) {
            this.damageMutt(m, p.dmg, p.owner, 0, 0);
            this.landProjectile(p, p.x, p.y);
            dead = true;
            break;
          }
        }
      }
      if (!dead && p.dist <= 0.5) {
        this.landProjectile(p, p.x, p.y);
        dead = true;
      }
      if (!dead) keep.push(p);
    }
    this.projectiles = keep;

    // Ramassage automatique des flèches (uniquement avec un arc)
    for (const t of this.tributes) {
      if (!t.alive || t.arrows >= QUIVER_MAX || !hasBow(t)) continue;
      for (let i = this.items.length - 1; i >= 0; i--) {
        const it = this.items[i];
        if (it.item !== I.ARROWS) continue;
        if ((it.x - t.x) ** 2 + (it.y - t.y) ** 2 < 14 * 14) this.pickup(t, it, false);
        if (t.arrows >= QUIVER_MAX) break;
      }
    }
  }

  private landProjectile(p: Projectile, x: number, y: number) {
    if (p.item === I.SLING) return;
    this.spawnItem(p.item, 1, x, y);
  }

  damage(
    t: Tribute, amount: number, attacker: number, cause: string,
    o: { kbx?: number; kby?: number; bleed?: boolean; silent?: boolean },
  ) {
    if (!t.alive || amount <= 0 || this.phase !== 'play') return;
    if (attacker >= 0 && !t.isBot && this.tributes[attacker]?.isBot) amount *= this.botDmgVsHuman;
    let rest = amount;
    let armorHit = false;
    const direct = !o.silent && cause !== 'zone';
    if (t.armor > 0 && direct) {
      const a = Math.min(t.armor, rest);
      t.armor -= a;
      rest -= a;
      armorHit = true;
    }
    t.hp -= rest;
    if (attacker >= 0 && attacker !== t.id) {
      const at = this.tributes[attacker];
      if (at) at.damageDealt += amount;
      t.lastHitBy = attacker;
      t.lastHitTime = this.time;
    } else if (attacker === ATTACKER_MUTT || attacker === ATTACKER_ZONE || attacker === ATTACKER_ENV) {
      if (this.time - t.lastHitTime > 8 || t.lastHitBy < 0) t.lastHitBy = attacker;
    }
    (t as any).lastCause = cause;
    if (direct) {
      t.flashT = CB.flashTime;
      if (t.action) t.action = null;
      t.chargeT = -1;
      if (o.kbx || o.kby) {
        t.kbx += o.kbx ?? 0;
        t.kby += o.kby ?? 0;
      }
      if (o.bleed) t.bleedT = CB.bleedTime;
      this.emit({ t: 'hit', x: t.x, y: t.y, dmg: Math.round(amount), target: t.id, armor: armorHit });
    }
  }

  private damageMutt(m: Mutt, amount: number, attacker: number, kbx: number, kby: number) {
    m.hp -= amount;
    m.flashT = CB.flashTime;
    m.vx += kbx;
    m.vy += kby;
    if (attacker >= 0) {
      const at = this.tributes[attacker];
      if (at) at.damageDealt += amount;
      m.target = attacker;
    }
    this.emit({ t: 'hit', x: m.x, y: m.y, dmg: Math.round(amount), target: m.id, mutt: true });
  }

  private updateTraps() {
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const tr = this.traps[i];
      const R = CB.snareTriggerRadius;
      for (const t of this.tributes) {
        if (!t.alive || t.id === tr.owner) continue;
        if ((t.x - tr.x) ** 2 + (t.y - tr.y) ** 2 < R * R) {
          this.damage(t, CB.snareDamage, tr.owner, 'snare', {});
          t.stunT = CB.snareStun;
          this.traps.splice(i, 1);
          this.emit({ t: 'trap', x: tr.x, y: tr.y, victim: t.id });
          break;
        }
      }
    }
  }

  // ===========================================================================
  //  Créatures, dangers, colis
  // ===========================================================================
  spawnMutt(x: number, y: number) {
    this.mutts.push({
      id: this.newId(), x, y, vx: 0, vy: 0, hp: CONFIG.director.muttHp, target: -1, atkCd: 1,
      until: this.time + CONFIG.director.muttLifetime, flashT: 0, aim: 0,
    });
  }

  private updateMutts() {
    const D = CONFIG.director;
    const keep: Mutt[] = [];
    for (const m of this.mutts) {
      if (m.hp <= 0 || this.time > m.until) continue;
      m.atkCd = Math.max(0, m.atkCd - DT);
      m.flashT = Math.max(0, m.flashT - DT);
      let tgt = m.target >= 0 ? this.tributes[m.target] : undefined;
      if (!tgt || !tgt.alive || (tgt.x - m.x) ** 2 + (tgt.y - m.y) ** 2 > (18 * TILE) ** 2) {
        tgt = undefined;
        let bd = (14 * TILE) ** 2;
        for (const t of this.tributes) {
          if (!t.alive) continue;
          const d = (t.x - m.x) ** 2 + (t.y - m.y) ** 2;
          if (t.hidden && d > CONFIG.tribute.camoVisibleRange ** 2) continue;
          if (d < bd) {
            bd = d;
            tgt = t;
          }
        }
        m.target = tgt ? tgt.id : -1;
      }
      let dx = 0;
      let dy = 0;
      if (tgt) {
        dx = tgt.x - m.x;
        dy = tgt.y - m.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        m.aim = Math.atan2(dy, dx);
        if (d < 13 && m.atkCd <= 0) {
          m.atkCd = D.muttAttackCooldown;
          this.damage(tgt, D.muttDamage, ATTACKER_MUTT, 'mutt', { kbx: (dx / d) * 90, kby: (dy / d) * 90 });
        }
        dx /= d;
        dy /= d;
      }
      const g = GROUND[groundAt(this.map, m.x, m.y)];
      const sp = D.muttSpeed * g.speed;
      const k = Math.min(1, 10 * DT);
      m.vx += (dx * sp - m.vx) * k;
      m.vy += (dy * sp - m.vy) * k;
      moveBox(this.map, m, m.vx * DT, m.vy * DT, 5);
      keep.push(m);
    }
    this.mutts = keep;
  }

  private updateHazards() {
    const D = CONFIG.director;
    const keep: Hazard[] = [];
    for (const h of this.hazards) {
      if (this.time > h.until) continue;
      if (h.kind === 'fire') {
        h.x += h.dx * D.fireWallSpeed * DT;
        h.y += h.dy * D.fireWallSpeed * DT;
        for (const t of this.tributes) {
          if (!t.alive) continue;
          const rx = t.x - h.x;
          const ry = t.y - h.y;
          const along = rx * h.dx + ry * h.dy;
          const perp = -rx * h.dy + ry * h.dx;
          if (along < D.fireWallDepth * 0.5 && along > -D.fireWallDepth && Math.abs(perp) < h.len / 2)
            this.damage(t, D.fireWallDps * DT, ATTACKER_ENV, 'fire', { silent: true });
        }
        // brûle les buissons sur le front
        if (this.tick % 4 === 0) {
          for (let s = -h.len / 2; s < h.len / 2; s += TILE) {
            const px = h.x - h.dy * s;
            const py = h.y + h.dx * s;
            const j = tileIndex(px, py);
            if (j >= 0) {
              const o = this.map.obj[j];
              if (OBJECT[o].cut) this.setObj(j % MAP_TILES, Math.floor(j / MAP_TILES), O.NONE);
            }
          }
        }
      } else {
        h.x += h.dx * D.toxicFogSpeed * DT;
        h.y += h.dy * D.toxicFogSpeed * DT;
        for (const t of this.tributes) {
          if (!t.alive) continue;
          if ((t.x - h.x) ** 2 + (t.y - h.y) ** 2 < h.len * h.len)
            this.damage(t, D.toxicFogDps * DT, ATTACKER_ENV, 'toxic', { silent: true });
        }
      }
      keep.push(h);
    }
    this.hazards = keep;
  }

  private updateParachutes() {
    for (let i = this.parachutes.length - 1; i >= 0; i--) {
      const p = this.parachutes[i];
      if (this.time >= p.land) {
        p.items.forEach((it, k) =>
          this.spawnItem(it, defaultCount(it), p.x + (k - (p.items.length - 1) / 2) * 9, p.y),
        );
        this.emit({ t: 'land', x: p.x, y: p.y });
        this.parachutes.splice(i, 1);
      }
    }
  }

  private updateEnvironment() {
    const pt = this.playTime;
    // Zone
    const z = zoneAt(pt, this.map.arena);
    for (const t of this.tributes) {
      if (!t.alive) continue;
      const d = Math.sqrt((t.x - this.map.cx) ** 2 + (t.y - this.map.cy) ** 2);
      if (d > z.r) this.damage(t, z.dps * DT, ATTACKER_ZONE, 'zone', { silent: true });
    }
    if (z.showNext && z.phase !== this.zoneAnnounced && z.phase < zonePhases(this.map.arena).phases.length) {
      this.zoneAnnounced = z.phase;
      this.emit({ t: 'zone', phase: z.phase });
    }
    if (z.shrinking && z.phase !== this.zoneShrinkAnnounced) {
      this.zoneShrinkAnnounced = z.phase;
      this.emit({ t: 'announce', key: 'zoneShrink' });
    }
    // Éruptions
    const boost = this.time < this.eruptionBoostUntil;
    for (let vi = 0; vi < this.map.vents.length; vi++) {
      const v = this.map.vents[vi];
      if (ventState(v, this.time, boost) !== 2) continue;
      const last = this.ventHit.get(vi) ?? -99;
      if (this.time - last < 1) continue;
      this.ventHit.set(vi, this.time);
      this.emit({ t: 'eruption', x: v.x, y: v.y });
      for (const t of this.tributes) {
        if (!t.alive) continue;
        if ((t.x - v.x) ** 2 + (t.y - v.y) ** 2 < CB.eruptionRadius ** 2)
          this.damage(t, CB.eruptionDamage, ATTACKER_ENV, 'eruption', {});
      }
    }
    // Nuit
    const n = nightAt(pt);
    if (n.night && !this.wasNight) {
      this.emit({ t: 'nightfall', fallen: this.fallen.slice() });
      this.fallen = [];
    }
    this.wasNight = n.night;
  }

  // ===========================================================================
  //  Morts et victoire
  // ===========================================================================
  private processDeaths() {
    if (this.phase !== 'play') return;
    const dying = this.tributes.filter((t) => t.alive && t.hp <= 0);
    if (dying.length === 0) return;
    let alive = this.aliveCount();
    if (alive - dying.length <= 0) {
      // Tous les survivants tombent au même instant : celui qui a le moins de dégâts en excès survit.
      dying.sort((a, b) => b.hp - a.hp || b.kills - a.kills || b.damageDealt - a.damageDealt || a.id - b.id);
      const saved = dying.shift()!;
      saved.hp = 1;
    }
    for (const t of dying) {
      t.alive = false;
      t.hp = 0;
      t.deathTime = this.time;
      t.placement = alive;
      t.action = null;
      t.chargeT = -1;
      alive--;
      const killer = this.time - t.lastHitTime < 12 || t.lastHitBy < 0 ? t.lastHitBy : ATTACKER_ENV;
      t.killerId = killer;
      if (killer >= 0 && killer !== t.id) this.tributes[killer].kills++;
      this.dropAll(t);
      this.lastDeathTime = this.time;
      this.fallen.push(t.id);
      this.emit({ t: 'cannon', victim: t.id, killer, cause: (t as any).lastCause ?? 'unknown', left: alive });
    }
    if (alive <= 1) {
      const w = this.tributes.find((t) => t.alive);
      this.winner = w ? w.id : -1;
      if (w) w.placement = 1;
      this.phase = 'ended';
      this.endTime = this.time;
      this.emit({ t: 'win', id: this.winner });
    }
  }

  private dropAll(t: Tribute) {
    const drops: { id: I; n: number }[] = [];
    for (const s of t.inv) if (s.id !== I.NONE) drops.push({ id: s.id, n: s.n });
    if (t.arrows > 0) drops.push({ id: I.ARROWS, n: t.arrows });
    t.inv = emptyInventory();
    t.arrows = 0;
    drops.forEach((d, i) => {
      const a = (i / Math.max(1, drops.length)) * Math.PI * 2;
      this.spawnItem(d.id, d.n, t.x + Math.cos(a) * C.deathDropSpread, t.y + Math.sin(a) * C.deathDropSpread);
    });
  }

  // ===========================================================================
  //  Vision
  // ===========================================================================
  /** Rayon de vision d'un observateur à une position donnée. */
  viewRadius(x: number, y: number, base: number): number {
    let r = base;
    const n = nightAt(this.playTime);
    if (n.dark > 0) r = Math.min(r, base + (CONFIG.match.nightViewRadius + 2 * TILE - base) * n.dark);
    const ti = tileIndex(x, y);
    if (ti >= 0) {
      const b = this.map.biome[ti];
      if (b === Biome.SWAMP) r = Math.min(r, CONFIG.match.swampViewRadius + 2 * TILE);
      if (b === Biome.TUNDRA && this.time < this.blizzardUntil) r = Math.min(r, CONFIG.match.blizzardViewRadius + 2 * TILE);
    }
    for (const s of this.smokes) if ((x - s.x) ** 2 + (y - s.y) ** 2 < s.r * s.r) r = Math.min(r, 1.5 * TILE);
    return r;
  }

  /** La cible est-elle visible depuis (x, y) avec un rayon de vision `r` ? */
  canSee(x: number, y: number, r: number, t: { x: number; y: number; hidden?: boolean }): boolean {
    const d2 = (t.x - x) ** 2 + (t.y - y) ** 2;
    if (d2 > r * r) return false;
    if (t.hidden && d2 > CONFIG.tribute.camoVisibleRange ** 2) return false;
    for (const s of this.smokes)
      if ((t.x - s.x) ** 2 + (t.y - s.y) ** 2 < s.r * s.r && d2 > (1.5 * TILE) ** 2) return false;
    return true;
  }

  stats() {
    return this.tributes.map((t) => ({
      id: t.id, name: t.name, district: t.district, isBot: t.isBot, kills: t.kills,
      damage: Math.round(t.damageDealt), items: t.itemsFound,
      survived: Math.max(0, (t.alive ? (this.phase === 'ended' ? this.endTime : this.time) : t.deathTime) - this.gongTime),
      placement: t.alive ? (this.phase === 'ended' ? 1 : 0) : t.placement,
    }));
  }
}

export function makeTribute(id: number, p: PlayerSetup, x: number, y: number): Tribute {
  return {
    id, name: p.name, district: p.district, appearance: p.appearance, isBot: p.isBot, skins: p.skins,
    profile: p.profile ?? 'scavenger',
    x, y, vx: 0, vy: 0, kbx: 0, kby: 0, stamina: C.staminaMax, staminaDelay: 0, dodgeT: 0, dodgeCd: 0, dodgeDx: 0, dodgeDy: 0,
    aim: 0, alive: true, hp: C.maxHp, armor: 0, energy: 100, hydration: 100,
    inv: emptyInventory(), slot: 0, arrows: 0, atkCd: 0, chargeT: -1, action: null,
    bleedT: 0, poisonT: 0, stunT: 0, flashT: 0, lastAttackT: -99, starveAcc: 0, cactusCd: 0, drinkCd: 0,
    hidden: false, swimming: false, animKind: 0, animT: 0, prevButtons: 0, lastInput: 0,
    kills: 0, damageDealt: 0, itemsFound: 0, deathTime: 0, placement: 0, killerId: -1, lastHitBy: -1, lastHitTime: -99,
    connected: true, disconnectT: 0,
  };
}

export { B_ATTACK, B_ALT };
