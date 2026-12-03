// Police pixel 5×7 dessinée en code (capitales, chiffres, ponctuation, accents français composés).
import type { Texture } from 'pixi.js';
import { type Ctx, makeCanvas, canvasTexture, css } from './pixel';

const RAW: Record<string, string> = {
  A: '.###. #...# #...# ##### #...# #...# #...#',
  B: '####. #...# #...# ####. #...# #...# ####.',
  C: '.###. #...# #.... #.... #.... #...# .###.',
  D: '####. #...# #...# #...# #...# #...# ####.',
  E: '##### #.... #.... ####. #.... #.... #####',
  F: '##### #.... #.... ####. #.... #.... #....',
  G: '.###. #...# #.... #.### #...# #...# .####',
  H: '#...# #...# #...# ##### #...# #...# #...#',
  I: '### .#. .#. .#. .#. .#. ###',
  J: '..### ...#. ...#. ...#. #..#. #..#. .##..',
  K: '#...# #..#. #.#.. ##... #.#.. #..#. #...#',
  L: '#.... #.... #.... #.... #.... #.... #####',
  M: '#...# ##.## #.#.# #.#.# #...# #...# #...#',
  N: '#...# ##..# #.#.# #..## #...# #...# #...#',
  O: '.###. #...# #...# #...# #...# #...# .###.',
  P: '####. #...# #...# ####. #.... #.... #....',
  Q: '.###. #...# #...# #...# #.#.# #..#. .##.#',
  R: '####. #...# #...# ####. #.#.. #..#. #...#',
  S: '.#### #.... #.... .###. ....# ....# ####.',
  T: '##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  U: '#...# #...# #...# #...# #...# #...# .###.',
  V: '#...# #...# #...# #...# #...# .#.#. ..#..',
  W: '#...# #...# #...# #.#.# #.#.# ##.## #...#',
  X: '#...# #...# .#.#. ..#.. .#.#. #...# #...#',
  Y: '#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..',
  Z: '##### ....# ...#. ..#.. .#... #.... #####',
  '0': '.###. #...# #..## #.#.# ##..# #...# .###.',
  '1': '.#. ##. .#. .#. .#. .#. ###',
  '2': '.###. #...# ....# ...#. ..#.. .#... #####',
  '3': '####. ....# ....# .###. ....# ....# ####.',
  '4': '...#. ..##. .#.#. #..#. ##### ...#. ...#.',
  '5': '##### #.... ####. ....# ....# #...# .###.',
  '6': '.###. #.... #.... ####. #...# #...# .###.',
  '7': '##### ....# ...#. ..#.. .#... .#... .#...',
  '8': '.###. #...# #...# .###. #...# #...# .###.',
  '9': '.###. #...# #...# .#### ....# ....# .###.',
  '.': '. . . . . . #',
  ',': '. . . . . # #',
  ':': '. . # . . # .',
  ';': '. . # . . # #',
  '!': '# # # # # . #',
  '?': '.###. #...# ....# ...#. ..#.. ..... ..#..',
  "'": '# # . . . . .',
  '’': '# # . . . . .',
  '"': '#.# #.# ... ... ... ... ...',
  '-': '... ... ... ### ... ... ...',
  '—': '..... ..... ..... ##### ..... ..... .....',
  '–': '.... .... .... #### .... .... ....',
  '+': '... ... .#. ### .#. ... ...',
  '/': '....# ...#. ...#. ..#.. .#... .#... #....',
  '(': '.# #. #. #. #. #. .#',
  ')': '#. .# .# .# .# .# #.',
  '%': '##..# ##.#. ...#. ..#.. .#... .#.## #..##',
  '*': '..... #.#.# .###. ##### .###. #.#.# .....',
  '<': '...# ..#. .#.. #... .#.. ..#. ...#',
  '>': '#... .#.. ..#. ...# ..#. .#.. #...',
  '←': '..... ..#.. .#... ##### .#... ..#.. .....',
  '→': '..... ..#.. ...#. ##### ...#. ..#.. .....',
  '=': '... ... ### ... ### ... ...',
  _: '..... ..... ..... ..... ..... ..... #####',
  '#': '.#.#. .#.#. ##### .#.#. ##### .#.#. .#.#.',
  '&': '.##.. #..#. #.#.. .#... #.#.# #..#. .##.#',
  '@': '.###. #...# #.### #.#.# #.### #.... .###.',
  '…': '..... ..... ..... ..... ..... ..... #.#.#',
  '«': '..... ..#.# .#.#. #.#.. .#.#. ..#.# .....',
  '»': '..... #.#.. .#.#. ..#.# .#.#. #.#.. .....',
  '×': '..... #...# .#.#. ..#.. .#.#. #...# .....',
  '·': '. . . # . . .',
  '|': '# # # # # # #',
  '[': '## #. #. #. #. #. ##',
  ']': '## .# .# .# .# .# ##',
  '♥': '..... .#.#. ##### ##### .###. ..#.. .....',
};

const ACCENTS: Record<string, [string, string]> = {
  É: ['E', 'acute'], È: ['E', 'grave'], Ê: ['E', 'circ'], Ë: ['E', 'diaer'],
  À: ['A', 'grave'], Â: ['A', 'circ'], Ä: ['A', 'diaer'], Ç: ['C', 'cedil'],
  Ô: ['O', 'circ'], Ö: ['O', 'diaer'], Û: ['U', 'circ'], Ù: ['U', 'grave'], Ü: ['U', 'diaer'],
  Î: ['I', 'circ'], Ï: ['I', 'diaer'], Ÿ: ['Y', 'diaer'],
};
const MARKS: Record<string, string[]> = {
  acute: ['..#', '.#.'],
  grave: ['#..', '.#.'],
  circ: ['.#.', '#.#'],
  diaer: ['#.#', '...'],
  cedil: ['.#.', '#..'],
};

export const GLYPH_H = 11; // 2 lignes d'accent + 7 + 2 de descente
export const LINE_H = 12;

interface Glyph {
  w: number;
  rows: string[];
  mark?: string;
}
const glyphs = new Map<string, Glyph>();
for (const [k, v] of Object.entries(RAW)) {
  const rows = v.split(' ');
  glyphs.set(k, { w: rows[0].length, rows });
}

function glyph(ch: string): Glyph | null {
  if (ch === ' ') return { w: 3, rows: [] };
  let up = ch.toUpperCase();
  if (ch === 'œ' || ch === 'Œ') up = 'Œ';
  const g = glyphs.get(up);
  if (g) return g;
  const acc = ACCENTS[up];
  if (acc) {
    const base = glyphs.get(acc[0])!;
    return { w: base.w, rows: base.rows, mark: acc[1] };
  }
  return glyphs.get('?')!;
}

function expand(str: string): string {
  return str.replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/\u00a0|\u202f/g, ' ');
}

export function measure(str: string, scale = 1): number {
  let w = 0;
  for (const ch of expand(str)) {
    const g = glyph(ch);
    if (g) w += (g.w + 1) * scale;
  }
  return Math.max(0, w - scale);
}

export interface TextOpts {
  scale?: number;
  shadow?: number; // couleur d'ombre portée
  shadowOffset?: number;
  rowColors?: number[]; // dégradé vertical (7 entrées)
  outline?: number;
}

export function drawText(ctx: Ctx, str: string, x: number, y: number, color: number, o: TextOpts = {}) {
  const s = o.scale ?? 1;
  const draw = (ox: number, oy: number, col: number | null) => {
    let cx = ox;
    for (const ch of expand(str)) {
      const g = glyph(ch);
      if (!g) continue;
      for (let r = 0; r < g.rows.length; r++) {
        const row = g.rows[r];
        ctx.fillStyle = css(col ?? o.rowColors?.[r] ?? color);
        for (let c = 0; c < row.length; c++) if (row[c] === '#') ctx.fillRect(cx + c * s, oy + (r + 2) * s, s, s);
      }
      if (g.mark) {
        const m = MARKS[g.mark];
        const mx = cx + Math.floor((g.w - 3) / 2) * s;
        const my = g.mark === 'cedil' ? oy + 9 * s : oy;
        ctx.fillStyle = css(col ?? color);
        for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) if (m[r][c] === '#') ctx.fillRect(mx + c * s, my + r * s, s, s);
      }
      cx += (g.w + 1) * s;
    }
  };
  if (o.outline !== undefined) {
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) draw(x + dx * s, y + dy * s, o.outline);
  }
  if (o.shadow !== undefined) {
    const so = (o.shadowOffset ?? 1) * s;
    draw(x + so, y + so, o.shadow);
  }
  draw(x, y, null);
}

const cache = new Map<string, Texture>();

/** Texture d'un texte (mise en cache). */
export function textTexture(str: string, color: number, o: TextOpts = {}): Texture {
  const key = `${str}|${color}|${JSON.stringify(o)}`;
  let t = cache.get(key);
  if (t) return t;
  const s = o.scale ?? 1;
  const pad = (o.outline !== undefined ? 1 : 0) * s;
  const so = o.shadow !== undefined ? (o.shadowOffset ?? 1) * s : 0;
  const w = Math.max(1, measure(str, s) + pad * 2 + so);
  const h = GLYPH_H * s + pad * 2 + so;
  const [c, ctx] = makeCanvas(w, h);
  drawText(ctx, str, pad, pad, color, o);
  t = canvasTexture(c);
  if (cache.size > 600) {
    for (const [k, v] of cache) {
      v.destroy(true);
      cache.delete(k);
      if (cache.size < 400) break;
    }
  }
  cache.set(key, t);
  return t;
}

/** Image DOM d'un texte pixel (pour les titres des menus). */
export function textDataUrl(str: string, color: number, o: TextOpts = {}): { url: string; w: number; h: number } {
  const s = o.scale ?? 1;
  const pad = (o.outline !== undefined ? 1 : 0) * s;
  const so = o.shadow !== undefined ? (o.shadowOffset ?? 1) * s : 0;
  const w = Math.max(1, measure(str, s) + pad * 2 + so);
  const h = GLYPH_H * s + pad * 2 + so;
  const [c, ctx] = makeCanvas(w, h);
  drawText(ctx, str, pad, pad, color, o);
  return { url: c.toDataURL(), w, h };
}

/** Découpe un texte en lignes d'une largeur maximale. */
export function wrap(str: string, maxW: number, scale = 1): string[] {
  const words = str.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (measure(t, scale) > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}
