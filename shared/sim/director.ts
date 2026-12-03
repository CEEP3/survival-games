// Les Organisateurs : directeur d'arène qui relance l'action.
import { CONFIG, TILE, MAP_TILES } from '../config';
import { I } from '../items';
import { Biome, G, GROUND, OBJECT } from '../tiles';
import { Rng } from '../rng';
import type { Game } from './game';
import type { Tribute } from './types';

const D = CONFIG.director;

type Pending = { at: number; run: () => void };

export class Director {
  private rng: Rng;
  private lastEvent = -999;
  private nextSponsor: number;
  private feastDone = false;
  private pending: Pending[] = [];
  constructor(private game: Game) {
    this.rng = new Rng(game.settings.seed ^ 0xd1ec);
    this.nextSponsor = this.rng.range(D.sponsorIntervalMin, D.sponsorIntervalMax);
  }

  update(_dt: number) {
    const g = this.game;
    const pt = g.playTime;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (g.time >= this.pending[i].at) {
        const p = this.pending[i];
        this.pending.splice(i, 1);
        p.run();
      }
    }
    if (pt >= this.nextSponsor) {
      this.nextSponsor = pt + this.rng.range(D.sponsorIntervalMin, D.sponsorIntervalMax);
      this.sponsor();
    }
    const quiet = g.time - g.lastDeathTime > D.quietTime;
    if (pt > D.firstEventMin && quiet && g.time - this.lastEvent > D.eventCooldown && g.aliveCount() > 1) {
      this.lastEvent = g.time;
      this.triggerRandom();
    }
  }

  private available(): string[] {
    const g = this.game;
    const b = g.map.sectorBiomes;
    const list = ['pack', 'toxic', 'sponsorRain'];
    if (!this.feastDone && g.playTime > D.feastMinTime) list.push('feast', 'feast');
    if (b.includes(Biome.FOREST) || b.includes(Biome.SAVANNA) || b.includes(Biome.PLAIN)) list.push('fire', 'fire');
    if (b.includes(Biome.VOLCANIC) && g.map.vents.length) list.push('eruption');
    if (b.includes(Biome.TUNDRA)) list.push('blizzard');
    return list;
  }

  triggerRandom() {
    const ev = this.rng.pick(this.available());
    this.trigger(ev);
  }

  trigger(ev: string): void {
    const g = this.game;
    switch (ev) {
      case 'feast': {
        this.feastDone = true;
        g.emit({ t: 'announce', key: 'feastSoon' });
        this.pending.push({
          at: g.time + 8,
          run: () => {
            const loot = [I.MEDKIT, I.MEDKIT, I.VEST, I.BOW, I.ARROWS, I.ARROWS, I.SPEAR, I.AXE, I.RATIONS, I.GOURD];
            if (this.rng.chance(0.5)) loot.push(I.TRIDENT);
            loot.forEach((it, k) => {
              const a = (k / loot.length) * Math.PI * 2;
              g.spawnItem(it, it === I.ARROWS ? 5 : 1, g.map.cx - 8 + Math.cos(a) * 30, g.map.cy + 8 + Math.sin(a) * 22);
            });
            g.emit({ t: 'announce', key: 'feast' });
          },
        });
        break;
      }
      case 'fire': {
        const target = this.pickPassive((t) => {
          const b = this.biomeAt(t.x, t.y);
          return b === Biome.FOREST || b === Biome.SAVANNA || b === Biome.PLAIN;
        });
        if (!target) return this.trigger('pack');
        const dir = this.rng.int(0, 3);
        const dx = dir === 0 ? 1 : dir === 1 ? -1 : 0;
        const dy = dir === 2 ? 1 : dir === 3 ? -1 : 0;
        g.hazards.push({
          id: g.newId(), kind: 'fire', x: target.x - dx * 13 * TILE, y: target.y - dy * 13 * TILE, dx, dy,
          len: D.fireWallLength, until: g.time + D.fireWallDuration,
        });
        g.emit({ t: 'announce', key: 'fireWall' });
        break;
      }
      case 'toxic': {
        const target = this.pickPassive();
        if (!target) return;
        const a = this.rng.next() * Math.PI * 2;
        const sx = target.x + Math.cos(a) * 16 * TILE;
        const sy = target.y + Math.sin(a) * 16 * TILE;
        const len = Math.sqrt((target.x - sx) ** 2 + (target.y - sy) ** 2);
        g.hazards.push({
          id: g.newId(), kind: 'toxic', x: sx, y: sy, dx: (target.x - sx) / len, dy: (target.y - sy) / len,
          len: D.toxicFogRadius, until: g.time + D.toxicFogDuration,
        });
        g.emit({ t: 'announce', key: 'toxicFog' });
        break;
      }
      case 'pack': {
        const target = this.pickPassive();
        if (!target) return;
        const n = this.rng.int(D.muttCount[0], D.muttCount[1]);
        let spawned = 0;
        for (let tries = 0; tries < 60 && spawned < n; tries++) {
          const a = this.rng.next() * Math.PI * 2;
          const r = this.rng.range(8, 11) * TILE;
          const x = target.x + Math.cos(a) * r;
          const y = target.y + Math.sin(a) * r;
          if (this.walkable(x, y)) {
            g.spawnMutt(x, y);
            spawned++;
          }
        }
        if (spawned) g.emit({ t: 'announce', key: 'pack' });
        break;
      }
      case 'eruption':
        g.eruptionBoostUntil = g.time + D.eruptionEventDuration;
        g.emit({ t: 'announce', key: 'eruption' });
        break;
      case 'blizzard':
        g.blizzardUntil = g.time + D.blizzardDuration;
        g.emit({ t: 'announce', key: 'blizzard' });
        break;
      case 'sponsorRain':
        g.emit({ t: 'announce', key: 'organizers' });
        this.sponsor();
        this.sponsor();
        break;
    }
  }

  /** Colis de sponsor : cible les Tributs spectaculaires ou en difficulté. */
  sponsor(forced?: Tribute, byName?: string) {
    const g = this.game;
    const alive = g.tributes.filter((t) => t.alive);
    if (!alive.length) return;
    const target = forced ?? this.rng.weighted(alive.map((t) => [t, 1 + t.kills * 2 + (t.hp < 45 ? 3 : 0)] as const));
    let x = target.x;
    let y = target.y;
    for (let tries = 0; tries < 30; tries++) {
      const a = this.rng.next() * Math.PI * 2;
      const r = this.rng.range(3, 6) * TILE;
      const nx = target.x + Math.cos(a) * r;
      const ny = target.y + Math.sin(a) * r;
      if (this.walkable(nx, ny)) {
        x = nx;
        y = ny;
        break;
      }
    }
    const items: I[] = [];
    if (target.hp < 50) items.push(this.rng.chance(0.6) ? I.MEDKIT : I.BANDAGE);
    if (target.inv.some((s) => s.id === I.BOW) && target.arrows < 5) items.push(I.ARROWS);
    if (items.length < 2)
      items.push(this.rng.weighted([[I.TRIDENT, 2], [I.SPEAR, 3], [I.AXE, 3], [I.BOW, 2], [I.VEST, 3], [I.MEDKIT, 2]] as const));
    g.parachutes.push({ id: g.newId(), x, y, land: g.time + D.parachuteFall, items });
    if (byName) g.emit({ t: 'announce', key: 'sponsorBy', params: { d: target.district + 1, name: byName } });
    else g.emit({ t: 'announce', key: 'sponsor', params: { d: target.district + 1 } });
  }

  /** Débogage uniquement : impose la cible des événements (mode Solo avec ?debug). */
  forceTarget: Tribute | null = null;

  private pickPassive(filter?: (t: Tribute) => boolean): Tribute | null {
    if (this.forceTarget?.alive) return this.forceTarget;
    const alive = this.game.tributes.filter((t) => t.alive && (!filter || filter(t)));
    if (!alive.length) return null;
    alive.sort((a, b) => a.damageDealt + a.kills * 40 - (b.damageDealt + b.kills * 40));
    return alive[Math.min(alive.length - 1, this.rng.int(0, 1))];
  }

  private biomeAt(x: number, y: number) {
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    if (tx < 0 || ty < 0 || tx >= MAP_TILES || ty >= MAP_TILES) return -1;
    return this.game.map.biome[ty * MAP_TILES + tx];
  }

  walkable(x: number, y: number) {
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    if (tx < 2 || ty < 2 || tx >= MAP_TILES - 2 || ty >= MAP_TILES - 2) return false;
    const i = ty * MAP_TILES + tx;
    const m = this.game.map;
    const gr = m.ground[i];
    return !!m.reach[i] && !GROUND[gr].solid && !GROUND[gr].water && gr !== G.LAVA && !OBJECT[m.obj[i]].solid;
  }
}
