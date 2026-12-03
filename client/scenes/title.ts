// Écran d'accueil cinématique en pixel art animé.
import { Container, Sprite, TilingSprite, Texture } from 'pixi.js';
import type { Scene } from '../app';
import { makeCanvas, canvasTexture, px, rect, disc, ellipse, shade, mix, noise2, outline } from '../gfx/pixel';
import { objectSprite, effects, bannerCanvas } from '../gfx/sprites';
import { textTexture } from '../gfx/font';
import { O } from '@shared/tiles';
import { DISTRICT_COLORS } from '@shared/config';
import { prefs } from '../settings';
import { fr } from '../i18n/fr';

const SKY = [0x1e1238, 0x2c1748, 0x452058, 0x642866, 0x8a3468, 0xb4485e, 0xd8664a, 0xec8a3e, 0xf6b04a, 0xfcd36a];

/** Emblème original : cercle doré traversé par une flèche verticale, avec une flamme stylisée. */
export function emblemCanvas(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(34, 40);
  const cx = 17;
  const cy = 21;
  // flamme
  for (let y = 0; y < 18; y++) {
    const k = y / 17;
    const w = Math.round(Math.sin(k * Math.PI * 0.95) * 7 * (0.4 + k * 0.6));
    for (let x = -w; x <= w; x++) {
      const e = Math.abs(x) / (w + 0.5);
      const col = e < 0.35 && k > 0.35 ? 0xfff0b0 : e < 0.7 ? 0xf6a03a : 0xd8502a;
      px(ctx, cx + x + Math.round(Math.sin(k * 5) * (1 - k)), cy - 8 + y, col);
    }
  }
  // anneau
  for (let a = 0; a < 200; a++) {
    const t = (a / 200) * Math.PI * 2;
    for (let r = 12; r <= 14; r++) {
      const lit = Math.cos(t + 2.3) > 0;
      px(ctx, Math.round(cx + Math.cos(t) * r), Math.round(cy + Math.sin(t) * r), r === 14 ? 0x8a5a14 : lit ? 0xfff0b0 : 0xe0a83a);
    }
  }
  // flèche verticale
  rect(ctx, cx, 4, 1, 33, 0xd8dde6);
  rect(ctx, cx - 1, 6, 1, 30, 0x8a93a3);
  for (let k = 0; k < 4; k++) rect(ctx, cx - k, 1 + k, k * 2 + 1, 1, k === 0 ? 0xffffff : 0xc8d0da);
  rect(ctx, cx - 3, 4, 7, 1, 0x8a93a3);
  // empennage
  for (let k = 0; k < 3; k++) {
    px(ctx, cx - 1 - k, 33 + k, 0xf2c14e);
    px(ctx, cx + 1 + k, 33 + k, 0xf2c14e);
    px(ctx, cx - 1 - k, 32 + k, 0xb07d1f);
    px(ctx, cx + 1 + k, 32 + k, 0xb07d1f);
  }
  outline(ctx, 0, 0, 34, 40, 0x1a0e10, 0.95);
  return c;
}

function skyCanvas(w: number, horizon: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(w, horizon);
  const bands = SKY.length;
  for (let y = 0; y < horizon; y++) {
    const f = (y / horizon) * (bands - 1);
    const i = Math.floor(f);
    const frac = f - i;
    for (let x = 0; x < w; x++) {
      // tramage entre deux bandes
      const dither = ((x + y) % 2 === 0 ? 0.25 : 0) + ((x % 4 === 0 && y % 2 === 0) ? 0.25 : 0);
      const col = frac + dither * 0.5 > 0.82 ? SKY[Math.min(bands - 1, i + 1)] : SKY[i];
      px(ctx, x, y, col);
    }
  }
  // étoiles en haut
  for (let k = 0; k < w / 6; k++) {
    const x = Math.floor(noise2(k, 1, 7) * w);
    const y = Math.floor(noise2(k, 2, 7) * horizon * 0.35);
    px(ctx, x, y, noise2(k, 3, 7) > 0.7 ? 0xffffff : 0xa898d0);
  }
  return c;
}

function sunCanvas(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(90, 90);
  for (let r = 44; r > 0; r--) {
    const k = r / 44;
    const col = r > 30 ? 0xf6b04a : r > 24 ? 0xfcd36a : 0xfff0b0;
    const a = r > 30 ? 0.18 + (1 - k) * 0.4 : 1;
    if (r > 30 && r % 2) continue;
    disc(ctx, 45, 45, r, col, a);
  }
  return c;
}

function haloCanvas(): HTMLCanvasElement {
  const S = 260;
  const [c, ctx] = makeCanvas(S, S);
  const n = 16;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = x - S / 2;
      const dy = y - S / 2;
      const d = Math.hypot(dx, dy);
      if (d > S / 2 || d < 20) continue;
      const a = Math.atan2(dy, dx);
      const wedge = Math.floor(((a + Math.PI) / (Math.PI * 2)) * n * 2) % 2;
      if (wedge) px(ctx, x, y, 0xfff0b0, 0.18 * (1 - d / (S / 2)));
    }
  return c;
}

/** Montagnes en escalier, tuilables horizontalement. */
function mountainCanvas(width: number, height: number, col: number, seed: number, rough: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(width, height);
  let x = 0;
  const heights: number[] = new Array(width).fill(0);
  while (x < width) {
    const plateau = 4 + Math.floor(noise2(x, 1, seed) * 10);
    const t = x / width;
    const base = (Math.sin(t * Math.PI * 2 * 2 + seed) * 0.5 + 0.5) * 0.6 + (Math.sin(t * Math.PI * 2 * 5 + seed * 3) * 0.5 + 0.5) * 0.4;
    const hgt = Math.round((base * (height - 6) * rough + noise2(x, 2, seed) * 6) / 3) * 3 + 4;
    for (let k = 0; k < plateau && x + k < width; k++) heights[x + k] = Math.min(height, hgt);
    x += plateau;
  }
  for (let xx = 0; xx < width; xx++) {
    const top = height - heights[xx];
    for (let y = top; y < height; y++) {
      const edge = y === top;
      const snow = heights[xx] > height * 0.75 && y < top + 3;
      px(ctx, xx, y, snow ? mix(col, 0xffe0c8, 0.55) : edge ? shade(col, 0.25) : col);
    }
    // ombres en escalier
    if (xx > 0 && heights[xx] < heights[xx - 1]) for (let y = height - heights[xx - 1]; y < height - heights[xx]; y++) px(ctx, xx, y, shade(col, -0.2));
  }
  return c;
}

function hillCanvas(w: number, h: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(w, h);
  ellipse(ctx, w / 2, h, w / 2 - 1, h - 1, 0x3e7a34);
  ellipse(ctx, w / 2, h + 2, w / 2 - 6, h - 4, 0x4a8a3a);
  ellipse(ctx, w / 2, h + 4, w / 2 - 14, h - 8, 0x56993f);
  const cols = [0xf4efe6, 0xf2c14e, 0xe86a9a, 0xb07ae0, 0xf08a3a, 0xd94141];
  for (let k = 0; k < w * 0.9; k++) {
    const x = Math.floor(noise2(k, 4, 11) * w);
    const y = Math.floor(noise2(k, 5, 11) * h);
    const d = ((x - w / 2) / (w / 2)) ** 2 + ((y - h) / h) ** 2;
    if (d > 0.92) continue;
    const col = cols[Math.floor(noise2(k, 6, 11) * cols.length)];
    px(ctx, x, y, col);
    if (noise2(k, 7, 11) > 0.6) px(ctx, x, y + 1, 0x2e6a2a);
  }
  return c;
}

function pedestalCanvas(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(14, 8);
  ellipse(ctx, 7, 5, 6, 2.5, 0x4a5460);
  ellipse(ctx, 7, 3, 6, 2.5, 0x9aa4b0);
  ellipse(ctx, 7, 3, 4, 1.5, 0xc8d0da);
  px(ctx, 5, 2, 0xffffff);
  return c;
}

interface Ember {
  s: Sprite;
  vx: number;
  vy: number;
  life: number;
  max: number;
  phase: number;
}

export class TitleScene implements Scene {
  root = new Container();
  private sky = new Sprite();
  private sun: Sprite;
  private halo: Sprite;
  private layers: TilingSprite[] = [];
  private ground = new Sprite();
  private hill = new Sprite();
  private world = new Container();
  private horn: Sprite;
  private banners: { s: Sprite; frames: Texture[]; t: number }[] = [];
  private emblem: Sprite;
  private titleS: Sprite;
  private sub: Sprite;
  private embers: Ember[] = [];
  private emberLayer = new Container();
  private sparkle: Sprite;
  private t = 0;
  private sparkT = 0;
  private w = 480;
  private h = 270;
  private tributes: Sprite[] = [];
  /** Hauteur (px internes) réservée au menu en bas. */
  menuSpace = 120;

  constructor() {
    this.sun = new Sprite(canvasTexture(sunCanvas()));
    this.sun.anchor.set(0.5);
    this.halo = new Sprite(canvasTexture(haloCanvas()));
    this.halo.anchor.set(0.5);
    const mcols = [0x4a2a5e, 0x3a2050, 0x2a183c];
    for (let i = 0; i < 3; i++) {
      const tex = canvasTexture(mountainCanvas(320, 70 - i * 14, mcols[i], 3 + i * 5, 1 - i * 0.18));
      this.layers.push(new TilingSprite({ texture: tex, width: 480, height: tex.height }));
    }
    const hornSpr = objectSprite(O.HORN)!;
    this.horn = new Sprite(hornSpr.tex);
    this.horn.anchor.set(hornSpr.ax / hornSpr.tex.width, hornSpr.ay / hornSpr.tex.height);
    this.emblem = new Sprite(canvasTexture(emblemCanvas()));
    this.emblem.anchor.set(0.5, 0);
    this.titleS = new Sprite();
    this.titleS.anchor.set(0.5, 0);
    this.sub = new Sprite(textTexture(fr.subtitle, 0xfff0b0, { shadow: 0x2a1020, scale: 1 }));
    this.sub.anchor.set(0.5, 0);
    this.sparkle = new Sprite(effects().spark.tex);
    this.sparkle.anchor.set(0.5);
    this.sparkle.alpha = 0;

    this.root.addChild(this.sky, this.halo, this.sun, ...this.layers, this.ground, this.hill, this.world, this.emberLayer, this.emblem, this.titleS, this.sub);
    for (let i = 0; i < 46; i++) this.spawnEmber(true);
  }

  private build() {
    const { w, h } = this;
    const horizon = Math.round(Math.min(h * 0.56, h - this.menuSpace + 8));
    this.sky.texture?.destroy(true);
    this.sky.texture = canvasTexture(skyCanvas(w, horizon));
    this.sun.position.set(Math.round(w / 2), horizon - 8);
    this.halo.position.set(Math.round(w / 2), horizon - 8);
    this.layers.forEach((l, i) => {
      l.width = w;
      l.y = horizon - l.texture.height + i * 2;
    });
    // sol
    const [gc, gctx] = makeCanvas(w, Math.max(1, h - horizon));
    for (let y = 0; y < h - horizon; y++) rect(gctx, 0, y, w, 1, mix(0x2a3a2a, 0x141a1e, Math.min(1, y / 80)));
    for (let k = 0; k < w; k++) px(gctx, Math.floor(noise2(k, 9, 3) * w), Math.floor(noise2(k, 8, 3) * (h - horizon)), 0x3a4e34);
    this.ground.texture?.destroy(true);
    this.ground.texture = canvasTexture(gc);
    this.ground.y = horizon;
    // colline
    const hw = Math.min(300, Math.round(w * 0.7));
    const hh = 40;
    this.hill.texture?.destroy(true);
    this.hill.texture = canvasTexture(hillCanvas(hw, hh));
    this.hill.position.set(Math.round(w / 2 - hw / 2), horizon - hh + 26);
    // piédestaux, Corne, étendards
    this.world.removeChildren();
    this.tributes = [];
    const cx = Math.round(w / 2);
    const cy = horizon + 4;
    const ped = canvasTexture(pedestalCanvas());
    const items: { y: number; s: Sprite }[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
      const s = new Sprite(ped);
      s.anchor.set(0.5);
      s.position.set(Math.round(cx + Math.cos(a) * Math.min(80, hw * 0.3)), Math.round(cy + Math.sin(a) * 13));
      items.push({ y: s.y, s });
    }
    this.horn.position.set(cx, cy + 6);
    items.push({ y: cy + 2, s: this.horn });
    this.banners = [];
    const bx = [-0.42, -0.3, 0.3, 0.42];
    bx.forEach((k, i) => {
      const color = DISTRICT_COLORS[(prefs.district + i * 3) % 12];
      const frames = [0, 1, 2, 3].map((f) => canvasTexture(bannerCanvas(color, f * 1.5)));
      const s = new Sprite(frames[0]);
      s.anchor.set(0.15, 1);
      s.position.set(Math.round(cx + k * hw), Math.round(horizon + 22 - Math.abs(k) * 22));
      items.push({ y: s.y, s });
      this.banners.push({ s, frames, t: i * 0.3 });
    });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) this.world.addChild(it.s);
    this.world.addChild(this.sparkle);
    // titre
    const scale = w >= 330 ? 3 : 2;
    this.titleS.texture = textTexture(fr.title, 0xf2c14e, {
      scale,
      rowColors: [0xfff0b0, 0xffe08a, 0xf8cc5a, 0xf2c14e, 0xe0a83a, 0xc88a2a, 0xa86e1a],
      shadow: 0x3a1410,
      shadowOffset: 1,
      outline: 0x1a0a0e,
    });
    const top = Math.max(2, Math.round((horizon - 40 - 40 - this.titleS.texture.height - 14) / 2));
    this.emblem.position.set(cx, top);
    this.titleS.position.set(cx, top + 42);
    this.sub.position.set(cx, top + 44 + this.titleS.texture.height);
  }

  private spawnEmber(initial = false) {
    const s = new Sprite(effects().dot.tex);
    s.tint = [0xffd060, 0xf6a03a, 0xff7a3a, 0xfff0b0][Math.floor(Math.random() * 4)];
    s.scale.set(Math.random() < 0.3 ? 1 : 0.5);
    const max = 4 + Math.random() * 5;
    const e: Ember = { s, vx: (Math.random() - 0.5) * 6, vy: -(8 + Math.random() * 14), life: initial ? Math.random() * max : 0, max, phase: Math.random() * 6 };
    s.position.set(Math.random() * this.w, this.h * (0.45 + Math.random() * 0.6));
    if (initial) s.y -= e.life * -e.vy;
    this.emberLayer.addChild(s);
    this.embers.push(e);
  }

  update(dt: number) {
    this.t += dt;
    this.layers.forEach((l, i) => (l.tilePosition.x -= dt * (1.5 + i * 2.5)));
    this.halo.rotation += dt * 0.03;
    this.sun.scale.set(1 + Math.sin(this.t * 0.8) * 0.01);
    for (const b of this.banners) {
      b.t += dt;
      b.s.texture = b.frames[Math.floor(b.t * 5) % b.frames.length];
    }
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.life += dt;
      e.s.x += (e.vx + Math.sin(this.t * 2 + e.phase) * 5) * dt;
      e.s.y += e.vy * dt;
      e.s.alpha = Math.max(0, Math.min(1, Math.min(e.life, e.max - e.life)));
      if (e.life > e.max || e.s.y < -4) {
        e.s.destroy();
        this.embers.splice(i, 1);
        this.spawnEmber();
      }
    }
    // scintillement de la Corne
    this.sparkT -= dt;
    if (this.sparkT <= 0) {
      this.sparkT = 0.5 + Math.random() * 1.2;
      this.sparkle.position.set(this.horn.x - 22 + Math.random() * 36, this.horn.y - 34 + Math.random() * 22);
      this.sparkle.alpha = 1;
    }
    this.sparkle.alpha = Math.max(0, this.sparkle.alpha - dt * 2.5);
    this.sparkle.rotation += dt * 4;
    this.emblem.y = Math.round(this.emblem.y);
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.build();
  }

  destroy() {
    this.root.destroy({ children: true });
  }
}
