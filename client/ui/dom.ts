// Utilitaires d'interface DOM : cadres pixel en 9-slice générés en code, textes bitmap, modales.
import { makeCanvas, rect, px } from '../gfx/pixel';
import { textDataUrl } from '../gfx/font';

type Attrs = Record<string, any> & { class?: string; style?: string };
type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.setAttribute('style', v);
    else if (k in el && typeof v !== 'string') (el as any)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

/** Image d'un texte en police pixel. */
export function pixText(text: string, color = 0xf2c14e, scale = 2, shadow: number | null = 0x1a0e10): HTMLImageElement {
  const { url, w, h: hh } = textDataUrl(text, color, shadow === null ? {} : { shadow });
  const img = h('img', { src: url, alt: text, class: 'pixtext', draggable: false });
  img.style.width = `${w * scale}px`;
  img.style.height = `${hh * scale}px`;
  return img;
}

function frame(fill: number, light: number, mid: number, dark: number, rivets = false): string {
  const [c, ctx] = makeCanvas(16, 16);
  rect(ctx, 0, 0, 16, 16, 0x140d1c);
  rect(ctx, 1, 1, 14, 14, mid);
  rect(ctx, 1, 1, 14, 1, light);
  rect(ctx, 1, 1, 1, 14, light);
  rect(ctx, 1, 14, 14, 1, dark);
  rect(ctx, 14, 1, 1, 14, dark);
  rect(ctx, 3, 3, 10, 10, 0x140d1c);
  rect(ctx, 4, 4, 8, 8, fill);
  // coins arrondis
  for (const [x, y] of [[0, 0], [15, 0], [0, 15], [15, 15]]) ctx.clearRect(x, y, 1, 1);
  if (rivets) for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) px(ctx, x, y, 0xfff0b0);
  return c.toDataURL();
}

export function installFrames() {
  const root = document.documentElement.style;
  root.setProperty('--frame-btn', `url(${frame(0x2b2140, 0xfff0b0, 0xf2c14e, 0xb07d1f)})`);
  root.setProperty('--frame-btn-hover', `url(${frame(0x45346a, 0xffffff, 0xffd870, 0xc88a2a)})`);
  root.setProperty('--frame-btn-down', `url(${frame(0x1e1630, 0xb07d1f, 0xd8a83a, 0xfff0b0)})`);
  root.setProperty('--frame-panel', `url(${frame(0x1e1630, 0xd8a85a, 0xa8743a, 0x6a4420, true)})`);
  root.setProperty('--frame-inset', `url(${frame(0x120c1c, 0x3a2a50, 0x2b2140, 0x4a3a66)})`);
  root.setProperty('--frame-card', `url(${frame(0x2b2140, 0x6a5a8a, 0x4a3a66, 0x2a1e3e)})`);
}

// --- Modales ---------------------------------------------------------------------
let modalStack: HTMLElement[] = [];

export function openModal(title: string, body: Node, opts: { onClose?: () => void; wide?: boolean; closable?: boolean } = {}) {
  const ui = document.getElementById('ui')!;
  const close = () => closeModal(back);
  const head = h(
    'div',
    { class: 'modal-head' },
    pixText(title, 0xf2c14e, 3),
    opts.closable === false ? null : h('button', { class: 'modal-x', title: 'Fermer', onclick: close }, '✕'),
  );
  const box = h('div', { class: `panel modal${opts.wide ? ' wide' : ''}` }, head, h('div', { class: 'modal-body' }, body));
  const back = h('div', { class: 'modal-back' }, box);
  (back as any)._onClose = opts.onClose;
  back.addEventListener('mousedown', (e) => {
    if (e.target === back && opts.closable !== false) close();
  });
  ui.appendChild(back);
  modalStack.push(back);
  return { el: back, box, close };
}

export function closeModal(el?: HTMLElement) {
  const target = el ?? modalStack[modalStack.length - 1];
  if (!target) return;
  modalStack = modalStack.filter((m) => m !== target);
  target.remove();
  (target as any)._onClose?.();
}

export function closeAllModals() {
  while (modalStack.length) closeModal();
}

export function topModal(): HTMLElement | undefined {
  return modalStack[modalStack.length - 1];
}

export function toast(text: string, ms = 2600) {
  const t = h('div', { class: 'toast panel' }, text);
  document.getElementById('ui')!.appendChild(t);
  setTimeout(() => t.classList.add('out'), ms - 400);
  setTimeout(() => t.remove(), ms);
}

export function btn(label: string, onclick: () => void, cls = ''): HTMLButtonElement {
  return h('button', { class: `btn ${cls}`, onclick }, pixText(label, 0xfff0b0, 2));
}

export function slider(value: number, onInput: (v: number) => void, min = 0, max = 1, step = 0.05): HTMLInputElement {
  const s = h('input', { type: 'range', min, max, step, class: 'pix-range' }) as HTMLInputElement;
  s.value = String(value);
  s.addEventListener('input', () => onInput(Number(s.value)));
  return s;
}
