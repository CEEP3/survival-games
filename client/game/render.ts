// Rendu du monde : sol en chunks mis en cache, décor trié en Y (culling + pooling), Tributs, effets, nuit, zone.
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { CONFIG, MAP_TILES, TILE, DISTRICT_COLORS } from '@shared/config';
import { G, O, GROUND, Biome } from '@shared/tiles';
import { I } from '@shared/items';
import { hash2 } from '@shared/rng';
import { zoneAt, nightAt, ventState } from '@shared/sim/world';
import type { RosterEntry, SnapTribute } from '@shared/protocol';
import { TF_BOT, TF_CHARGE, TF_DODGE, TF_FLASH, TF_HIDDEN, TF_STUN, TF_SWIM, TF_USE } from '@shared/protocol';
import { canvasTexture, makeCanvas, px, rect, shade, noise2 } from '../gfx/pixel';
import { groundSheet } from '../gfx/tiles';
import { objectSprite, chestSprite, effects, type Spr } from '../gfx/sprites';
import { tributeSheet, FW, FH } from '../gfx/character';
import { itemAtlas, gripOf } from '../gfx/items';
import { weaponIcon } from '../gfx/skins';
import { textTexture } from '../gfx/font';
import { prefs } from '../settings';
import { sampleAt, type ClientState } from './state';

const CHUNK = 16; // tuiles par chunk
const NCH = MAP_TILES / CHUNK;

// --- Particules ------------------------------------------------------------------------
interface Particle {
  s: Sprite;
  vx: number;
  vy: number;
  g: number;
  life: number;
  max: number;
  fade: boolean;
}

// --- Vue d'un Tribut ---------------------------------------------------------------------
class TributeView {
  c = new Container();
  shadow: Sprite;
  body = new Sprite();
  weapon = new Sprite();
  name: Sprite;
  bar = new Graphics();
  frames: Texture[][];
  walkT = 0;
  lastX = NaN;
  lastY = NaN;
  hpShow = 0;
  lastHp = 100;
  speed = 0;
  constructor(public entry: RosterEntry, isLocal: boolean) {
    const sh = tributeSheet(entry.appearance, entry.district);
    this.frames = sh.frames;
    this.shadow = new Sprite(effects().shadow.tex);
    this.shadow.anchor.set(0.5);
    this.body.anchor.set(0.5, 1);
    this.weapon.anchor.set(0.5);
    const color = DISTRICT_COLORS[entry.district];
    this.name = new Sprite(textTexture(entry.name + (entry.isBot ? ' ·BOT' : ''), shade(color, 0.35), { outline: 0x120a18 }));
    this.name.anchor.set(0.5, 1);
    this.name.visible = !isLocal;
    this.c.addChild(this.shadow, this.weapon, this.body, this.name, this.bar);
  }

  update(x: number, y: number, aim: number, t: SnapTribute, dt: number, time: number) {
    if (!Number.isNaN(this.lastX)) {
      const d = Math.hypot(x - this.lastX, y - this.lastY);
      this.speed = this.speed * 0.7 + (d / Math.max(dt, 0.001)) * 0.3;
    }
    this.lastX = x;
    this.lastY = y;
    const moving = this.speed > 12;
    if (moving) this.walkT += dt * (this.speed > 80 ? 11 : 8);
    // direction selon la visée
    const a = Math.atan2(Math.sin(aim), Math.cos(aim));
    let dir: number;
    let flip = false;
    if (a > Math.PI / 4 && a < (3 * Math.PI) / 4) dir = 0;
    else if (a < -Math.PI / 4 && a > (-3 * Math.PI) / 4) dir = 1;
    else {
      dir = 2;
      flip = Math.cos(a) < 0;
    }
    let frame: number;
    const swim = (t.flags & TF_SWIM) !== 0;
    if ((t.flags & TF_FLASH) && Math.floor(time * 20) % 2 === 0) frame = 9;
    else if (t.flags & TF_CHARGE) frame = 7;
    else if (t.animT > 0 && t.anim === 1) frame = 6;
    else if (t.animT > 0 && t.anim === 2) frame = 7;
    else if (t.animT > 0 && t.anim === 3) frame = 8;
    else if (moving && !swim) frame = 2 + (Math.floor(this.walkT) % 4);
    else frame = Math.floor(time * 1.6 + this.entry.id) % 2;
    this.body.texture = this.frames[dir][frame];
    this.body.scale.x = flip ? -1 : 1;
    this.c.position.set(Math.round(x), Math.round(y));
    const bob = swim ? 7 : 0;
    this.body.position.set(0, 5 + bob);
    this.shadow.position.set(0, 5);
    this.shadow.visible = !swim;
    // camouflage / esquive / immobilisation
    let alpha = 1;
    if (t.flags & TF_HIDDEN) alpha = 0.5;
    if (t.flags & TF_DODGE) alpha = 0.7;
    this.body.alpha = alpha;
    this.body.tint = t.flags & TF_STUN ? 0xc8d8ff : 0xffffff;
    // arme tenue
    const held = t.held;
    const showWeapon = held !== I.FISTS && held !== I.NONE && !swim && !(t.flags & TF_USE);
    this.weapon.visible = showWeapon;
    if (showWeapon) {
      this.weapon.texture = weaponIcon(held, this.entry.skins).tex ?? Texture.EMPTY;
      const [gx, gy] = gripOf(held);
      this.weapon.anchor.set(gx / 16, gy / 16);
      const left = Math.cos(aim) < 0;
      this.weapon.scale.y = left ? -1 : 1;
      let rot = aim + (left ? -Math.PI / 4 : Math.PI / 4);
      if (t.animT > 0 && t.anim === 1) {
        // arc de frappe
        const k = t.animT; // 1 → 0
        rot += (left ? -1 : 1) * (k - 0.5) * 2.4;
      }
      if (held === I.BOW) rot = aim + (left ? -Math.PI / 4 : Math.PI / 4);
      this.weapon.rotation = rot;
      const hx = Math.cos(aim) * 5;
      const hy = Math.sin(aim) * 3 + 1 + bob;
      this.weapon.position.set(Math.round(hx), Math.round(hy));
      // derrière le corps quand on vise vers le haut
      const behind = dir === 1;
      this.c.setChildIndex(this.weapon, behind ? 1 : 2);
      this.weapon.alpha = alpha;
    }
    // barre de PV (affichée après un coup)
    if (t.hp < this.lastHp - 0.5) this.hpShow = 2.5;
    this.lastHp = t.hp;
    this.hpShow -= dt;
    this.name.position.set(0, -FH + 4 + bob);
    this.name.alpha = alpha;
    this.bar.clear();
    if (this.hpShow > 0 && this.name.visible) {
      const w = 16;
      this.bar.rect(-w / 2, -FH + 5 + bob, w, 2).fill(0x1a1020);
      this.bar.rect(-w / 2, -FH + 5 + bob, Math.max(0, Math.round((w * t.hp) / 100)), 2).fill(t.hp > 50 ? 0x6fcf5a : t.hp > 25 ? 0xf2c14e : 0xe05a4a);
    }
    this.c.zIndex = y + 5;
  }
}

export class WorldRenderer {
  root = new Container();
  world = new Container();
  private groundL = new Container();
  private decals = new Container();
  private sorted = new Container({ sortableChildren: true });
  private roofsL = new Container();
  private fx = new Container();
  private overlay = new Container();
  private zoneG = new Graphics();
  private chunks = new Map<number, Sprite>();
  private objSprites = new Map<number, Sprite>();
  private objPool: Sprite[] = [];
  private chests: Sprite[] = [];
  private tviews = new Map<number, TributeView>();
  private mviews = new Map<number, Sprite>();
  private pviews = new Map<number, Sprite>();
  private iviews = new Map<number, Sprite>();
  private pools = new Map<string, Sprite[]>();
  private used: Sprite[] = [];
  private particles: Particle[] = [];
  private roofs: { s: Sprite; x0: number; y0: number; x1: number; y1: number }[] = [];
  private horn: Sprite;
  private dark: Sprite;
  private darkRects = new Graphics();
  private fogS: Sprite;
  private fogRects = new Graphics();
  private flashG = new Graphics();
  private view = { x0: -1, y0: -1, x1: -1, y1: -1 };
  cam = { x: 0, y: 0 };
  w = 480;
  h = 270;
  private shakeAmp = 0;
  private time = 0;
  private sheet: HTMLCanvasElement;
  private ventPhase = new Map<number, number>();
  private flashA = 0;
  private fogAlpha = 0;
  private corpses: { s: Sprite; t: number }[] = [];
  dmgNumbers: { s: Sprite; t: number; vy: number }[] = [];

  constructor(private st: ClientState) {
    this.sheet = groundSheet();
    this.world.addChild(this.groundL, this.decals, this.sorted, this.roofsL, this.fx, this.zoneG);
    this.root.addChild(this.world, this.overlay);
    // Corne d'Abondance (sprite unique)
    const hs = objectSprite(O.HORN)!;
    this.horn = this.sprite(hs);
    this.horn.position.set(st.map.cx - 8, st.map.cy);
    this.horn.zIndex = st.map.cy;
    this.sorted.addChild(this.horn);
    // coffres
    for (const ch of st.map.chests) {
      const s = this.sprite(chestSprite(ch.tier, !!st.chestOpen[ch.id]));
      s.position.set(ch.x, ch.y + 5);
      s.zIndex = ch.y + 5;
      s.visible = false;
      this.sorted.addChild(s);
      this.chests.push(s);
    }
    // toits
    for (const b of st.map.buildings) {
      const tex = roofTexture(b.w, b.h);
      const s = new Sprite(tex);
      s.position.set(b.x * TILE - 2, b.y * TILE - 12);
      this.roofsL.addChild(s);
      this.roofs.push({ s, x0: b.x * TILE, y0: b.y * TILE - 8, x1: (b.x + b.w) * TILE, y1: (b.y + b.h) * TILE });
    }
    // voiles nuit / brume
    const holeTex = canvasTexture(holeCanvas());
    this.dark = new Sprite(holeTex);
    this.dark.anchor.set(0.5);
    this.dark.tint = 0x05030c;
    this.fogS = new Sprite(holeTex);
    this.fogS.anchor.set(0.5);
    this.overlay.addChild(this.fogS, this.fogRects, this.dark, this.darkRects, this.flashG);
  }

  private sprite(s: Spr) {
    const sp = new Sprite(s.tex);
    sp.anchor.set(s.ax / s.tex.width, s.ay / s.tex.height);
    return sp;
  }

  /** Sprite temporaire de la frame (rendu immédiat). */
  private temp(key: string, tex: Texture, layer: Container): Sprite {
    let pool = this.pools.get(key);
    if (!pool) this.pools.set(key, (pool = []));
    let s = pool.pop();
    if (!s) {
      s = new Sprite(tex);
      (s as any)._pool = key;
    }
    s.texture = tex;
    s.visible = true;
    s.alpha = 1;
    s.rotation = 0;
    s.scale.set(1);
    s.tint = 0xffffff;
    s.anchor.set(0.5);
    if (s.parent !== layer) layer.addChild(s);
    this.used.push(s);
    return s;
  }

  private releaseTemps() {
    for (const s of this.used) {
      s.visible = false;
      this.pools.get((s as any)._pool)!.push(s);
    }
    this.used = [];
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
  }

  shake(amount: number) {
    if (prefs.shake) this.shakeAmp = Math.max(this.shakeAmp, amount);
  }

  flash(a = 0.35) {
    this.flashA = Math.max(this.flashA, a);
  }

  // =========================================================================
  //  Sol : chunks de 16×16 tuiles dessinés une fois puis mis en cache
  // =========================================================================
  private chunk(cx: number, cy: number): Sprite {
    const key = cy * NCH + cx;
    let s = this.chunks.get(key);
    if (s) return s;
    const [c, ctx] = makeCanvas(CHUNK * TILE, CHUNK * TILE);
    const m = this.st.map;
    const N = MAP_TILES;
    const g = (x: number, y: number) => (x < 0 || y < 0 || x >= N || y >= N ? G.FORCEFIELD : m.ground[y * N + x]);
    for (let ty = 0; ty < CHUNK; ty++)
      for (let tx = 0; tx < CHUNK; tx++) {
        const x = cx * CHUNK + tx;
        const y = cy * CHUNK + ty;
        const gi = g(x, y);
        const v = Math.floor(hash2(x, y, 7) * 4);
        ctx.drawImage(this.sheet, v * 16, gi * 16, 16, 16, tx * 16, ty * 16, 16, 16);
        const ox = tx * 16;
        const oy = ty * 16;
        const isWater = (k: number) => k === G.WATER || k === G.WATER_DEEP;
        if (isWater(gi)) {
          // écume sur les rives
          const foam = 0xd8f0fc;
          if (!isWater(g(x, y - 1)) && g(x, y - 1) !== G.BRIDGE) for (let k = 0; k < 16; k += 2) px(ctx, ox + k, oy, foam);
          if (!isWater(g(x, y + 1)) && g(x, y + 1) !== G.BRIDGE) for (let k = 1; k < 16; k += 2) px(ctx, ox + k, oy + 15, foam);
          if (!isWater(g(x - 1, y)) && g(x - 1, y) !== G.BRIDGE) for (let k = 0; k < 16; k += 2) px(ctx, ox, oy + k, foam);
          if (!isWater(g(x + 1, y)) && g(x + 1, y) !== G.BRIDGE) for (let k = 1; k < 16; k += 2) px(ctx, ox + 15, oy + k, foam);
        }
        if (gi === G.CLIFF) {
          // face de falaise quand la tuile du dessous est praticable
          if (g(x, y + 1) !== G.CLIFF) {
            rect(ctx, ox, oy + 8, 16, 8, 0x5e3a28);
            rect(ctx, ox, oy + 8, 16, 1, 0xc08a62);
            for (let k = 0; k < 16; k += 3) rect(ctx, ox + k + (x % 2), oy + 10, 1, 5, 0x4a2c1e);
            rect(ctx, ox, oy + 15, 16, 1, 0x2a1810);
          }
          if (g(x, y - 1) !== G.CLIFF) rect(ctx, ox, oy, 16, 1, 0xd09a70);
        } else if (g(x, y - 1) === G.CLIFF) {
          // ombre au pied de la falaise
          for (let k = 0; k < 16; k++) if ((k + y) % 2 === 0) px(ctx, ox + k, oy, 0x000000, 0.25);
        }
        if (gi === G.LAVA) {
          // bord de lave lumineux
          for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
            if (g(x + dx, y + dy) === G.LAVA) continue;
            for (let k = 0; k < 16; k++) {
              const pxX = dx === 0 ? ox + k : dx < 0 ? ox : ox + 15;
              const pxY = dy === 0 ? oy + k : dy < 0 ? oy : oy + 15;
              px(ctx, pxX, pxY, 0x2a1810);
            }
          }
        }
        if (gi === G.FORCEFIELD && g(x, y + 1) !== G.FORCEFIELD && y < N - 1) rect(ctx, ox, oy + 14, 16, 2, 0x8ab0ff);
      }
    s = new Sprite(canvasTexture(c));
    s.position.set(cx * CHUNK * TILE, cy * CHUNK * TILE);
    this.groundL.addChild(s);
    this.chunks.set(key, s);
    return s;
  }

  // =========================================================================
  //  Décor : sprites créés à la demande pour les tuiles visibles (recyclés)
  // =========================================================================
  private objSprite(i: number): Sprite | null {
    const m = this.st.map;
    const o = m.obj[i];
    if (o === O.NONE || o === O.HORN) return null;
    const x = i % MAP_TILES;
    const y = Math.floor(i / MAP_TILES);
    if (o === O.TOWER) {
      // un seul sprite pour la tour 2×2 (ancré sur la tuile haut-gauche)
      if (m.obj[i - 1] === O.TOWER || m.obj[i - MAP_TILES] === O.TOWER) return null;
    }
    const spr = objectSprite(o, Math.floor(hash2(x, y, 3) * 3));
    if (!spr) return null;
    const s = this.objPool.pop() ?? new Sprite();
    s.texture = spr.tex;
    s.anchor.set(spr.ax / spr.tex.width, spr.ay / spr.tex.height);
    s.visible = true;
    s.alpha = 1;
    if (o === O.TOWER) {
      s.position.set(x * TILE + TILE, (y + 2) * TILE);
      s.zIndex = (y + 2) * TILE - 4;
    } else {
      s.position.set(x * TILE + 8, y * TILE + 16);
      s.zIndex = y * TILE + (o === O.FLATROCK || o === O.STUMP || o === O.BONES || o === O.MUSHROOM ? 2 : 12);
    }
    this.sorted.addChild(s);
    return s;
  }

  private updateView(cx: number, cy: number) {
    const m = 2;
    const x0 = Math.max(0, Math.floor((cx - this.w / 2) / TILE) - m);
    const y0 = Math.max(0, Math.floor((cy - this.h / 2) / TILE) - m);
    const x1 = Math.min(MAP_TILES - 1, Math.floor((cx + this.w / 2) / TILE) + m);
    const y1 = Math.min(MAP_TILES - 1, Math.floor((cy + this.h / 2) / TILE) + m + 3);
    // tuiles modifiées (arbres abattus, buissons coupés)
    for (const i of this.st.objDirty) {
      const s = this.objSprites.get(i);
      if (s) {
        s.visible = false;
        this.objPool.push(s);
        this.objSprites.delete(i);
      }
      const tx = i % MAP_TILES;
      const ty = Math.floor(i / MAP_TILES);
      if (tx >= x0 && tx <= x1 && ty >= y0 && ty <= y1) {
        const ns = this.objSprite(i);
        if (ns) this.objSprites.set(i, ns);
      }
      this.particlesAt(tx * TILE + 8, ty * TILE + 8, 6, [0x4a8a3a, 0x7a4e2a, 0x6dbb4a], 30);
    }
    this.st.objDirty = [];
    const v = this.view;
    if (v.x0 === x0 && v.y0 === y0 && v.x1 === x1 && v.y1 === y1) return;
    for (const [i, s] of this.objSprites) {
      const tx = i % MAP_TILES;
      const ty = Math.floor(i / MAP_TILES);
      if (tx < x0 || tx > x1 || ty < y0 || ty > y1) {
        s.visible = false;
        this.objPool.push(s);
        this.objSprites.delete(i);
      }
    }
    for (let ty = y0; ty <= y1; ty++)
      for (let tx = x0; tx <= x1; tx++) {
        const i = ty * MAP_TILES + tx;
        if (this.objSprites.has(i)) continue;
        const s = this.objSprite(i);
        if (s) this.objSprites.set(i, s);
      }
    this.view = { x0, y0, x1, y1 };
    // chunks visibles
    for (const s of this.chunks.values()) s.visible = false;
    for (let cy2 = Math.floor(y0 / CHUNK); cy2 <= Math.floor(y1 / CHUNK); cy2++)
      for (let cx2 = Math.floor(x0 / CHUNK); cx2 <= Math.floor(x1 / CHUNK); cx2++) this.chunk(cx2, cy2).visible = true;
  }

  // =========================================================================
  //  Particules
  // =========================================================================
  particlesAt(x: number, y: number, n: number, colors: number[], speed = 40, gravity = 60, life = 0.6) {
    const lvl = prefs.particles;
    if (lvl === 0) return;
    const count = lvl === 1 ? Math.ceil(n * 0.4) : n;
    for (let k = 0; k < count; k++) {
      if (this.particles.length > 400) break;
      const s = this.poolGet('p', effects().dot.tex, this.fx);
      s.tint = colors[k % colors.length];
      s.scale.set(Math.random() < 0.5 ? 0.5 : 1);
      s.position.set(x, y);
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({ s, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - speed * 0.4, g: gravity, life: 0, max: life * (0.6 + Math.random() * 0.8), fade: true });
    }
  }

  private poolGet(key: string, tex: Texture, layer: Container): Sprite {
    let pool = this.pools.get(key);
    if (!pool) this.pools.set(key, (pool = []));
    const s = pool.pop() ?? new Sprite(tex);
    (s as any)._pool = key;
    s.texture = tex;
    s.visible = true;
    s.alpha = 1;
    s.anchor.set(0.5);
    if (s.parent !== layer) layer.addChild(s);
    return s;
  }

  damageNumber(x: number, y: number, n: number, color: number) {
    if (!prefs.damageNumbers) return;
    const s = new Sprite(textTexture(String(n), color, { outline: 0x120a18 }));
    s.anchor.set(0.5, 1);
    s.position.set(Math.round(x + (Math.random() - 0.5) * 6), Math.round(y - 14));
    this.fx.addChild(s);
    this.dmgNumbers.push({ s, t: 0, vy: -26 });
  }

  corpse(id: number, x: number, y: number) {
    const v = this.tviews.get(id);
    const entry = this.st.roster[id];
    if (!entry) return;
    const frames = v?.frames ?? tributeSheet(entry.appearance, entry.district).frames;
    const s = new Sprite(frames[0][9]);
    s.anchor.set(0.5, 0.5);
    s.position.set(Math.round(x), Math.round(y));
    s.rotation = Math.PI / 2;
    s.zIndex = y;
    this.sorted.addChild(s);
    this.corpses.push({ s, t: 0 });
    this.particlesAt(x, y, 14, [0xd94141, 0xf4efe6, 0x8a8296], 50);
  }

  // =========================================================================
  //  Image
  // =========================================================================
  render(dt: number, localPos: { x: number; y: number } | null, localAim: number) {
    this.time += dt;
    const st = this.st;
    const snap = st.snap;
    if (!snap) return;
    this.releaseTemps();
    const rt = st.renderTime();
    const followId = snap.follow;

    // position de la caméra
    let fx = snap.me.x;
    let fy = snap.me.y;
    if (localPos && followId === st.you) {
      fx = localPos.x;
      fy = localPos.y;
    } else {
      const tr = st.tributes.get(followId);
      const sm = tr ? sampleAt(tr.hist, rt) : null;
      if (sm) {
        fx = sm.x;
        fy = sm.y;
      }
    }
    const camX = Math.max(this.w / 2, Math.min(MAP_TILES * TILE - this.w / 2, fx));
    const camY = Math.max(this.h / 2, Math.min(MAP_TILES * TILE - this.h / 2, fy));
    this.cam.x += (camX - this.cam.x) * (Math.abs(camX - this.cam.x) > 200 ? 1 : Math.min(1, dt * 14));
    this.cam.y += (camY - this.cam.y) * (Math.abs(camY - this.cam.y) > 200 ? 1 : Math.min(1, dt * 14));
    let sx = 0;
    let sy = 0;
    if (this.shakeAmp > 0.1) {
      sx = (Math.random() - 0.5) * this.shakeAmp * 2;
      sy = (Math.random() - 0.5) * this.shakeAmp * 2;
      this.shakeAmp *= Math.pow(0.02, dt);
    }
    this.world.position.set(Math.round(this.w / 2 - this.cam.x + sx), Math.round(this.h / 2 - this.cam.y + sy));
    this.updateView(this.cam.x, this.cam.y);

    // coffres
    st.map.chests.forEach((ch, i) => {
      const s = this.chests[i];
      const vis = Math.abs(ch.x - this.cam.x) < this.w / 2 + 32 && Math.abs(ch.y - this.cam.y) < this.h / 2 + 32;
      s.visible = vis;
      if (vis && st.chestOpen[ch.id] && !(s as any)._open) {
        (s as any)._open = true;
        const spr = chestSprite(ch.tier, true);
        s.texture = spr.tex;
        this.particlesAt(ch.x, ch.y, 10, [0xf2c14e, 0xfff0b0], 40);
      }
    });

    // Tributs
    const seen = new Set<number>();
    for (const [id, tr] of st.tributes) {
      if (!st.visible(tr) || st.dead.has(id)) continue;
      const entry = st.roster[id];
      if (!entry) continue;
      let v = this.tviews.get(id);
      if (!v) {
        v = new TributeView(entry, id === st.you);
        this.tviews.set(id, v);
        this.sorted.addChild(v.c);
      }
      let x: number;
      let y: number;
      let aim: number;
      if (id === st.you && localPos && followId === st.you) {
        x = localPos.x;
        y = localPos.y;
        aim = localAim;
      } else {
        const sm = sampleAt(tr.hist, rt);
        if (!sm) continue;
        x = sm.x;
        y = sm.y;
        aim = sm.a;
      }
      v.c.visible = true;
      v.update(x, y, aim, tr.last, dt, this.time);
      seen.add(id);
      // poussière de course / éclaboussures
      if (v.speed > 85 && Math.random() < dt * 14) this.particlesAt(x, y + 5, 1, [0xc8b890, 0xa89870], 10, 20, 0.4);
      if (tr.last.flags & TF_SWIM && v.speed > 10 && Math.random() < dt * 8) this.particlesAt(x, y + 4, 1, [0xd8f0fc, 0x8ac8f0], 14, 30, 0.4);
    }
    for (const [id, v] of this.tviews) if (!seen.has(id)) v.c.visible = false;

    // créatures
    const seenM = new Set<number>();
    for (const [id, tr] of st.mutts) {
      if (!st.visible(tr)) continue;
      const sm = sampleAt(tr.hist, rt);
      if (!sm) continue;
      let s = this.mviews.get(id);
      if (!s) {
        s = this.sprite(effects().mutt0);
        this.mviews.set(id, s);
        this.sorted.addChild(s);
      }
      s.visible = true;
      s.texture = Math.floor(this.time * 10) % 2 ? effects().mutt1.tex : effects().mutt0.tex;
      s.scale.x = Math.cos(sm.a) < 0 ? -1 : 1;
      s.position.set(Math.round(sm.x), Math.round(sm.y + 6));
      s.zIndex = sm.y + 6;
      s.tint = tr.last.flash ? 0xff8080 : 0xffffff;
      seenM.add(id);
    }
    for (const [id, s] of this.mviews)
      if (!seenM.has(id)) {
        s.destroy();
        this.mviews.delete(id);
      }

    // projectiles
    const seenP = new Set<number>();
    for (const [id, tr] of st.projectiles) {
      if (!st.visible(tr)) continue;
      const sm = sampleAt(tr.hist, rt);
      if (!sm) continue;
      let s = this.pviews.get(id);
      const item = tr.last.item;
      if (!s) {
        if (item === I.ARROWS) s = this.sprite(effects().arrow);
        else if (item === I.SLING) s = this.sprite(effects().stone);
        else {
          s = new Sprite(itemAtlas().icons[item]);
          s.anchor.set(0.5);
        }
        this.pviews.set(id, s);
        this.fx.addChild(s);
      }
      s.position.set(Math.round(sm.x), Math.round(sm.y - 4));
      if (item === I.ARROWS) s.rotation = sm.a;
      else if (item === I.DAGGER) s.rotation += dt * 18;
      else if (item !== I.SLING) s.rotation = sm.a + Math.PI / 4;
      seenP.add(id);
    }
    for (const [id, s] of this.pviews)
      if (!seenP.has(id)) {
        s.destroy();
        this.pviews.delete(id);
      }

    // objets au sol
    const at = itemAtlas();
    for (const [id, it] of st.items) {
      let s = this.iviews.get(id);
      if (!s) {
        s = new Sprite(it.item === I.GOURD && it.n === 0 ? at.gourdEmpty : at.icons[it.item] ?? Texture.EMPTY);
        s.anchor.set(0.5, 0.75);
        this.decals.addChild(s);
        this.iviews.set(id, s);
      }
      s.position.set(Math.round(it.x), Math.round(it.y + Math.sin(this.time * 3 + id) * 1.2));
      const sh = this.temp('ishadow', effects().shadow.tex, this.decals);
      sh.position.set(Math.round(it.x), Math.round(it.y + 4));
      sh.scale.set(0.8);
      this.decals.setChildIndex(sh, 0);
    }
    for (const [id, s] of this.iviews)
      if (!st.items.has(id)) {
        s.destroy();
        this.iviews.delete(id);
      }

    // pièges
    for (const tr of snap.traps) {
      const s = this.temp('trap', effects().snare.tex, this.decals);
      s.position.set(Math.round(tr.x), Math.round(tr.y));
      s.alpha = tr.mine ? 0.9 : 0.55;
    }

    // bouches de lave
    const boost = (snap.flags & 2) !== 0;
    const stime = st.serverNow();
    st.map.vents.forEach((v, vi) => {
      if (Math.abs(v.x - this.cam.x) > this.w / 2 + 48 || Math.abs(v.y - this.cam.y) > this.h / 2 + 48) return;
      const state = ventState(v, stime, boost);
      if (state === 1) {
        const s = this.temp('ring', effects().ring.tex, this.decals);
        s.position.set(Math.round(v.x), Math.round(v.y));
        s.scale.set((CONFIG.combat.eruptionRadius / 22) * (0.9 + Math.sin(this.time * 12) * 0.1));
        s.tint = 0xff5030;
        s.alpha = 0.5 + Math.sin(this.time * 14) * 0.3;
      }
      if (state === 2) {
        const c = this.temp('crack', effects().crack.tex, this.decals);
        c.position.set(Math.round(v.x), Math.round(v.y));
        c.scale.set(CONFIG.combat.eruptionRadius / 18);
        if (this.ventPhase.get(vi) !== 2) this.particlesAt(v.x, v.y, 30, [0xffd060, 0xf47a28, 0xe8541e, 0x3a3236], 90, 120, 0.9);
      }
      this.ventPhase.set(vi, state);
      if (Math.random() < dt * 2) this.particlesAt(v.x + (Math.random() - 0.5) * 20, v.y + (Math.random() - 0.5) * 12, 1, [0xffb030, 0xff7a3a], 8, -20, 1.2);
    });

    // fumée (corne de brume)
    for (const sm of snap.smokes) {
      const n = 14;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + this.time * 0.15;
        const r = sm.r * (0.25 + 0.6 * noise2(k, 1, Math.floor(sm.x)));
        const s = this.temp('smoke', effects().smoke.tex, this.fx);
        s.position.set(Math.round(sm.x + Math.cos(a) * r), Math.round(sm.y + Math.sin(a) * r * 0.8));
        s.scale.set(2 + noise2(k, 2, 5));
        s.alpha = Math.min(0.92, sm.left / 1.5);
      }
    }
    // dangers : mur de feu, brume toxique
    for (const hz of snap.hazards) {
      if (hz.kind === 0) {
        for (let s0 = -hz.len / 2; s0 < hz.len / 2; s0 += 9) {
          for (let d = 0; d < 3; d++) {
            const x = hz.x - hz.dy * s0 - hz.dx * d * 10;
            const y = hz.y + hz.dx * s0 - hz.dy * d * 10;
            if (Math.abs(x - this.cam.x) > this.w / 2 + 20 || Math.abs(y - this.cam.y) > this.h / 2 + 20) continue;
            const f = (((Math.floor(this.time * 10 + s0 + d) % 3) + 3) % 3) as 0 | 1 | 2;
            const s = this.temp('flame', effects()[`flame${f}`].tex, this.fx);
            s.anchor.set(0.5, 1);
            s.position.set(Math.round(x), Math.round(y + 4));
            s.scale.set(d === 0 ? 1.4 : 1);
            s.alpha = d === 2 ? 0.6 : 1;
            if (Math.random() < dt * 0.5) this.particlesAt(x, y - 6, 1, [0x3a3236, 0x5a5262], 10, -30, 1.4);
          }
        }
      } else {
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * Math.PI * 2 + this.time * 0.3;
          const r = hz.len * (0.2 + 0.7 * noise2(k, 3, 9));
          const s = this.temp('toxic', effects().toxic.tex, this.fx);
          s.position.set(Math.round(hz.x + Math.cos(a) * r), Math.round(hz.y + Math.sin(a) * r * 0.8));
          s.scale.set(2.2);
          s.alpha = 0.55;
        }
      }
    }
    // colis parachutés
    for (const p of snap.parachutes) {
      const sh = this.temp('pshadow', effects().shadow.tex, this.decals);
      sh.position.set(Math.round(p.x), Math.round(p.y + 4));
      sh.scale.set(1.6 - p.left * 0.2);
      const s = this.temp('chute', effects().parachute.tex, this.fx);
      s.anchor.set(0.5, 1);
      s.position.set(Math.round(p.x + Math.sin(this.time * 2 + p.id) * 3), Math.round(p.y + 4 - p.left * 22));
      s.rotation = Math.sin(this.time * 2 + p.id) * 0.08;
    }

    // toits : masqués quand on entre
    for (const r of this.roofs) {
      const inside = fx > r.x0 && fx < r.x1 && fy > r.y0 && fy < r.y1 + 6;
      r.s.alpha += ((inside ? 0 : 1) - r.s.alpha) * Math.min(1, dt * 10);
      r.s.visible = r.s.alpha > 0.02;
    }

    // particules
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.vy += p.g * dt;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      p.s.alpha = p.fade ? Math.max(0, 1 - p.life / p.max) : 1;
      if (p.life >= p.max) {
        p.s.visible = false;
        this.pools.get((p.s as any)._pool)!.push(p.s);
        this.particles.splice(i, 1);
      }
    }
    for (let i = this.dmgNumbers.length - 1; i >= 0; i--) {
      const d = this.dmgNumbers[i];
      d.t += dt;
      d.s.y += d.vy * dt;
      d.vy += 40 * dt;
      d.s.alpha = Math.max(0, 1 - d.t / 0.9);
      if (d.t > 0.9) {
        d.s.destroy();
        this.dmgNumbers.splice(i, 1);
      }
    }
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i];
      c.t += dt;
      c.s.alpha = Math.max(0, 1 - Math.max(0, c.t - 1.5) / 1.5);
      if (c.t > 3) {
        c.s.destroy();
        this.corpses.splice(i, 1);
      }
    }

    this.drawZone(snap.time - CONFIG.match.pedestalTime);
    this.drawOverlays(dt, fx, fy, snap.time - CONFIG.match.pedestalTime, (snap.flags & 1) !== 0);
  }

  private drawZone(pt: number) {
    const g = this.zoneG;
    g.clear();
    if (pt < 0) return;
    const z = zoneAt(pt, this.st.map.arena);
    const { cx, cy } = this.st.map;
    const x0 = this.cam.x - this.w / 2 - 8;
    const y0 = this.cam.y - this.h / 2 - 8;
    const x1 = x0 + this.w + 16;
    const y1 = y0 + this.h + 16;
    const far = Math.max(Math.hypot(x0 - cx, y0 - cy), Math.hypot(x1 - cx, y0 - cy), Math.hypot(x0 - cx, y1 - cy), Math.hypot(x1 - cx, y1 - cy));
    const near = Math.hypot(Math.max(x0 - cx, 0, cx - x1), Math.max(y0 - cy, 0, cy - y1));
    if (far > z.r) {
      if (near > z.r) g.rect(x0, y0, x1 - x0, y1 - y0).fill({ color: 0x2a4ad8, alpha: 0.26 });
      else g.rect(x0, y0, x1 - x0, y1 - y0).fill({ color: 0x2a4ad8, alpha: 0.26 }).circle(cx, cy, Math.max(1, z.r)).cut();
      if (z.r > 0) g.circle(cx, cy, z.r).stroke({ width: 2, color: 0x9ac0ff, alpha: 0.85 + Math.sin(this.time * 6) * 0.15 });
    }
    if (z.showNext && z.nextR > 0) {
      const segs = Math.max(24, Math.floor(z.nextR / 6));
      for (let k = 0; k < segs; k += 2) {
        const a0 = (k / segs) * Math.PI * 2;
        const a1 = ((k + 1) / segs) * Math.PI * 2;
        g.moveTo(cx + Math.cos(a0) * z.nextR, cy + Math.sin(a0) * z.nextR).lineTo(cx + Math.cos(a1) * z.nextR, cy + Math.sin(a1) * z.nextR);
      }
      g.stroke({ width: 1, color: 0xffffff, alpha: 0.8 });
    }
  }

  private drawOverlays(dt: number, fx: number, fy: number, pt: number, blizzard: boolean) {
    const n = nightAt(Math.max(0, pt));
    const sx = fx - this.cam.x + this.w / 2;
    const sy = fy - this.cam.y + this.h / 2;
    const spectating = this.st.spectating;
    // nuit
    const darkA = n.dark * (spectating ? 0.6 : 0.93);
    this.dark.visible = darkA > 0.01;
    this.darkRects.clear();
    if (this.dark.visible) {
      const r = CONFIG.match.nightViewRadius;
      this.dark.scale.set(r / 60);
      this.dark.position.set(Math.round(sx), Math.round(sy));
      this.dark.alpha = darkA;
      this.coverAround(this.darkRects, this.dark, 0x05030c, darkA);
    }
    // brume du marais / blizzard
    const ti = Math.floor(fy / TILE) * MAP_TILES + Math.floor(fx / TILE);
    const b = this.st.map.biome[ti];
    let want = 0;
    let color = 0x9aa890;
    let radius = CONFIG.match.swampViewRadius;
    if (b === Biome.SWAMP) want = 0.8;
    if (b === Biome.TUNDRA && blizzard) {
      want = 0.88;
      color = 0xe8f0ff;
      radius = CONFIG.match.blizzardViewRadius;
      for (let k = 0; k < 3; k++) if (Math.random() < 0.8) this.particlesAt(fx + (Math.random() - 0.5) * this.w, fy - this.h / 2, 1, [0xffffff], 0, 0, 2);
      for (const p of this.particles.slice(-6)) {
        p.vx = -60;
        p.vy = 70;
        p.g = 0;
      }
    }
    if (spectating) want *= 0.6;
    this.fogAlpha += (want - this.fogAlpha) * Math.min(1, dt * 2);
    this.fogS.visible = this.fogAlpha > 0.01;
    this.fogRects.clear();
    if (this.fogS.visible) {
      this.fogS.tint = color;
      this.fogS.scale.set(radius / 60);
      this.fogS.position.set(Math.round(sx), Math.round(sy));
      this.fogS.alpha = this.fogAlpha;
      this.coverAround(this.fogRects, this.fogS, color, this.fogAlpha);
    }
    // flash de dégâts
    this.flashG.clear();
    if (this.flashA > 0.01) {
      this.flashG.rect(0, 0, this.w, this.h).fill({ color: 0xd02020, alpha: this.flashA });
      this.flashA *= Math.pow(0.01, dt);
    }
    // hors zone : léger voile bleu
    void GROUND;
  }

  private coverAround(g: Graphics, s: Sprite, color: number, alpha: number) {
    const hw = (s.texture.width * s.scale.x) / 2;
    const hh = (s.texture.height * s.scale.y) / 2;
    const l = s.x - hw;
    const r = s.x + hw;
    const t = s.y - hh;
    const b = s.y + hh;
    if (t > 0) g.rect(0, 0, this.w, t).fill({ color, alpha });
    if (b < this.h) g.rect(0, b, this.w, this.h - b).fill({ color, alpha });
    if (l > 0) g.rect(0, Math.max(0, t), l, Math.min(this.h, b) - Math.max(0, t)).fill({ color, alpha });
    if (r < this.w) g.rect(r, Math.max(0, t), this.w - r, Math.min(this.h, b) - Math.max(0, t)).fill({ color, alpha });
  }

  /** Position écran (interne) d'un point du monde. */
  toScreen(x: number, y: number): [number, number] {
    return [x + this.world.x, y + this.world.y];
  }

  destroy() {
    // textures des morceaux de sol relevées avant : détruire les sprites remet leur texture à null
    const tex = [...this.chunks.values()].map((s) => s.texture);
    this.root.destroy({ children: true });
    for (const t of tex) t?.destroy(true);
  }
}

/** Voile avec un trou circulaire dégradé (rayon de vision = 60 px dans la texture). */
function holeCanvas(): HTMLCanvasElement {
  const S = 200;
  const [c, ctx] = makeCanvas(S, S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - S / 2 + 0.5, y - S / 2 + 0.5);
      let a = Math.min(1, Math.max(0, (d - 48) / 22));
      // tramage pixel
      const bayer = ((x % 2) * 2 + (y % 2) * 3) % 4;
      a = Math.min(1, Math.max(0, a + (bayer - 1.5) * 0.06));
      a = Math.round(a * 6) / 6;
      if (a > 0) px(ctx, x, y, 0xffffff, a);
    }
  return c;
}

function roofTexture(w: number, h: number): Texture {
  const W = w * TILE + 4;
  const H = h * TILE + 6;
  const [c, ctx] = makeCanvas(W, H);
  rect(ctx, 0, 0, W, H, 0x7a3a2a);
  for (let y = 0; y < H; y += 4) {
    rect(ctx, 0, y, W, 1, 0x5a2a1e);
    for (let x = (y / 4) % 2 ? 0 : 4; x < W; x += 8) rect(ctx, x, y, 1, 4, 0x5a2a1e);
  }
  rect(ctx, 0, 0, W, 2, 0xa85a3a);
  rect(ctx, 0, Math.floor(H / 2), W, 2, 0x9a4a32);
  rect(ctx, 0, H - 2, W, 2, 0x3a1a12);
  rect(ctx, 0, 0, 1, H, 0x3a1a12);
  rect(ctx, W - 1, 0, 1, H, 0x3a1a12);
  return canvasTexture(c);
}

export { TF_BOT, FW };
