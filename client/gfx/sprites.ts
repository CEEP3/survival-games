// Sprites de décor, coffres, effets et créatures, dessinés en code.
import type { Texture } from 'pixi.js';
import { O } from '@shared/tiles';
import {
  type Ctx, makeCanvas, px, rect, line, disc, ellipse, outline, canvasTexture, noise2, shade,
} from './pixel';

export interface Spr {
  tex: Texture;
  ax: number; // ancre (px) dans le sprite = coin bas-centre de la tuile
  ay: number;
}

function make(w: number, h: number, ax: number, ay: number, draw: (c: Ctx) => void, ol = true): Spr {
  const [cv, c] = makeCanvas(w, h);
  draw(c);
  if (ol) outline(c, 0, 0, w, h, 0x1a1020, 0.85);
  return { tex: canvasTexture(cv), ax, ay };
}

function canopy(c: Ctx, cx: number, cy: number, r: number, base: number, seed: number) {
  disc(c, cx, cy, r, shade(base, -0.25));
  disc(c, cx - 0.5, cy - 1, r - 0.8, base);
  for (let k = 0; k < 14; k++) {
    const a = noise2(k, 1, seed) * Math.PI * 2;
    const d = noise2(k, 2, seed) * (r - 2);
    px(c, Math.round(cx + Math.cos(a) * d - 1), Math.round(cy - 1 + Math.sin(a) * d), shade(base, 0.22));
  }
  disc(c, cx - r / 3, cy - r / 2.5, r / 3.5, shade(base, 0.18));
}

function tree(variant: number): Spr {
  const base = [0x4a9a3a, 0x3e8a34, 0x5aa844][variant % 3];
  return make(18, 28, 9, 27, (c) => {
    ellipse(c, 9, 26, 6, 1.6, 0x000000, 0.25);
    rect(c, 7, 16, 4, 11, 0x7a4e2a);
    rect(c, 7, 16, 1, 11, 0x5e3a1e);
    px(c, 9, 20, 0x5e3a1e);
    canopy(c, 9, 9, 8, base, 3 + variant);
  });
}

function pine(snow: boolean, variant: number): Spr {
  const g = snow ? 0x2e6a4a : [0x2e6a3a, 0x285e34][variant % 2];
  return make(16, 30, 8, 29, (c) => {
    ellipse(c, 8, 28, 5, 1.5, 0x000000, 0.25);
    rect(c, 7, 23, 2, 6, 0x6a4424);
    for (let tier = 0; tier < 3; tier++) {
      const top = 2 + tier * 6;
      for (let y = 0; y < 9; y++) {
        const w = Math.floor((y + 2 + tier) * 0.8);
        for (let x = -w; x <= w; x++) {
          const col = x < 0 ? shade(g, 0.12) : g;
          px(c, 8 + x, top + y, y === 8 ? shade(g, -0.25) : col);
        }
        if (snow && y < 3) for (let x = -w; x <= w; x++) px(c, 8 + x, top + y, 0xf4f8fc);
      }
    }
  });
}

function bush(snow: boolean, variant: number): Spr {
  const g = snow ? 0xdde8ee : [0x3e8a34, 0x4a9a3a][variant % 2];
  return make(16, 14, 8, 13, (c) => {
    ellipse(c, 8, 12, 6, 1.5, 0x000000, 0.2);
    disc(c, 5, 8, 4, shade(g, -0.15));
    disc(c, 11, 8, 4, shade(g, -0.15));
    disc(c, 8, 6, 5, g);
    disc(c, 6, 5, 2, shade(g, 0.18));
    if (!snow && variant === 1) {
      px(c, 5, 8, 0xd03a3a);
      px(c, 10, 6, 0xd03a3a);
      px(c, 8, 9, 0xd03a3a);
    }
  });
}

const BUILD: Record<number, (v: number) => Spr> = {
  [O.TREE]: tree,
  [O.PINE]: (v) => pine(false, v),
  [O.SNOWPINE]: (v) => pine(true, v),
  [O.BUSH]: (v) => bush(false, v),
  [O.SNOWBUSH]: (v) => bush(true, v),
  [O.BAOBAB]: () =>
    make(30, 32, 15, 31, (c) => {
      ellipse(c, 15, 30, 9, 2, 0x000000, 0.25);
      rect(c, 11, 14, 8, 17, 0x9a7a5a);
      rect(c, 11, 14, 2, 17, 0x7a5e44);
      rect(c, 17, 16, 1, 12, 0xb0906e);
      ellipse(c, 15, 9, 14, 5, 0x4a8a34);
      ellipse(c, 15, 7, 12, 4, 0x5a9a3e);
      for (let k = 0; k < 10; k++) px(c, 5 + k * 2, 6 + (k % 3), 0x6aaa4a);
    }),
  [O.ROCK]: (v) =>
    make(16, 13, 8, 13, (c) => {
      ellipse(c, 8, 9, 7, 4, 0x6a6470);
      ellipse(c, 7, 7, 6, 4, 0x8e8896);
      ellipse(c, 6, 6, 3, 2, 0xa8a2b0);
      if (v % 2) px(c, 10, 8, 0x5a5460);
    }),
  [O.FLATROCK]: () =>
    make(16, 8, 8, 8, (c) => {
      ellipse(c, 8, 4, 7, 2.5, 0x9a9488);
      ellipse(c, 7, 3, 5, 1.5, 0xb8b2a6);
    }),
  [O.CACTUS]: () =>
    make(14, 22, 7, 21, (c) => {
      ellipse(c, 7, 20, 4, 1.2, 0x000000, 0.25);
      rect(c, 5, 3, 4, 18, 0x4a9a4a);
      rect(c, 5, 3, 1, 18, 0x6ab86a);
      rect(c, 1, 8, 2, 6, 0x4a9a4a);
      rect(c, 1, 13, 4, 2, 0x4a9a4a);
      rect(c, 11, 6, 2, 5, 0x4a9a4a);
      rect(c, 9, 10, 4, 2, 0x4a9a4a);
      for (let y = 4; y < 20; y += 3) px(c, 8, y, 0xf4efe6);
      px(c, 6, 2, 0xe86a9a);
    }),
  [O.STUMP]: () =>
    make(12, 9, 6, 9, (c) => {
      rect(c, 2, 3, 8, 5, 0x7a4e2a);
      ellipse(c, 6, 3, 4, 1.5, 0xc8a070);
      px(c, 6, 3, 0x8a5a32);
    }),
  [O.MUSHROOM]: () =>
    make(10, 9, 5, 9, (c) => {
      rect(c, 4, 5, 2, 3, 0xf4efe6);
      ellipse(c, 5, 4, 4, 2, 0xd03a3a);
      px(c, 3, 3, 0xffffff);
      px(c, 6, 4, 0xffffff);
    }),
  [O.BONES]: () =>
    make(14, 9, 7, 9, (c) => {
      ellipse(c, 4, 4, 2.5, 2, 0xe8e0d0);
      px(c, 3, 4, 0x3a3030);
      px(c, 5, 4, 0x3a3030);
      for (let k = 0; k < 4; k++) rect(c, 7 + k * 2, 2, 1, 5, 0xe8e0d0);
      rect(c, 7, 4, 7, 1, 0xd0c8b8);
    }),
  [O.REEDS]: (v) =>
    make(16, 18, 8, 17, (c) => {
      for (let k = 0; k < 6; k++) {
        const x = 2 + k * 2 + (v % 2);
        const h = 9 + ((k * 7 + v) % 5);
        line(c, x, 17, x + (k % 2 ? 1 : 0), 17 - h, 0x6a8a3a);
        if (k % 2 === 0) rect(c, x, 17 - h - 2, 1, 3, 0x7a4e2a);
      }
    }),
  [O.PALM]: () =>
    make(22, 32, 11, 31, (c) => {
      ellipse(c, 11, 30, 5, 1.4, 0x000000, 0.25);
      for (let y = 8; y < 31; y++) {
        const x = 10 + Math.round(Math.sin(y / 8) * 2);
        rect(c, x, y, 3, 1, y % 3 === 0 ? 0x8a6a42 : 0xa8845a);
      }
      const leaf = (dx: number, dy: number) => {
        for (let k = 0; k < 9; k++) {
          const x = 11 + dx * k;
          const y = 7 + dy * k + (k * k) / 10;
          px(c, Math.round(x), Math.round(y), 0x4a9a3a);
          px(c, Math.round(x), Math.round(y) + 1, 0x3a7a2c);
        }
      };
      leaf(1, -0.4);
      leaf(-1, -0.4);
      leaf(0.8, 0.2);
      leaf(-0.8, 0.2);
      leaf(0.2, -0.7);
      disc(c, 11, 8, 1.5, 0x6a4a2a);
    }),
  [O.WALL]: (v) =>
    make(16, 22, 8, 22, (c) => {
      rect(c, 0, 0, 16, 14, 0x6a4424);
      for (let x = 0; x < 16; x += 4) rect(c, x, 0, 1, 14, 0x5a3a1e);
      rect(c, 0, 0, 16, 1, 0x8a5a32);
      rect(c, 0, 14, 16, 8, 0x8a5a32);
      for (let y = 14; y < 22; y += 3) rect(c, 0, y, 16, 1, 0x6a4424);
      if (v % 2) px(c, 3, 17, 0x4a2e18);
    }, false),
  [O.RUIN]: (v) =>
    make(16, 20, 8, 20, (c) => {
      rect(c, 0, 4, 16, 10, 0x8e8678);
      rect(c, 0, 14, 16, 6, 0xa8a090);
      for (let x = 0; x < 16; x += 5) rect(c, x + (v % 2), 14, 1, 6, 0x7a7266);
      rect(c, 0, 4, 16, 1, 0xb8b0a0);
      if (v % 3 === 0) c.clearRect(10, 4, 6, 4);
      px(c, 3, 6, 0x5a8a3a);
      px(c, 4, 6, 0x5a8a3a);
      px(c, 12, 15, 0x5a8a3a);
    }),
  [O.TOWER]: () =>
    make(36, 60, 18, 60, (c) => {
      ellipse(c, 18, 58, 14, 2.5, 0x000000, 0.25);
      for (const x of [4, 30]) {
        rect(c, x, 22, 3, 37, 0x6a4424);
        rect(c, x, 22, 1, 37, 0x8a5a32);
      }
      line(c, 6, 30, 30, 50, 0x5a3a1e);
      line(c, 30, 30, 6, 50, 0x5a3a1e);
      rect(c, 1, 18, 34, 6, 0x8a5a32);
      rect(c, 1, 18, 34, 1, 0xa87a48);
      for (let x = 2; x < 34; x += 4) rect(c, x, 12, 1, 6, 0x6a4424);
      rect(c, 1, 12, 34, 1, 0x6a4424);
      for (let y = 0; y < 10; y++) {
        const w = 6 + y * 2;
        rect(c, 18 - w, 2 + y, w * 2, 1, y % 2 ? 0xa83a2a : 0xc8483a);
      }
      rect(c, 16, 0, 4, 2, 0xd94141);
    }),
  [O.HORN]: () =>
    make(62, 50, 30, 42, (c) => {
      // Corne d'Abondance faite de flèches métalliques : cône recourbé, ouverture vers le sud
      ellipse(c, 32, 43, 27, 5, 0x000000, 0.3);
      const steps = 46;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const cx = 9 + t * 26 + Math.sin(t * Math.PI) * 6;
        const cy = 9 + t * 22 - Math.sin(t * Math.PI) * 7;
        const r = 2 + Math.pow(t, 1.25) * 15;
        const ry = r * 0.78;
        for (let y = -Math.ceil(ry); y <= ry; y++)
          for (let x = -Math.ceil(r); x <= r; x++) {
            if ((x * x) / (r * r) + (y * y) / (ry * ry) > 1) continue;
            const l = (-x / r) * 0.45 + (-y / ry) * 0.55; // lumière venant du haut-gauche
            const band = (Math.floor(t * 9) % 2 === 0) !== (x + y > 0);
            let col = l > 0.45 ? 0xeef2f8 : l > 0.1 ? 0xc8d0da : l > -0.3 ? 0x9aa4b0 : 0x6a7480;
            if (band && l > -0.3) col = shade(col, -0.08);
            px(c, Math.round(cx + x), Math.round(cy + y), col);
          }
      }
      // ouverture sombre
      ellipse(c, 37, 33, 12, 8.5, 0x4a5260);
      ellipse(c, 37, 34, 10, 7, 0x231c2a);
      ellipse(c, 38, 36, 7, 4.5, 0x150f1a);
      // flèches dorées en spirale sur la surface
      for (let k = 0; k < 6; k++) {
        const t = 0.12 + k * 0.14;
        const cx = 9 + t * 26 + Math.sin(t * Math.PI) * 6;
        const cy = 9 + t * 22 - Math.sin(t * Math.PI) * 7;
        const r = 2 + Math.pow(t, 1.25) * 15;
        line(c, Math.round(cx - r * 0.6), Math.round(cy - r * 0.55), Math.round(cx + r * 0.1), Math.round(cy - r * 0.78), 0xf2c14e);
        px(c, Math.round(cx + r * 0.1) + 1, Math.round(cy - r * 0.78), 0xfff0b0);
      }
      // pointes de flèches qui dépassent du bord de l'ouverture
      for (let k = 0; k < 7; k++) {
        const a = Math.PI * (1.05 + k * 0.14);
        const x0 = 37 + Math.cos(a) * 12;
        const y0 = 33 + Math.sin(a) * 8.5;
        line(c, Math.round(x0), Math.round(y0), Math.round(x0 + Math.cos(a) * 4), Math.round(y0 + Math.sin(a) * 3), 0xd8dde6);
        px(c, Math.round(x0 + Math.cos(a) * 5), Math.round(y0 + Math.sin(a) * 3.6), 0xffffff);
      }
      px(c, 8, 7, 0xfff0b0);
      px(c, 7, 8, 0xf2c14e);
    }),
  [O.CAMPFIRE]: () =>
    make(16, 12, 8, 11, (c) => {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        disc(c, 8 + Math.cos(a) * 5, 8 + Math.sin(a) * 2.5, 1.2, 0x8a8296);
      }
      line(c, 4, 9, 12, 6, 0x6a4424);
      line(c, 4, 6, 12, 9, 0x5a3a1e);
      disc(c, 8, 6, 2, 0xf47a28);
      px(c, 8, 4, 0xffd060);
      px(c, 8, 5, 0xffd060);
    }),
  [O.TENT]: (v) =>
    make(18, 16, 9, 16, (c) => {
      const col = [0xb8864a, 0x7a8a5a, 0xa85a4a][v % 3];
      for (let y = 0; y < 14; y++) {
        const w = Math.floor(y * 0.62);
        rect(c, 9 - w, 1 + y, w * 2 + 1, 1, y > 12 ? shade(col, -0.3) : col);
        px(c, 9 - w, 1 + y, shade(col, 0.2));
      }
      for (let y = 7; y < 15; y++) px(c, 9, y, 0x2a1e18);
      px(c, 9, 0, 0x5e3a1e);
    }),
};

const objCache = new Map<string, Spr>();
export function objectSprite(o: number, variant = 0): Spr | null {
  const fn = BUILD[o];
  if (!fn) return null;
  const v = o === O.TREE ? variant % 3 : variant % 3;
  const key = `${o}:${v}`;
  let s = objCache.get(key);
  if (!s) {
    s = fn(v);
    objCache.set(key, s);
  }
  return s;
}

// --- Coffres -------------------------------------------------------------------------
export function chestSprite(tier: number, open: boolean): Spr {
  const key = `chest${tier}${open}`;
  let s = objCache.get(key);
  if (s) return s;
  const band = tier >= 3 ? 0xf2c14e : tier === 2 ? 0xc8d0da : 0x6a6470;
  s = make(16, 14, 8, 13, (c) => {
    ellipse(c, 8, 12, 7, 1.5, 0x000000, 0.25);
    rect(c, 1, 6, 14, 7, 0x8a5a32);
    rect(c, 1, 6, 14, 1, 0xa87a48);
    rect(c, 1, 12, 14, 1, 0x5e3a1e);
    rect(c, 3, 6, 1, 7, band);
    rect(c, 12, 6, 1, 7, band);
    if (open) {
      rect(c, 1, 1, 14, 5, 0x5e3a1e);
      rect(c, 2, 5, 12, 2, 0x1a1020);
      rect(c, 1, 1, 14, 1, 0xa87a48);
      px(c, 5, 5, 0xf2c14e);
    } else {
      rect(c, 1, 2, 14, 4, 0x9a6a3a);
      rect(c, 1, 2, 14, 1, 0xb8884e);
      rect(c, 3, 2, 1, 4, band);
      rect(c, 12, 2, 1, 4, band);
      rect(c, 7, 5, 2, 3, 0xf2c14e);
      px(c, 7, 6, 0x1a1020);
    }
  });
  objCache.set(key, s);
  return s;
}

// --- Effets ---------------------------------------------------------------------------
let fx: Record<string, Spr> | null = null;
export function effects(): Record<string, Spr> {
  if (fx) return fx;
  fx = {
    shadow: make(12, 5, 6, 2, (c) => ellipse(c, 6, 2, 5, 1.6, 0x000000, 0.35), false),
    smoke: make(24, 24, 12, 12, (c) => {
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        disc(c, 12 + Math.cos(a) * 5, 12 + Math.sin(a) * 5, 5, 0xc8c4d0, 0.7);
      }
      disc(c, 12, 12, 7, 0xe0dce8, 0.85);
      disc(c, 10, 9, 3, 0xffffff, 0.6);
    }, false),
    toxic: make(24, 24, 12, 12, (c) => {
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        disc(c, 12 + Math.cos(a) * 5, 12 + Math.sin(a) * 5, 5, 0x6ab83a, 0.6);
      }
      disc(c, 12, 12, 7, 0x9ad84a, 0.7);
      disc(c, 10, 9, 2, 0xd8ff8a, 0.5);
    }, false),
    flame0: make(10, 14, 5, 13, (c) => flame(c, 0), false),
    flame1: make(10, 14, 5, 13, (c) => flame(c, 1), false),
    flame2: make(10, 14, 5, 13, (c) => flame(c, 2), false),
    arrow: make(13, 5, 6, 2, (c) => {
      line(c, 1, 2, 10, 2, 0x8a5a32);
      px(c, 11, 2, 0xd8dde6);
      px(c, 10, 1, 0x8a93a3);
      px(c, 10, 3, 0x8a93a3);
      px(c, 12, 2, 0xffffff);
      px(c, 0, 1, 0xf4efe6);
      px(c, 0, 3, 0xd94141);
      px(c, 1, 1, 0xf4efe6);
      px(c, 1, 3, 0xd94141);
    }),
    stone: make(5, 5, 2, 2, (c) => {
      disc(c, 2, 2, 1.5, 0x8a8296);
      px(c, 1, 1, 0xc8c0d4);
    }),
    snare: make(14, 8, 7, 4, (c) => {
      for (let a = 0; a < 18; a++) {
        const t = (a / 18) * Math.PI * 2;
        px(c, Math.round(7 + Math.cos(t) * 5), Math.round(4 + Math.sin(t) * 2.5), 0xc8a070);
      }
      px(c, 7, 4, 0x6a4424);
      px(c, 12, 4, 0x8a6a3b);
    }),
    crate: make(12, 11, 6, 10, (c) => {
      rect(c, 1, 2, 10, 8, 0xa87a48);
      rect(c, 1, 2, 10, 1, 0xc89a62);
      line(c, 1, 2, 10, 9, 0x7a5232);
      line(c, 10, 2, 1, 9, 0x7a5232);
      rect(c, 5, 4, 2, 4, 0xd94141);
      rect(c, 4, 5, 4, 2, 0xd94141);
    }),
    parachute: make(26, 22, 13, 21, (c) => {
      for (let y = 0; y < 8; y++) {
        const w = Math.round(Math.sqrt(1 - ((7 - y) / 8) ** 2) * 12);
        for (let x = -w; x <= w; x++) px(c, 13 + x, y + 1, Math.floor((x + 12) / 4) % 2 ? 0xf2c14e : 0xd94141);
      }
      line(c, 2, 8, 11, 17, 0xe8e0c8);
      line(c, 24, 8, 15, 17, 0xe8e0c8);
      line(c, 13, 8, 13, 17, 0xe8e0c8);
      rect(c, 9, 15, 8, 6, 0xa87a48);
      rect(c, 12, 16, 2, 4, 0xd94141);
    }),
    spark: make(3, 3, 1, 1, (c) => {
      px(c, 1, 1, 0xffffff);
      px(c, 0, 1, 0xfff0b0);
      px(c, 2, 1, 0xfff0b0);
      px(c, 1, 0, 0xfff0b0);
      px(c, 1, 2, 0xfff0b0);
    }, false),
    dot: make(2, 2, 1, 1, (c) => rect(c, 0, 0, 2, 2, 0xffffff), false),
    ring: make(48, 48, 24, 24, (c) => {
      for (let a = 0; a < 120; a++) {
        const t = (a / 120) * Math.PI * 2;
        px(c, Math.round(24 + Math.cos(t) * 22), Math.round(24 + Math.sin(t) * 22), 0xffffff);
      }
    }, false),
    crack: make(40, 40, 20, 20, (c) => {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        line(c, 20, 20, Math.round(20 + Math.cos(a) * 17), Math.round(20 + Math.sin(a) * 17), 0xffb030);
      }
      disc(c, 20, 20, 5, 0xffd060);
    }, false),
  };
  // créatures mutantes (2 images de course)
  fx.mutt0 = make(18, 13, 9, 12, (c) => mutt(c, 0));
  fx.mutt1 = make(18, 13, 9, 12, (c) => mutt(c, 1));
  return fx;
}

function flame(c: Ctx, f: number) {
  const h = [12, 10, 13][f];
  for (let y = 0; y < h; y++) {
    const w = Math.max(0, Math.round(Math.sin((y / h) * Math.PI) * 4 - (y > h * 0.6 ? 0 : 0)));
    const sway = Math.round(Math.sin(y / 2 + f) * 0.8);
    for (let x = -w; x <= w; x++) {
      const k = Math.abs(x) / (w + 0.5);
      px(c, 5 + x + sway, 13 - y, k < 0.35 && y < h * 0.7 ? 0xffe070 : k < 0.7 ? 0xf8a030 : 0xe0501e);
    }
  }
}

function mutt(c: Ctx, f: number) {
  const body = 0x3a3440;
  const dark = 0x241f2a;
  ellipse(c, 9, 12, 7, 1.3, 0x000000, 0.25);
  rect(c, 4, 4, 10, 5, body);
  rect(c, 4, 4, 10, 1, 0x5a5262);
  for (let k = 0; k < 5; k++) px(c, 5 + k * 2, 3, dark);
  rect(c, 13, 2, 4, 4, body);
  px(c, 16, 3, 0xff3a3a);
  rect(c, 16, 5, 2, 1, 0xf4efe6);
  px(c, 13, 1, dark);
  px(c, 15, 1, dark);
  rect(c, 1, 3, 3, 1, body);
  const legs = f === 0 ? [[5, 9], [7, 10], [11, 9], [13, 10]] : [[4, 10], [7, 9], [10, 10], [13, 9]];
  for (const [x, y] of legs) rect(c, x, 9, 1, y - 9 + 2, dark);
}

/** Bannière / étendard (écran d'accueil). */
export function bannerCanvas(color: number, frame: number): HTMLCanvasElement {
  const [cv, c] = makeCanvas(10, 26);
  rect(c, 1, 0, 1, 26, 0x6a4424);
  px(c, 1, 0, 0xf2c14e);
  for (let y = 0; y < 12; y++) {
    const off = Math.round(Math.sin(y / 3 + frame) * 1);
    for (let x = 2; x < 9; x++) px(c, x + off, 2 + y, x === 2 ? shade(color, -0.2) : color);
  }
  for (let x = 2; x < 9; x += 2) px(c, x + Math.round(Math.sin(4 + frame)), 14, color);
  px(c, 5, 6, 0xf2c14e);
  px(c, 5, 7, 0xf2c14e);
  return cv;
}
