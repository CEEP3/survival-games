// Tributs composés de calques (corps, tenue, cheveux, accessoire) recolorés par palette.
// Vues : bas (face), haut (dos), côté (profil droit, miroir pour la gauche). Cadre 16×24 px.
import type { Texture } from 'pixi.js';
import type { Appearance } from '@shared/sim/types';
import { DISTRICT_COLORS } from '@shared/config';
import { type Ctx, makeCanvas, px, outline, whiten, shade, canvasTexture, subTexture } from './pixel';
import { SKIN, HAIR, EYES } from './palette';

export const FW = 16;
export const FH = 24;
export type Dir = 0 | 1 | 2; // 0 bas, 1 haut, 2 côté
export const FRAMES = ['idle0', 'idle1', 'walk0', 'walk1', 'walk2', 'walk3', 'attack', 'bow', 'throw', 'hurt'] as const;
export type FrameName = (typeof FRAMES)[number];

interface Pose {
  bob: number;
  legA: number; // levée de la jambe gauche / arrière
  legB: number;
  stride: number; // vue de côté : écart des jambes (-1..1)
  arm: 'normal' | 'attack' | 'bow' | 'throw';
  swing: number; // balancement des bras
}

const POSES: Record<FrameName, Pose> = {
  idle0: { bob: 0, legA: 0, legB: 0, stride: 0, arm: 'normal', swing: 0 },
  idle1: { bob: 1, legA: 0, legB: 0, stride: 0, arm: 'normal', swing: 0 },
  walk0: { bob: 1, legA: 0, legB: 1, stride: 1, arm: 'normal', swing: 1 },
  walk1: { bob: 0, legA: 0, legB: 0, stride: 0, arm: 'normal', swing: 0 },
  walk2: { bob: 1, legA: 1, legB: 0, stride: -1, arm: 'normal', swing: -1 },
  walk3: { bob: 0, legA: 0, legB: 0, stride: 0, arm: 'normal', swing: 0 },
  attack: { bob: 0, legA: 0, legB: 0, stride: 1, arm: 'attack', swing: 0 },
  bow: { bob: 0, legA: 0, legB: 0, stride: 0, arm: 'bow', swing: 0 },
  throw: { bob: 0, legA: 0, legB: 0, stride: -1, arm: 'throw', swing: 0 },
  hurt: { bob: 1, legA: 0, legB: 0, stride: 0, arm: 'normal', swing: 0 },
};

interface Look {
  s: number; S: number; // peau
  h: number; H: number; // cheveux
  e: number; // yeux
  d: number; D: number; // couleur de district
  shirt: number; shirtS: number; trim: number;
  pants: number; pantsS: number; boots: number; belt: number;
  camo: boolean; parade: boolean; jacket: boolean; leather: boolean; suit: boolean;
  hair: number; acc: number;
}

function lookFor(a: Appearance, district: number): Look {
  const d = DISTRICT_COLORS[district % 12];
  const [s, S] = SKIN[a.skin % SKIN.length];
  const [h, H] = HAIR[a.hairColor % HAIR.length];
  const L: Look = {
    s, S, h, H, e: EYES[a.eyes % EYES.length], d, D: shade(d, -0.3),
    shirt: d, shirtS: shade(d, -0.28), trim: shade(d, 0.35),
    pants: 0x6b4a32, pantsS: 0x523624, boots: 0x3a2a20, belt: 0x4a3424,
    camo: false, parade: false, jacket: false, leather: false, suit: false,
    hair: a.hair % 8, acc: a.accessory % 8,
  };
  switch (a.outfit % 6) {
    case 1: // veste de chasse
      L.jacket = true;
      L.shirt = 0x7a5232; L.shirtS = 0x5c3c22; L.trim = d;
      L.pants = 0x3a3a48; L.pantsS = 0x2a2a36; L.boots = 0x2a1e18;
      break;
    case 2: // combinaison
      L.suit = true;
      L.pants = shade(d, -0.15); L.pantsS = shade(d, -0.38); L.boots = 0x1e1e26; L.belt = 0x22222c;
      break;
    case 3: // cuir du District
      L.leather = true;
      L.trim = 0x4a3020; L.pants = 0x5a4a3a; L.pantsS = 0x43362a; L.belt = d; L.boots = 0x2e2018;
      break;
    case 4: // camouflage
      L.camo = true;
      L.shirt = 0x4a6a32; L.shirtS = 0x34502a; L.pants = 0x5a6a3a; L.pantsS = 0x44522c; L.belt = d; L.boots = 0x2a2a1e;
      break;
    case 5: // parade
      L.parade = true;
      L.shirt = 0xece6da; L.shirtS = 0xc8bfae; L.trim = 0xf2c14e; L.pants = 0xdcd4c4; L.pantsS = 0xb8ae9c;
      L.boots = 0x8a6a3b; L.belt = 0xf2c14e;
      break;
  }
  return L;
}

// --- Primitives ------------------------------------------------------------------
let C: Ctx;
let OX = 0;
let OY = 0;
let FLIP = false;
const p = (x: number, y: number, c: number) => px(C, OX + (FLIP ? FW - 1 - x : x), OY + y, c);
const r = (x0: number, y0: number, x1: number, y1: number, c: number) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) p(x, y, c);
};

// --- Cheveux ---------------------------------------------------------------------
function hairBack(L: Look, dir: Dir, b: number) {
  const { h, H } = L;
  if (dir === 0) {
    if (L.hair === 2) {
      r(3, 5 + b, 3, 13 + b, H);
      r(12, 5 + b, 12, 13 + b, H);
    }
  }
}

function hairFront(L: Look, dir: Dir, b: number) {
  const { h, H } = L;
  const y = (v: number) => v + b;
  const st = L.hair;
  if (dir === 0) {
    if (st === 6) {
      // crête + tempes rasées
      for (let x = 5; x <= 10; x += 2) p(x, y(3), H);
      r(7, y(0), 8, y(4), h);
      p(7, y(0), H);
      return;
    }
    if (st === 7) {
      r(4, y(1), 11, y(1), h);
      r(3, y(2), 12, y(5), h);
      r(3, y(6), 3, y(8), h);
      r(12, y(6), 12, y(8), h);
      for (let yy = 1; yy <= 5; yy++) for (let x = 3 + (yy % 2); x <= 12; x += 2) p(x, y(yy), H);
      r(5, y(5), 10, y(5), L.s);
      return;
    }
    r(5, y(2), 10, y(2), h);
    r(4, y(3), 11, y(4), h);
    p(4, y(5), h);
    p(11, y(5), h);
    p(6, y(4), H);
    p(9, y(4), H);
    r(5, y(2), 6, y(2), shade(h, 0.15));
    if (st === 1) {
      r(3, y(4), 3, y(9), h);
      r(12, y(4), 12, y(9), h);
      r(4, y(5), 4, y(9), H);
      r(11, y(5), 11, y(9), H);
    }
    if (st === 2) {
      r(3, y(4), 3, y(13), h);
      r(12, y(4), 12, y(13), h);
      r(4, y(5), 4, y(8), H);
      r(11, y(5), 11, y(8), H);
    }
    if (st === 3) {
      p(12, y(4), H);
      p(12, y(5), h);
      p(12, y(6), H);
    }
    if (st === 4) {
      r(6, y(0), 9, y(1), h);
      r(7, y(0), 8, y(0), H);
    }
    if (st === 5) {
      for (let yy = 5; yy <= 14; yy++) p(3, y(yy), yy % 2 ? h : H);
      p(4, y(5), h);
    }
  } else if (dir === 1) {
    if (st === 6) {
      for (let x = 4; x <= 11; x += 2) for (let yy = 3; yy <= 8; yy += 2) p(x, y(yy), H);
      r(7, y(0), 8, y(9), h);
      return;
    }
    if (st === 7) {
      r(4, y(1), 11, y(1), h);
      r(3, y(2), 12, y(9), h);
      for (let yy = 1; yy <= 9; yy++) for (let x = 3 + (yy % 2); x <= 12; x += 2) p(x, y(yy), H);
      return;
    }
    r(5, y(2), 10, y(2), h);
    r(4, y(3), 11, y(8), h);
    r(5, y(9), 10, y(9), H);
    for (let yy = 4; yy <= 8; yy += 2) p(7, y(yy), H);
    if (st === 1) r(3, y(4), 12, y(10), h), r(4, y(10), 11, y(10), H);
    if (st === 2) r(4, y(9), 11, y(14), h), r(4, y(14), 11, y(14), H), r(7, y(10), 8, y(13), H);
    if (st === 3) r(7, y(9), 8, y(14), h), p(7, y(14), H), r(7, y(9), 8, y(9), L.d);
    if (st === 4) r(6, y(0), 9, y(2), h), r(7, y(1), 8, y(1), H);
    if (st === 5) for (let yy = 9; yy <= 15; yy++) r(7, y(yy), 8, y(yy), yy % 2 ? h : H);
  } else {
    // profil droit : visage vers x croissant
    if (st === 6) {
      r(6, y(0), 10, y(1), h);
      r(5, y(2), 8, y(2), h);
      for (let x = 5; x <= 8; x += 2) p(x, y(4), H);
      p(6, y(6), H);
      return;
    }
    if (st === 7) {
      r(5, y(1), 11, y(1), h);
      r(4, y(2), 12, y(5), h);
      r(3, y(5), 7, y(9), h);
      for (let yy = 1; yy <= 9; yy++) for (let x = 3 + (yy % 2); x <= 12; x += 2) if (yy < 5 || x < 8) p(x, y(yy), H);
      return;
    }
    r(6, y(2), 10, y(2), h);
    r(5, y(3), 11, y(4), h);
    r(5, y(5), 7, y(7), h);
    p(11, y(5), h);
    p(8, y(4), H);
    p(6, y(6), H);
    if (st === 1) r(4, y(4), 7, y(9), h), r(5, y(8), 7, y(9), H);
    if (st === 2) r(4, y(4), 7, y(13), h), r(5, y(9), 6, y(13), H);
    if (st === 3) r(2, y(4), 4, y(5), h), r(2, y(6), 3, y(9), h), p(2, y(9), H), p(4, y(4), L.d);
    if (st === 4) r(4, y(1), 6, y(3), h), p(5, y(2), H);
    if (st === 5) for (let yy = 7; yy <= 14; yy++) r(5, y(yy), 6, y(yy), yy % 2 ? h : H);
  }
}

// --- Corps -------------------------------------------------------------------------
function torso(L: Look, dir: Dir, b: number) {
  const y = (v: number) => v + b;
  const sh = L.shirt;
  const ss = L.shirtS;
  if (dir === 2) {
    r(6, y(12), 10, y(17), sh);
    r(6, y(16), 10, y(17), ss);
    p(10, y(12), shade(sh, 0.15));
    if (L.jacket) r(10, y(12), 10, y(16), L.trim), r(8, y(12), 9, y(12), L.trim);
    if (L.leather) r(6, y(12), 10, y(16), L.trim), r(10, y(12), 10, y(14), L.shirt === L.d ? L.d : L.d);
    if (L.camo) p(7, y(13), ss), p(9, y(15), ss), p(6, y(14), shade(sh, 0.15));
    if (L.parade) r(6, y(12), 10, y(12), L.trim), p(9, y(14), L.d), p(8, y(15), L.d), p(7, y(16), L.d);
    if (L.suit) r(8, y(12), 8, y(17), ss);
    r(6, y(17), 10, y(17), L.belt);
    return;
  }
  r(4, y(12), 11, y(17), sh);
  r(4, y(12), 11, y(12), shade(sh, 0.12));
  r(4, y(16), 11, y(16), ss);
  p(4, y(13), ss);
  p(11, y(13), ss);
  if (dir === 0) {
    if (L.jacket) {
      r(7, y(12), 8, y(16), L.d);
      r(5, y(12), 6, y(12), L.trim);
      r(9, y(12), 10, y(12), L.trim);
      p(6, y(14), shade(sh, -0.2));
    }
    if (L.leather) {
      r(4, y(12), 6, y(16), L.trim);
      r(9, y(12), 11, y(16), L.trim);
      p(6, y(13), shade(L.trim, 0.2));
    }
    if (L.suit) {
      r(7, y(12), 8, y(17), ss);
      p(6, y(12), L.trim);
      p(9, y(12), L.trim);
    }
    if (L.camo) {
      for (const [x, yy] of [[5, 13], [9, 14], [7, 15], [10, 12], [6, 16]]) p(x, y(yy), ss);
      p(8, y(13), shade(sh, 0.18));
    }
    if (L.parade) {
      r(4, y(12), 11, y(12), L.trim);
      for (let k = 0; k < 5; k++) p(5 + k, y(13 + k > 17 ? 17 : 13 + k), L.d);
      p(10, y(12), L.d);
    }
    if (!L.jacket && !L.leather && !L.suit && !L.camo && !L.parade) {
      p(7, y(12), L.s);
      p(8, y(12), L.s);
      p(7, y(13), L.S);
    }
  } else if (L.jacket || L.leather) {
    r(4, y(12), 11, y(16), L.jacket ? L.shirt : L.trim);
    r(4, y(12), 11, y(12), L.jacket ? L.d : shade(L.trim, 0.15));
  }
  r(4, y(17), 11, y(17), L.belt);
  if (dir === 0) p(7, y(17), L.parade ? 0xfff0b0 : 0xd9b44a), p(8, y(17), L.parade ? 0xfff0b0 : 0xd9b44a);
}

function legs(L: Look, dir: Dir, pose: Pose) {
  const P = L.pants;
  const PS = L.pantsS;
  const B = L.boots;
  if (dir === 2) {
    const s = pose.stride;
    // jambe arrière puis avant
    const back = 7 - s;
    const front = 7 + s;
    r(back, 18, back + 2, 21, PS);
    r(back, 22, back + 2, 22, shade(B, -0.2));
    r(front, 18, front + 2, 21, P);
    r(front, 22, front + 3 > 12 ? 12 : front + 3, 22, B);
    return;
  }
  const la = pose.legA;
  const lb = pose.legB;
  r(5, 18, 7, 21 - la, P);
  r(5, 21 - la, 7, 21 - la, PS);
  r(5, 22 - la, 7, 22 - la, B);
  r(8, 18, 10, 21 - lb, P);
  r(8, 21 - lb, 10, 21 - lb, PS);
  r(8, 22 - lb, 10, 22 - lb, B);
  r(7, 18, 8, 18, PS);
}

function arms(L: Look, dir: Dir, pose: Pose, b: number) {
  const y = (v: number) => v + b;
  const sl = L.leather ? L.shirt : L.jacket ? L.shirt : L.shirt;
  const sS = L.shirtS;
  const hand = L.s;
  if (dir === 2) {
    if (pose.arm === 'bow' || pose.arm === 'attack') {
      r(8, y(13), 12, y(14), sl);
      p(13, y(13), hand);
      p(13, y(14), hand);
    } else if (pose.arm === 'throw') {
      r(7, y(9), 8, y(13), sl);
      p(7, y(8), hand);
      p(8, y(8), hand);
    } else {
      const sw = pose.swing;
      r(8 + sw, y(12), 9 + sw, y(15), sl);
      r(8 + sw, y(15), 9 + sw, y(15), sS);
      r(8 + sw, y(16), 9 + sw, y(16), hand);
    }
    return;
  }
  const sw = pose.swing;
  if (pose.arm === 'bow') {
    r(3, y(12), 3, y(13), sl);
    r(12, y(12), 12, y(13), sl);
    r(4, y(14), 6, y(14), sl);
    r(9, y(14), 11, y(14), sl);
    p(7, y(14), hand);
    p(8, y(14), hand);
    return;
  }
  if (pose.arm === 'attack') {
    r(3, y(12), 3, y(14), sl);
    p(3, y(15), hand);
    r(12, y(11), 13, y(12), sl);
    p(13, y(13), hand);
    p(14, y(13), hand);
    return;
  }
  if (pose.arm === 'throw') {
    r(3, y(12), 3, y(15), sl);
    p(3, y(16), hand);
    r(12, y(7), 12, y(12), sl);
    p(12, y(6), hand);
    p(13, y(6), hand);
    return;
  }
  // bras le long du corps
  r(3, y(12) + Math.max(0, sw), 3, y(15) + Math.max(0, sw), sl);
  p(3, y(15) + Math.max(0, sw), sS);
  p(3, y(16) + Math.max(0, sw), hand);
  r(12, y(12) + Math.max(0, -sw), 12, y(15) + Math.max(0, -sw), sl);
  p(12, y(15) + Math.max(0, -sw), sS);
  p(12, y(16) + Math.max(0, -sw), hand);
}

function head(L: Look, dir: Dir, b: number) {
  const y = (v: number) => v + b;
  const { s, S } = L;
  if (dir === 2) {
    r(6, y(3), 10, y(3), s);
    r(5, y(4), 11, y(9), s);
    r(6, y(10), 10, y(10), s);
    p(12, y(7), s); // nez
    r(5, y(9), 6, y(10), S);
    p(10, y(6), L.e);
    p(10, y(7), L.e);
    p(9, y(6), 0xffffff);
    p(11, y(9), S);
    r(7, y(11), 8, y(11), S);
    return;
  }
  r(5, y(3), 10, y(3), s);
  r(4, y(4), 11, y(9), s);
  r(5, y(10), 10, y(10), s);
  r(7, y(11), 8, y(11), S);
  if (dir === 0) {
    p(6, y(6), L.e);
    p(6, y(7), L.e);
    p(9, y(6), L.e);
    p(9, y(7), L.e);
    p(5, y(7), 0xffffff);
    p(10, y(7), 0xffffff);
    r(7, y(9), 8, y(9), S);
    p(4, y(9), S);
    p(11, y(9), S);
  } else {
    r(4, y(9), 11, y(10), S);
  }
}

function accessory(L: Look, dir: Dir, b: number) {
  const y = (v: number) => v + b;
  const a = L.acc;
  if (a === 0) return;
  const d = L.d;
  if (a === 1) {
    // bandeau
    if (dir === 2) r(5, y(5), 11, y(5), d), p(4, y(5), d), p(3, y(6), d), p(3, y(7), L.D);
    else r(4, y(5), 11, y(5), d);
    if (dir === 1) p(9, y(6), d), p(10, y(7), L.D);
  } else if (a === 2 && dir !== 1) {
    // cicatrice
    const c = 0xb04a4a;
    if (dir === 0) p(9, y(5), c), p(10, y(6), 0xffffff), p(10, y(8), c), p(9, y(9), c);
    else p(9, y(8), c), p(8, y(9), c);
  } else if (a === 3 && dir !== 1) {
    // peinture de guerre
    if (dir === 0) r(5, y(8), 6, y(8), d), r(9, y(8), 10, y(8), d), p(5, y(5), d), p(10, y(5), d);
    else r(9, y(8), 11, y(8), d);
  } else if (a === 4 && dir !== 1) {
    // broche
    const gx = dir === 0 ? 5 : 9;
    p(gx, y(13), 0xf2c14e);
    p(gx + 1, y(13), 0xfff0b0);
    p(gx, y(14), 0xb07d1f);
    p(gx + 1, y(14), 0xf2c14e);
  } else if (a === 5) {
    // écharpe
    const c = d === 0xd94141 ? 0xe8e4dc : 0xc8402a;
    const cs = shade(c, -0.25);
    if (dir === 2) r(6, y(11), 10, y(11), c), r(3, y(11), 5, y(11), cs), p(3, y(12), cs), p(2, y(12), c);
    else r(4, y(11), 11, y(11), c), r(4, y(12), 11, y(12), cs);
    if (dir === 0) p(9, y(13), c), p(9, y(14), cs);
    if (dir === 1) r(7, y(13), 8, y(15), c);
  } else if (a === 6) {
    // lunettes
    const strap = 0x2a2a2a;
    const lens = 0x9ad8f0;
    if (dir === 0) r(4, y(6), 11, y(6), strap), r(5, y(6), 6, y(7), lens), r(9, y(6), 10, y(7), lens), p(5, y(6), 0xffffff);
    else if (dir === 1) r(4, y(6), 11, y(6), strap);
    else r(5, y(6), 9, y(6), strap), r(9, y(6), 11, y(7), lens);
  } else if (a === 7) {
    // plume
    const fx = dir === 2 ? 5 : 11;
    p(fx, y(3), 0xd94141);
    p(fx + (dir === 2 ? -1 : 1), y(2), 0xf4efe6);
    p(fx + (dir === 2 ? -1 : 1), y(1), 0xf4efe6);
    p(fx + (dir === 2 ? -2 : 2), y(0), 0xd94141);
  }
}

function drawFrame(ctx: Ctx, ox: number, oy: number, dir: Dir, f: FrameName, L: Look) {
  C = ctx;
  OX = ox;
  OY = oy;
  FLIP = false;
  const pose = POSES[f];
  const b = pose.bob;
  hairBack(L, dir, b);
  legs(L, dir, pose);
  if (dir === 1) arms(L, dir, pose, b);
  torso(L, dir, b);
  if (dir !== 1) arms(L, dir, pose, b);
  head(L, dir, b);
  hairFront(L, dir, b);
  accessory(L, dir, b);
  // le bras qui lance passe devant la tête en vue de dos
  if (dir === 1 && pose.arm === 'throw') arms(L, dir, pose, b);
}

export interface TributeSheet {
  frames: Texture[][]; // [dir][frame]
  canvas: HTMLCanvasElement;
}

const sheetCache = new Map<string, TributeSheet>();

export function tributeSheet(a: Appearance, district: number): TributeSheet {
  const key = JSON.stringify(a) + '|' + district;
  const cached = sheetCache.get(key);
  if (cached) return cached;
  const L = lookFor(a, district);
  const [canvas, ctx] = makeCanvas(FW * FRAMES.length, FH * 3);
  for (let d = 0 as Dir; d < 3; d = (d + 1) as Dir) {
    FRAMES.forEach((f, i) => {
      drawFrame(ctx, i * FW, d * FH, d, f, L);
      outline(ctx, i * FW, d * FH, FW, FH, 0x1a1020, 0.9);
      if (f === 'hurt') whiten(ctx, i * FW, d * FH, FW, FH, 0.8);
    });
  }
  const base = canvasTexture(canvas);
  const frames: Texture[][] = [];
  for (let d = 0; d < 3; d++) frames.push(FRAMES.map((_, i) => subTexture(base, i * FW, d * FH, FW, FH)));
  const sheet = { frames, canvas };
  sheetCache.set(key, sheet);
  return sheet;
}

/** Portrait (tête et épaules) 16×16 sur un canvas, pour l'interface. */
export function portraitCanvas(a: Appearance, district: number, scale = 1): HTMLCanvasElement {
  const sheet = tributeSheet(a, district);
  const [c, ctx] = makeCanvas(16 * scale, 16 * scale);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sheet.canvas, 0, 0, 16, 16, 0, 0, 16 * scale, 16 * scale);
  return c;
}

/** Image d'une vue complète (pour le Dressing, en DOM). */
export function frameCanvas(a: Appearance, district: number, dir: Dir, frame: number, scale: number, flip = false): HTMLCanvasElement {
  const sheet = tributeSheet(a, district);
  const [c, ctx] = makeCanvas(FW * scale, FH * scale);
  ctx.imageSmoothingEnabled = false;
  if (flip) {
    ctx.translate(FW * scale, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(sheet.canvas, frame * FW, dir * FH, FW, FH, 0, 0, FW * scale, FH * scale);
  return c;
}
