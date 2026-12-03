// Dressing : aperçu pixel art rotatif (Face, Profil, Dos), animation d'attente, arme en vitrine.
import { h, openModal, btn, pixText } from './dom';
import { fr } from '../i18n/fr';
import { prefs, savePrefs } from '../settings';
import { DISTRICT_COLORS } from '@shared/config';
import { I, ITEMS } from '@shared/items';
import { tributeSheet, FW, FH, type Dir } from '../gfx/character';
import { itemAtlas, gripOf } from '../gfx/items';
import { css } from '../gfx/pixel';
import { SKIN, HAIR, EYES, HAIR_STYLES, OUTFITS, ACCESSORIES, SKIN_NAMES, HAIR_NAMES, EYE_NAMES } from '../gfx/palette';
import { sfx } from '../audio/synth';
import type { Appearance } from '@shared/sim/types';

const SHOWCASE = [I.FISTS, I.DAGGER, I.MACHETE, I.SPEAR, I.AXE, I.TRIDENT, I.BOW, I.SLING];
// 4 orientations : 0 face, 1 profil droit, 2 dos, 3 profil gauche
const VIEWS: { dir: Dir; flip: boolean }[] = [
  { dir: 0, flip: false },
  { dir: 2, flip: false },
  { dir: 1, flip: false },
  { dir: 2, flip: true },
];

export function openDressing(onDone: () => void) {
  const D = fr.dressing;
  const SCALE = 8;
  const canvas = h('canvas', { width: FW * SCALE + 64, height: FH * SCALE + 32, class: 'pix' }) as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  let view = 0;
  let t = 0;
  let flourish = 0;
  let raf = 0;
  const atlas = itemAtlas();
  const iconImgs = new Map<number, HTMLImageElement>();
  for (const id of SHOWCASE) {
    const im = new Image();
    im.src = atlas.dataUrls[id];
    iconImgs.set(id, im);
  }

  const draw = () => {
    t += 1 / 60;
    if (flourish > 0) flourish -= 1 / 60;
    else if (Math.random() < 0.004) flourish = 0.5;
    const sheet = tributeSheet(prefs.appearance, prefs.district);
    const v = VIEWS[view];
    // image : attente (2 images) ou geste de l'arme
    let frame = Math.floor(t * 2) % 2;
    if (flourish > 0.15) frame = prefs.showcase === I.BOW ? 7 : 6;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const ox = 32;
    const oy = 8;
    // ombre
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(ox + 3 * SCALE, oy + (FH - 1.5) * SCALE, 10 * SCALE, SCALE);
    const weaponBehind = v.dir === 1;
    const drawWeapon = () => {
      const id = prefs.showcase;
      if (id === I.FISTS) return;
      const im = iconImgs.get(id);
      if (!im || !im.complete) return;
      const [gx, gy] = gripOf(id);
      let hx: number;
      let hy: number;
      let rot: number;
      if (v.dir === 0) {
        hx = 12.5;
        hy = 16;
        rot = flourish > 0.15 ? 0.6 : -0.15;
      } else if (v.dir === 1) {
        hx = 3.5;
        hy = 15;
        rot = -0.4;
      } else {
        hx = 9;
        hy = 15.5;
        rot = flourish > 0.15 ? 0.9 : 0.15;
      }
      if (id === I.BOW && flourish > 0.15) rot = v.dir === 2 ? Math.PI / 4 : 0;
      ctx.save();
      const fx = v.flip ? FW - hx : hx;
      ctx.translate(ox + fx * SCALE, oy + (hy + Math.floor(t * 2) % 2) * SCALE);
      if (v.flip) ctx.scale(-1, 1);
      ctx.rotate(rot);
      ctx.drawImage(im, -gx * SCALE, -gy * SCALE, 16 * SCALE, 16 * SCALE);
      ctx.restore();
    };
    if (weaponBehind) drawWeapon();
    ctx.save();
    if (v.flip) {
      ctx.translate(ox * 2 + FW * SCALE, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(sheet.canvas, frame * FW, v.dir * FH, FW, FH, ox, oy, FW * SCALE, FH * SCALE);
    ctx.restore();
    if (!weaponBehind) drawWeapon();
    raf = requestAnimationFrame(draw);
  };

  // rotation au glisser
  let dragX: number | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    dragX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (dragX === null) return;
    const dx = e.clientX - dragX;
    if (Math.abs(dx) > 40) {
      view = (view + (dx > 0 ? 3 : 1)) % 4;
      dragX = e.clientX;
      highlight();
    }
  });
  canvas.addEventListener('pointerup', () => (dragX = null));

  const viewBtns = [D.front, D.side, D.back].map((label, i) =>
    h('button', { onclick: () => ((view = [0, 1, 2][i]), highlight(), sfx('ui')) }, label),
  );
  const highlight = () => viewBtns.forEach((b, i) => b.classList.toggle('on', [0, 1, 2][i] === view || (i === 1 && view === 3)));
  highlight();
  const rotL = h('button', { onclick: () => ((view = (view + 3) % 4), highlight()) }, '⟲');
  const rotR = h('button', { onclick: () => ((view = (view + 1) % 4), highlight()) }, '⟳');

  const preview = h(
    'div',
    { class: 'preview' },
    h('div', { class: 'preview-stage', style: `width:${canvas.width}px;height:${canvas.height}px` }, canvas),
    h('div', { class: 'seg' }, rotL, ...viewBtns, rotR),
  );

  // --- sélecteurs ---
  const set = (patch: Partial<Appearance>) => {
    savePrefs({ appearance: { ...prefs.appearance, ...patch } });
    sfx('ui');
    render();
  };
  const stepper = (labels: string[], cur: () => number, onSet: (v: number) => void) => {
    const val = h('span', { class: 'val' });
    const upd = () => (val.textContent = labels[cur()]);
    upd();
    const wrap = h(
      'div',
      { class: 'stepper' },
      h('button', { onclick: () => (onSet((cur() + labels.length - 1) % labels.length), upd()) }, '◀'),
      val,
      h('button', { onclick: () => (onSet((cur() + 1) % labels.length), upd()) }, '▶'),
    );
    return wrap;
  };
  const swatches = (cols: number[], names: string[], cur: () => number, onSet: (v: number) => void) => {
    const w = h('div', { class: 'swatches' });
    cols.forEach((c, i) => {
      const s = h('div', { class: `swatch${cur() === i ? ' on' : ''}`, title: names[i], style: `background:${css(c)}` });
      s.onclick = () => {
        onSet(i);
        w.querySelectorAll('.swatch').forEach((x, k) => x.classList.toggle('on', k === i));
      };
      w.append(s);
    });
    return w;
  };

  const picker = h('div', { class: 'picker' });
  const render = () => {
    picker.innerHTML = '';
    const a = prefs.appearance;
    const row = (label: string, ctl: Node) => picker.append(h('div', {}, label), ctl);
    row(
      D.district,
      swatches(DISTRICT_COLORS, DISTRICT_COLORS.map((_, i) => fr.menu.district(i + 1)), () => prefs.district, (v) => {
        savePrefs({ district: v });
        sfx('ui');
      }),
    );
    row(D.hair, stepper(HAIR_STYLES, () => a.hair, (v) => set({ hair: v })));
    row(D.hairColor, swatches(HAIR.map((c) => c[0]), HAIR_NAMES, () => a.hairColor, (v) => set({ hairColor: v })));
    row(D.skin, swatches(SKIN.map((c) => c[0]), SKIN_NAMES, () => a.skin, (v) => set({ skin: v })));
    row(D.eyes, swatches(EYES, EYE_NAMES, () => a.eyes, (v) => set({ eyes: v })));
    row(D.outfit, stepper(OUTFITS, () => a.outfit, (v) => set({ outfit: v })));
    row(D.accessory, stepper(ACCESSORIES, () => a.accessory, (v) => set({ accessory: v })));
    row(
      D.showcase,
      stepper(SHOWCASE.map((id) => ITEMS[id].name), () => Math.max(0, SHOWCASE.indexOf(prefs.showcase)), (v) => {
        savePrefs({ showcase: SHOWCASE[v] });
        flourish = 0.6;
        sfx('swing');
      }),
    );
  };
  render();

  const randomize = () => {
    const r = (n: number) => Math.floor(Math.random() * n);
    savePrefs({
      district: r(12),
      appearance: { hair: r(8), hairColor: r(8), skin: r(6), eyes: r(5), outfit: r(6), accessory: r(8) },
    });
    sfx('pickup');
    render();
  };

  const body = h(
    'div',
    {},
    h('div', { class: 'dressing' }, preview, h('div', {}, picker)),
    h('div', { class: 'end-actions' }, btn(D.random, randomize, 'small'), btn(D.done, () => m.close())),
  );
  const m = openModal(D.title, body, {
    wide: true,
    onClose: () => {
      cancelAnimationFrame(raf);
      onDone();
    },
  });
  void pixText;
  raf = requestAnimationFrame(draw);
}
