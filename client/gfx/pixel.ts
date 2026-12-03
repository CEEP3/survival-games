// Utilitaires de dessin pixel par pixel sur canvas hors écran, et conversion en textures PixiJS.
import { Rectangle, Texture, TextureSource } from 'pixi.js';

TextureSource.defaultOptions.scaleMode = 'nearest';

export type Ctx = CanvasRenderingContext2D;

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

export function css(c: number, a = 1): string {
  const r = (c >> 16) & 255;
  const g = (c >> 8) & 255;
  const b = c & 255;
  return a >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`;
}

/** Éclaircit (k > 0) ou assombrit (k < 0) une couleur. */
export function shade(c: number, k: number): number {
  let r = (c >> 16) & 255;
  let g = (c >> 8) & 255;
  let b = c & 255;
  if (k >= 0) {
    r += (255 - r) * k;
    g += (255 - g) * k;
    b += (255 - b) * k;
  } else {
    r *= 1 + k;
    g *= 1 + k;
    b *= 1 + k;
  }
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

export function mix(a: number, b: number, k: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * k) << 16) | (Math.round(ag + (bg - ag) * k) << 8) | Math.round(ab + (bb - ab) * k);
}

export function px(ctx: Ctx, x: number, y: number, c: number, a = 1) {
  ctx.fillStyle = css(c, a);
  ctx.fillRect(x, y, 1, 1);
}

export function rect(ctx: Ctx, x: number, y: number, w: number, h: number, c: number, a = 1) {
  ctx.fillStyle = css(c, a);
  ctx.fillRect(x, y, w, h);
}

export function line(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, c: number) {
  x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
  const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    px(ctx, x0, y0, c);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

export function disc(ctx: Ctx, cx: number, cy: number, r: number, c: number, a = 1) {
  for (let y = -Math.ceil(r); y <= r; y++)
    for (let x = -Math.ceil(r); x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) px(ctx, Math.round(cx + x), Math.round(cy + y), c, a);
}

export function ellipse(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, c: number, a = 1) {
  for (let y = -Math.ceil(ry); y <= ry; y++)
    for (let x = -Math.ceil(rx); x <= rx; x++)
      if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1.05) px(ctx, Math.round(cx + x), Math.round(cy + y), c, a);
}

/**
 * Dessine une matrice de pixels : chaque caractère est une entrée de palette ('.' = transparent).
 */
export function matrix(ctx: Ctx, rows: string[], pal: Record<string, number>, ox = 0, oy = 0, flip = false) {
  const w = rows[0]?.length ?? 0;
  for (let y = 0; y < rows.length; y++) {
    const r = rows[y];
    for (let x = 0; x < r.length; x++) {
      const ch = r[x];
      if (ch === '.' || ch === ' ') continue;
      const c = pal[ch];
      if (c === undefined) continue;
      px(ctx, ox + (flip ? w - 1 - x : x), oy + y, c);
    }
  }
}

/** Ajoute un contour sombre autour des pixels opaques d'une zone. */
export function outline(ctx: Ctx, x0: number, y0: number, w: number, h: number, c: number, a = 1) {
  const img = ctx.getImageData(x0, y0, w, h);
  const d = img.data;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 40;
  const marks: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (solid(x, y)) continue;
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) marks.push(x, y);
    }
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  for (let i = 0; i < marks.length; i += 2) {
    const k = (marks[i + 1] * w + marks[i]) * 4;
    d[k] = r; d[k + 1] = g; d[k + 2] = b; d[k + 3] = Math.round(255 * a);
  }
  ctx.putImageData(img, x0, y0);
}

/** Remplace toutes les couleurs opaques par du blanc (image de « flash » de dégâts). */
export function whiten(ctx: Ctx, x0: number, y0: number, w: number, h: number, k = 0.75) {
  const img = ctx.getImageData(x0, y0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    d[i] += (255 - d[i]) * k;
    d[i + 1] += (255 - d[i + 1]) * k;
    d[i + 2] += (255 - d[i + 2]) * k;
  }
  ctx.putImageData(img, x0, y0);
}

export function canvasTexture(c: HTMLCanvasElement): Texture {
  const t = Texture.from(c);
  t.source.scaleMode = 'nearest';
  return t;
}

export function subTexture(base: Texture, x: number, y: number, w: number, h: number): Texture {
  return new Texture({ source: base.source, frame: new Rectangle(x, y, w, h) });
}

/** Petit générateur de bruit déterministe pour les textures. */
export function noise2(x: number, y: number, s = 0): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
