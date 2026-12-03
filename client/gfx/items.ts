// Sprites des armes et objets (16×16), dessinés en code. Les armes pointent vers le haut-droite (45°).
import type { Texture } from 'pixi.js';
import { I } from '@shared/items';
import { type Ctx, makeCanvas, px, rect, line, disc, outline, canvasTexture, subTexture, shade } from './pixel';

const STEEL = 0xd8dde6;
const STEEL_D = 0x8a93a3;
const WOOD = 0x8a5a32;
const WOOD_D = 0x5e3a1e;
const GOLD = 0xf2c14e;
const GOLD_D = 0xb07d1f;
const LEATHER = 0x7a4a2a;

type Draw = (c: Ctx) => void;

const diag = (c: Ctx, x0: number, y0: number, x1: number, y1: number, col: number) => line(c, x0, y0, x1, y1, col);

const DRAW: Record<number, Draw> = {
  [I.FISTS]: (c) => {
    rect(c, 5, 6, 6, 5, 0xeec39a);
    rect(c, 5, 6, 6, 1, 0xf6d3b3);
    for (let x = 5; x < 11; x += 2) px(c, x, 8, 0xcc9a70);
    rect(c, 4, 8, 1, 3, 0xeec39a);
    rect(c, 6, 11, 4, 2, 0xcc9a70);
  },
  [I.DAGGER]: (c) => {
    diag(c, 6, 9, 12, 3, STEEL);
    diag(c, 7, 9, 12, 4, STEEL_D);
    px(c, 13, 2, 0xffffff);
    diag(c, 4, 8, 7, 11, GOLD_D);
    diag(c, 2, 13, 5, 10, LEATHER);
    diag(c, 3, 13, 5, 11, shade(LEATHER, -0.3));
  },
  [I.MACHETE]: (c) => {
    for (let k = 0; k < 7; k++) {
      px(c, 6 + k, 9 - k, STEEL);
      px(c, 7 + k, 9 - k, STEEL);
      px(c, 7 + k, 10 - k, STEEL_D);
    }
    px(c, 13, 2, 0xffffff);
    px(c, 14, 2, STEEL);
    diag(c, 2, 14, 5, 11, 0x3a2a20);
    diag(c, 3, 14, 6, 11, 0x2a1e18);
    diag(c, 4, 10, 7, 13, STEEL_D);
  },
  [I.SPEAR]: (c) => {
    diag(c, 1, 14, 10, 5, WOOD);
    diag(c, 2, 14, 10, 6, WOOD_D);
    px(c, 11, 3, STEEL);
    px(c, 12, 3, STEEL);
    px(c, 11, 4, STEEL);
    px(c, 12, 2, STEEL);
    px(c, 13, 1, 0xffffff);
    px(c, 13, 2, STEEL_D);
    px(c, 10, 4, STEEL_D);
    px(c, 12, 4, STEEL_D);
    px(c, 9, 5, 0xc8402a);
  },
  [I.AXE]: (c) => {
    diag(c, 2, 14, 10, 6, WOOD);
    diag(c, 3, 14, 10, 7, WOOD_D);
    rect(c, 9, 2, 3, 6, STEEL_D);
    rect(c, 10, 1, 4, 4, STEEL);
    rect(c, 12, 2, 2, 4, STEEL);
    px(c, 14, 3, STEEL);
    px(c, 14, 4, STEEL_D);
    px(c, 13, 1, 0xffffff);
  },
  [I.TRIDENT]: (c) => {
    diag(c, 1, 14, 9, 6, GOLD);
    diag(c, 2, 14, 9, 7, GOLD_D);
    diag(c, 8, 5, 10, 7, GOLD);
    diag(c, 9, 4, 12, 7, GOLD_D);
    diag(c, 8, 5, 8, 1, GOLD);
    diag(c, 10, 3, 13, 0, GOLD);
    diag(c, 11, 6, 15, 6, GOLD);
    px(c, 8, 0, 0xfff0b0);
    px(c, 14, 0, 0xfff0b0);
    px(c, 15, 5, 0xfff0b0);
  },
  [I.BOW]: (c) => {
    // arc vu de côté, corde sur la diagonale
    const pts = [[2, 9], [2, 7], [3, 5], [4, 4], [5, 3], [7, 2], [9, 2]];
    for (const [x, y] of pts) {
      px(c, x, y, WOOD);
      px(c, x + 1, y + 1, WOOD_D);
    }
    px(c, 3, 6, WOOD);
    px(c, 6, 2, WOOD);
    px(c, 1, 10, WOOD_D);
    px(c, 10, 1, WOOD_D);
    diag(c, 2, 10, 10, 2, 0xe8e0c8);
    px(c, 4, 4, LEATHER);
    px(c, 4, 5, LEATHER);
  },
  [I.SLING]: (c) => {
    diag(c, 3, 13, 7, 9, LEATHER);
    diag(c, 7, 9, 7, 4, LEATHER);
    diag(c, 7, 9, 12, 9, LEATHER);
    disc(c, 10, 4, 2, 0x8a8296);
    px(c, 9, 3, 0xb8b0c4);
    diag(c, 7, 4, 9, 4, 0xc8a070);
    diag(c, 12, 9, 11, 6, 0xc8a070);
  },
  [I.SNARE]: (c) => {
    for (let a = 0; a < 20; a++) {
      const t = (a / 20) * Math.PI * 2;
      px(c, Math.round(8 + Math.cos(t) * 5), Math.round(8 + Math.sin(t) * 3.5), 0xc8a070);
    }
    diag(c, 8, 11, 8, 14, WOOD);
    px(c, 7, 14, WOOD_D);
    px(c, 3, 8, 0x8a6a3b);
    px(c, 13, 8, 0x8a6a3b);
  },
  [I.FOGHORN]: (c) => {
    rect(c, 3, 7, 4, 3, 0xb8b0a0);
    rect(c, 7, 6, 3, 5, 0xc8a24a);
    rect(c, 10, 4, 3, 9, 0xd9b44a);
    rect(c, 13, 3, 1, 11, GOLD_D);
    px(c, 11, 5, 0xfff0b0);
    rect(c, 2, 8, 1, 1, 0x5a5a5a);
  },
  [I.MEDKIT]: (c) => {
    rect(c, 2, 4, 12, 9, 0xf4efe6);
    rect(c, 2, 11, 12, 2, 0xc8c0b4);
    rect(c, 6, 2, 4, 2, 0x8a8296);
    rect(c, 7, 5, 2, 6, 0xd94141);
    rect(c, 5, 7, 6, 2, 0xd94141);
  },
  [I.VEST]: (c) => {
    rect(c, 3, 3, 10, 11, 0x6a6a5a);
    rect(c, 6, 2, 4, 3, 0x000000);
    c.clearRect(6, 2, 4, 3);
    rect(c, 3, 3, 3, 2, 0x8a8a76);
    rect(c, 10, 3, 3, 2, 0x8a8a76);
    rect(c, 4, 6, 8, 3, 0x7a7a66);
    rect(c, 4, 10, 8, 3, 0x7a7a66);
    rect(c, 7, 5, 2, 9, 0x4a4a3e);
    px(c, 5, 7, 0xaaa890);
  },
  [I.RATIONS]: (c) => {
    rect(c, 3, 5, 10, 8, 0xa87a4a);
    rect(c, 3, 5, 10, 2, 0xc8965a);
    rect(c, 7, 5, 2, 8, 0x5e3a1e);
    rect(c, 4, 9, 2, 2, 0xe8d8a8);
    rect(c, 10, 9, 2, 2, 0xe8d8a8);
  },
  [I.GOURD]: (c) => {
    disc(c, 8, 10, 4, 0x9a6a3a);
    disc(c, 8, 5, 2, 0xa87a4a);
    rect(c, 7, 1, 2, 2, 0x5e3a1e);
    px(c, 6, 8, 0xc8965a);
    px(c, 6, 9, 0xc8965a);
    line(c, 4, 6, 12, 6, LEATHER);
  },
  [I.BERRIES_RED]: (c) => {
    for (const [x, y] of [[6, 8], [9, 8], [7, 11], [10, 11], [5, 11], [8, 13]]) {
      disc(c, x, y, 1.4, 0xd03a3a);
      px(c, x - 1, y - 1, 0xff8a8a);
    }
    rect(c, 7, 4, 3, 2, 0x4a8a3a);
    px(c, 8, 6, 0x3a6a2a);
  },
  [I.BERRIES_BLACK]: (c) => {
    for (const [x, y] of [[6, 8], [9, 8], [7, 11], [10, 11], [5, 11], [8, 13]]) {
      disc(c, x, y, 1.4, 0x2a1a3a);
      px(c, x - 1, y - 1, 0x6a5a8a);
    }
    rect(c, 7, 4, 3, 2, 0x3a5a2a);
    px(c, 8, 6, 0x2a4a1e);
  },
  [I.BANDAGE]: (c) => {
    disc(c, 7, 8, 4, 0xece0c8);
    disc(c, 7, 8, 1.5, 0xb8a888);
    rect(c, 10, 9, 4, 3, 0xece0c8);
    px(c, 5, 6, 0xffffff);
    px(c, 12, 10, 0xd94141);
  },
  [I.ARROWS]: (c) => {
    for (let k = 0; k < 3; k++) {
      const o = k * 2 - 2;
      diag(c, 3 + o, 13, 12 + o, 4, WOOD);
      px(c, 13 + o, 3, STEEL);
      px(c, 12 + o, 3, STEEL_D);
      px(c, 13 + o, 4, STEEL_D);
      px(c, 3 + o, 12, 0xf4efe6);
      px(c, 2 + o, 13, 0xd94141);
    }
  },
};

export interface ItemAtlas {
  icons: Record<number, Texture>;
  gourdEmpty: Texture;
  canvas: HTMLCanvasElement;
  dataUrls: Record<number, string>;
}

let atlas: ItemAtlas | null = null;

export function itemAtlas(): ItemAtlas {
  if (atlas) return atlas;
  const ids = Object.keys(DRAW).map(Number);
  const [canvas, ctx] = makeCanvas(16 * (ids.length + 1), 16);
  const dataUrls: Record<number, string> = {};
  ids.forEach((id, i) => {
    const [c, cx] = makeCanvas(16, 16);
    DRAW[id](cx);
    outline(cx, 0, 0, 16, 16, 0x1a1020, 0.95);
    ctx.drawImage(c, i * 16, 0);
    dataUrls[id] = c.toDataURL();
  });
  // gourde vide
  {
    const [c, cx] = makeCanvas(16, 16);
    DRAW[I.GOURD](cx);
    const img = cx.getImageData(0, 0, 16, 16);
    for (let k = 0; k < img.data.length; k += 4) {
      const g = (img.data[k] + img.data[k + 1] + img.data[k + 2]) / 3;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = g * 0.8 + 30;
    }
    cx.putImageData(img, 0, 0);
    outline(cx, 0, 0, 16, 16, 0x1a1020, 0.95);
    ctx.drawImage(c, ids.length * 16, 0);
  }
  const base = canvasTexture(canvas);
  const icons: Record<number, Texture> = {};
  ids.forEach((id, i) => (icons[id] = subTexture(base, i * 16, 0, 16, 16)));
  atlas = { icons, gourdEmpty: subTexture(base, ids.length * 16, 0, 16, 16), canvas, dataUrls };
  return atlas;
}

/** Recolore un sprite (avant contour) selon un dégradé : les pixels peu saturés (métal) prennent le dégradé
 *  principal, les autres (bois, cuir, ornements) le dégradé secondaire, en gardant leur luminosité relative. */
function recolor(cx: CanvasRenderingContext2D, main: number[], alt: number[]) {
  const img = cx.getImageData(0, 0, 16, 16);
  const d = img.data;
  const pick = (ramp: number[], l: number) => ramp[Math.max(0, Math.min(ramp.length - 1, Math.round(l * (ramp.length - 1))))];
  for (let k = 0; k < d.length; k += 4) {
    if (d[k + 3] === 0) continue;
    const r = d[k];
    const g = d[k + 1];
    const b = d[k + 2];
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    const l = (0.3 * r + 0.55 * g + 0.15 * b) / 255;
    // ornements dorés d'origine (garde, trident) : traités comme du métal pour qu'ils prennent le skin
    const golden = r > 150 && g > 100 && b < 110 && sat > 0.45;
    const col = sat < 0.3 || golden ? pick(main, Math.min(1, l * 0.95)) : pick(alt, Math.min(1, l * 1.7));
    d[k] = (col >> 16) & 255;
    d[k + 1] = (col >> 8) & 255;
    d[k + 2] = col & 255;
  }
  cx.putImageData(img, 0, 0);
}

export interface SkinDef {
  main: number[];
  alt: number[];
}
const skinned = new Map<string, { tex: Texture; url: string }>();

/** Icône d'une arme avec un skin (index dans la liste des skins ; 0 = d'origine). */
export function skinnedIcon(id: number, skin: number, def: SkinDef | undefined): { tex: Texture; url: string } {
  const at = itemAtlas();
  if (!skin || !def || !def.main.length || !DRAW[id]) return { tex: at.icons[id], url: at.dataUrls[id] };
  const key = `${id}:${skin}`;
  let v = skinned.get(key);
  if (!v) {
    const [c, cx] = makeCanvas(16, 16);
    DRAW[id](cx);
    recolor(cx, def.main, def.alt);
    outline(cx, 0, 0, 16, 16, 0x1a1020, 0.95);
    v = { tex: canvasTexture(c), url: c.toDataURL() };
    skinned.set(key, v);
  }
  return v;
}

/** Point de prise en main (pivot) de chaque arme dans son sprite. */
export function gripOf(id: number): [number, number] {
  switch (id) {
    case I.SPEAR:
    case I.TRIDENT:
      return [5, 10];
    case I.AXE:
      return [4, 12];
    case I.BOW:
      return [5, 6];
    case I.SLING:
      return [5, 11];
    case I.DAGGER:
    case I.MACHETE:
      return [4, 12];
    default:
      return [8, 8];
  }
}
