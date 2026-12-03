// Tuiles de sol 16×16 (4 variantes chacune), dessinées en code à partir de palettes et de bruit.
import { G } from '@shared/tiles';
import { type Ctx, makeCanvas, px, rect, noise2, shade } from './pixel';

export const VARIANTS = 4;

function speckle(c: Ctx, seed: number, density: number, cols: number[]) {
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const n = noise2(x, y, seed);
      if (n < density) px(c, x, y, cols[Math.floor((n / density) * cols.length) % cols.length]);
    }
}

function blades(c: Ctx, seed: number, count: number, h: number, col: number, dark: number) {
  for (let k = 0; k < count; k++) {
    const x = Math.floor(noise2(k, 1, seed) * 16);
    const y = Math.floor(noise2(k, 2, seed) * 16);
    for (let j = 0; j < h; j++) px(c, x, (y - j + 16) % 16, j === 0 ? dark : col);
  }
}

const DRAW: Partial<Record<G, (c: Ctx, v: number) => void>> = {
  [G.GRASS]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0x5fae45);
    speckle(c, 10 + v, 0.12, [0x4e9a3a, 0x6dbb4a, 0x57a640]);
    blades(c, 20 + v, 4, 2, 0x7ac85a, 0x4e9a3a);
  },
  [G.FLOWERS]: (c, v) => {
    DRAW[G.GRASS]!(c, v);
    const cols = [0xf4efe6, 0xf2c14e, 0xe86a9a, 0xb07ae0, 0xf08a3a];
    for (let k = 0; k < 3; k++) {
      const x = 2 + Math.floor(noise2(k, 5, 30 + v) * 12);
      const y = 2 + Math.floor(noise2(k, 6, 30 + v) * 12);
      const col = cols[Math.floor(noise2(k, 7, 30 + v) * cols.length)];
      px(c, x - 1, y, col);
      px(c, x + 1, y, col);
      px(c, x, y - 1, col);
      px(c, x, y + 1, col);
      px(c, x, y, 0xf2c14e);
      px(c, x, y + 2, 0x3e8a30);
    }
  },
  [G.TALLGRASS]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0x4a9438);
    speckle(c, 40 + v, 0.1, [0x3e8030]);
    for (let x = 0; x < 16; x += 2) {
      const h = 5 + Math.floor(noise2(x, v, 41) * 5);
      const y0 = 4 + Math.floor(noise2(x, v, 42) * 10);
      for (let j = 0; j < h; j++) px(c, x + (j > h / 2 && x % 4 === 0 ? 1 : 0), (y0 - j + 16) % 16, j < 2 ? 0x3a7a2c : j > h - 2 ? 0x8ad46a : 0x6dbb4a);
    }
  },
  [G.FOREST]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0x3e7a34);
    speckle(c, 50 + v, 0.16, [0x346a2c, 0x4a8a3c, 0x6a5a32, 0x355f2a]);
  },
  [G.SAVANNA]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0xc9a94a);
    speckle(c, 60 + v, 0.14, [0xb08f38, 0xdcc060, 0xa88a3a]);
    blades(c, 61 + v, 3, 2, 0xe0c45a, 0xa88a3a);
  },
  [G.SAVANNA_TALL]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0xb4963c);
    for (let x = 0; x < 16; x += 2) {
      const h = 6 + Math.floor(noise2(x, v, 71) * 5);
      const y0 = 4 + Math.floor(noise2(x, v, 72) * 10);
      for (let j = 0; j < h; j++) px(c, x, (y0 - j + 16) % 16, j < 2 ? 0x8e7430 : j > h - 2 ? 0xf2d870 : 0xdcc060);
    }
  },
  [G.SAND]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0xe8cf8a);
    speckle(c, 80 + v, 0.12, [0xd4b874, 0xf4e0a6, 0xdcc07c]);
  },
  [G.DUNE]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0xe2c680);
    for (let x = 0; x < 16; x++) {
      const y = Math.round(5 + Math.sin((x + v * 4) / 2.5) * 2);
      px(c, x, y, 0xc8aa66);
      px(c, x, y + 1, 0xf2dca0);
      px(c, x, (y + 8) % 16, 0xc8aa66);
      px(c, x, (y + 9) % 16, 0xf2dca0);
    }
  },
  [G.CANYON]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0xb07a52);
    speckle(c, 90 + v, 0.13, [0x9a6644, 0xc48a5e, 0x8e5c3c]);
    if (v % 2 === 0) for (let k = 0; k < 5; k++) px(c, 3 + k, 8 + (k % 2), 0x7e4e30);
  },
  [G.CLIFF]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0x8e5c3e);
    speckle(c, 100 + v, 0.22, [0x7a4c32, 0xa06a48, 0x6e4228]);
    rect(c, 0, 0, 16, 1, 0xb07a52);
  },
  [G.SNOW]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0xeef3f8);
    speckle(c, 110 + v, 0.1, [0xd8e4ef, 0xffffff, 0xdfe9f2]);
  },
  [G.ICE]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0xbfe3f2);
    for (let k = 0; k < 16; k++) px(c, (k + v * 3) % 16, (k * 2 + v) % 16, 0xe8f6fc);
    for (let k = 0; k < 5; k++) px(c, 4 + k, 11 - (k % 2) * (v % 2), 0x9ccde3);
    px(c, 3 + v, 3, 0xffffff);
  },
  [G.SWAMP]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0x56653f);
    speckle(c, 130 + v, 0.18, [0x46552f, 0x6a7a44, 0x4e5c38]);
  },
  [G.SWAMP_WATER]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0x3e5a4a);
    speckle(c, 140 + v, 0.08, [0x5a6a3a, 0x34503f]);
    for (let k = 0; k < 4; k++) px(c, 3 + k + v, 5 + v, 0x5a7a62);
    for (let k = 0; k < 3; k++) px(c, 9 + k, 11 - v, 0x5a7a62);
  },
  [G.VOLCANIC]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0x3a3236);
    speckle(c, 150 + v, 0.15, [0x2a2226, 0x4a4044, 0x332b2f]);
    if (v === 1) px(c, 7, 9, 0x8a3a1e);
    if (v === 3) px(c, 12, 4, 0xa84a22);
  },
  [G.LAVA]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0xe8541e);
    speckle(c, 160 + v, 0.22, [0xffb030, 0xf47a28, 0xc83a14]);
    for (let x = 0; x < 16; x++) px(c, x, Math.round(8 + Math.sin((x + v * 3) / 2) * 3), 0xffd060);
  },
  [G.WATER_DEEP]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0x2f6fb5);
    speckle(c, 170 + v, 0.06, [0x255a96]);
    for (let k = 0; k < 4; k++) px(c, (2 + k + v * 3) % 16, 4 + (v % 2) * 6, 0x4a8ad0);
    for (let k = 0; k < 3; k++) px(c, (10 + k + v) % 16, 11 - (v % 2) * 5, 0x4a8ad0);
  },
  [G.WATER]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0x4a9ad8);
    speckle(c, 180 + v, 0.06, [0x5aa8e0, 0x3e8ac8]);
    for (let k = 0; k < 3; k++) px(c, (3 + k + v * 4) % 16, 6 + (v % 2) * 5, 0x8ac8f0);
  },
  [G.BRIDGE]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0x9a6a3a);
    for (let y = 0; y < 16; y += 4) {
      rect(c, 0, y, 16, 1, 0x5e3a1e);
      px(c, 2, y + 2, 0x4a2e18);
      px(c, 13, y + 2, 0x4a2e18);
    }
    speckle(c, 190 + v, 0.05, [0xb07a48]);
  },
  [G.FLOOR]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0xa8794a);
    for (let x = 0; x < 16; x += 4) rect(c, x, 0, 1, 16, 0x7a5232);
    rect(c, 1 + v * 4, (v * 5) % 16, 3, 1, 0x7a5232);
    speckle(c, 200 + v, 0.05, [0xb8895a]);
  },
  [G.PLAZA]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0xb8b0a0);
    rect(c, 0, 0, 16, 1, 0x8e8678);
    rect(c, 0, 8, 16, 1, 0x8e8678);
    rect(c, v % 2 ? 4 : 10, 0, 1, 8, 0x8e8678);
    rect(c, v % 2 ? 12 : 2, 8, 1, 8, 0x8e8678);
    speckle(c, 210 + v, 0.07, [0xa8a090, 0xc8c0b0]);
  },
  [G.PEDESTAL]: (c) => {
    DRAW[G.PLAZA]!(c, 0);
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const d = Math.hypot(x - 7.5, y - 7.5);
        if (d < 7.2) px(c, x, y, d > 6 ? 0x5a6470 : d > 4.5 ? 0x9aa4b0 : d > 4 ? 0x6a7480 : 0xc8d0da);
      }
    px(c, 5, 5, 0xffffff);
  },
  [G.FORCEFIELD]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0x1a2a6a);
    for (let k = 0; k < 16; k++) {
      px(c, k, (k + v * 4) % 16, 0x3a5ac8);
      px(c, (16 - k) % 16, (k + v * 4) % 16, 0x2a4aa8);
    }
    px(c, 8, 8, 0x8ab0ff);
  },
  [G.CAVE]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0x5a4a44);
    speckle(c, 230 + v, 0.15, [0x4a3c36, 0x6a5a52]);
  },
  [G.DIRT]: (c, v) => {
    rect(c, 0, 0, 16, 16, 0x9a7448);
    speckle(c, 240 + v, 0.15, [0x84623c, 0xae8656, 0x7a5a36]);
  },
};

/** Canvas de toutes les tuiles : colonne = variante, ligne = type de sol. */
let sheet: HTMLCanvasElement | null = null;
export function groundSheet(): HTMLCanvasElement {
  if (sheet) return sheet;
  const [c, ctx] = makeCanvas(16 * VARIANTS, 16 * G.COUNT);
  for (let g = 0; g < G.COUNT; g++) {
    const fn = DRAW[g as G];
    for (let v = 0; v < VARIANTS; v++) {
      const [t, tc] = makeCanvas(16, 16);
      if (fn) fn(tc, v);
      else rect(tc, 0, 0, 16, 16, 0xff00ff);
      ctx.drawImage(t, v * 16, g * 16);
    }
  }
  sheet = c;
  return c;
}

/** Couleur moyenne d'un type de sol (minimap). */
export const GROUND_MINI: Partial<Record<G, number>> = {
  [G.GRASS]: 0x5fae45, [G.FLOWERS]: 0x6ab84e, [G.TALLGRASS]: 0x4a9438, [G.FOREST]: 0x2f6a2c,
  [G.SAVANNA]: 0xc9a94a, [G.SAVANNA_TALL]: 0xb4963c, [G.SAND]: 0xe8cf8a, [G.DUNE]: 0xe2c680,
  [G.CANYON]: 0xb07a52, [G.CLIFF]: 0x6e4228, [G.SNOW]: 0xeef3f8, [G.ICE]: 0xbfe3f2,
  [G.SWAMP]: 0x56653f, [G.SWAMP_WATER]: 0x3e5a4a, [G.VOLCANIC]: 0x3a3236, [G.LAVA]: 0xe8541e,
  [G.WATER_DEEP]: 0x2f6fb5, [G.WATER]: 0x4a9ad8, [G.BRIDGE]: 0x9a6a3a, [G.FLOOR]: 0xa8794a,
  [G.PLAZA]: 0xb8b0a0, [G.PEDESTAL]: 0xc8d0da, [G.FORCEFIELD]: 0x1a2a6a, [G.CAVE]: 0x4a3c36, [G.DIRT]: 0x9a7448,
};

export function darker(c: number) {
  return shade(c, -0.25);
}
