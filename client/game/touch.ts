// Contrôles tactiles (téléphone, tablette), disposés comme une manette :
// - à gauche : joystick de déplacement (toujours visible ; poussé à fond = course) ;
// - à droite : gros bouton ATTAQUE (maintenir = attaquer / bander l'arc ; glisser depuis le bouton = viser à la
//   main, sinon visée automatique sur l'ennemi le plus proche), entouré de Esquive, Action (ramasser, ouvrir,
//   boire), Lancer, Objet suivant et Lâcher ;
// - en haut à gauche : Pause, Carte, Tributs. En spectateur : Tribut précédent/suivant et Colis.
import { B_DODGE, B_DROP, B_INTERACT, B_THROW } from '@shared/sim/types';
import { h } from '../ui/dom';
import type { InputState } from './input';

export function isTouchDevice(): boolean {
  try {
    if ((navigator.maxTouchPoints ?? 0) <= 0 && !('ontouchstart' in window)) return false;
    return matchMedia('(any-pointer: coarse)').matches || !matchMedia('(hover: hover)').matches;
  } catch {
    return false;
  }
}

const RADIUS = 52;
const AIM_DEADZONE = 16;

export class TouchControls {
  el: HTMLElement;
  /** Visée manuelle (glisser depuis le bouton Attaque), sinon null : la session vise automatiquement. */
  manualAim: number | null = null;
  private play: HTMLElement;
  private spect: HTMLElement;
  private top: HTMLElement;
  private moveZone: HTMLElement;
  private base: HTMLElement;
  private knob: HTMLElement;
  private moveId: number | null = null;
  private ox = 0;
  private oy = 0;
  private actionBtn: HTMLElement;
  private actionLabel = '';

  constructor(
    private input: InputState,
    cb: { pause(): void; map(): void; board(on: boolean): void; prev(): void; next(): void; sponsor(): void },
  ) {
    // --- joystick de déplacement ------------------------------------------------
    this.knob = h('div', { class: 'stick-knob' });
    this.base = h('div', { class: 'stick-base' }, this.knob);
    this.moveZone = h('div', { class: 'stick-zone left' }, this.base, h('div', { class: 'stick-hint' }, 'Déplacer'));
    this.bindMove();

    // --- boutons ----------------------------------------------------------------
    const tap = (label: string, cls: string, fn: () => void) => {
      const b = h('button', { class: `touch-btn ${cls}` }, label);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        b.classList.add('down');
        fn();
      });
      for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => b.classList.remove('down'));
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      return b;
    };
    const attack = h('button', { class: 'touch-btn round b-attack' }, h('span', {}, 'ATTAQUE'), h('small', {}, 'glisser : viser'));
    this.bindAttack(attack);
    this.actionBtn = tap('Action', 'round b-act', () => (this.input.edges |= B_INTERACT));
    this.play = h(
      'div',
      { class: 'touch-pad' },
      attack,
      this.actionBtn,
      tap('Esquive', 'round b-dodge', () => (this.input.edges |= B_DODGE)),
      tap('Lancer', 'round b-throw', () => (this.input.edges |= B_THROW)),
      tap('Objet ▸', 'round b-slot', () => (this.input.slot = (this.input.slot + 1) % 4)),
      tap('Lâcher', 'round b-drop', () => (this.input.edges |= B_DROP)),
    );

    this.spect = h(
      'div',
      { class: 'touch-spect' },
      tap('◂ Tribut', 'small', cb.prev),
      tap('Colis', 'small', cb.sponsor),
      tap('Tribut ▸', 'small', cb.next),
    );
    const boardBtn = h('button', { class: 'touch-btn small' }, 'Tributs');
    boardBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      cb.board(true);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) boardBtn.addEventListener(ev, () => cb.board(false));
    this.top = h('div', { class: 'touch-top' }, tap('II', 'small', cb.pause), tap('Carte', 'small', cb.map), boardBtn);
    const rotate = h('div', { class: 'rotate-hint' }, 'Tournez l’appareil en paysage pour mieux jouer');
    this.el = h('div', { class: 'touch-ui' }, this.moveZone, this.play, this.spect, this.top, rotate);
    this.spect.style.display = 'none';
  }

  private bindMove() {
    const zone = this.moveZone;
    zone.addEventListener('pointerdown', (e) => {
      if (this.moveId !== null) return;
      e.preventDefault();
      this.moveId = e.pointerId;
      try {
        zone.setPointerCapture(e.pointerId);
      } catch {
        /* pointeur déjà relâché */
      }
      const r = zone.getBoundingClientRect();
      this.ox = e.clientX - r.left;
      this.oy = e.clientY - r.top;
      this.base.style.left = `${this.ox}px`;
      this.base.style.top = `${this.oy}px`;
      this.base.style.bottom = 'auto';
      zone.classList.add('on');
      this.move(e.clientX - r.left, e.clientY - r.top);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.moveId) return;
      const r = zone.getBoundingClientRect();
      this.move(e.clientX - r.left, e.clientY - r.top);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.moveId) return;
      this.moveId = null;
      zone.classList.remove('on');
      this.base.style.left = '';
      this.base.style.top = '';
      this.base.style.bottom = '';
      this.knob.style.transform = '';
      this.input.touchMove = null;
      this.input.touchSprint = false;
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
  }

  private move(x: number, y: number) {
    let dx = x - this.ox;
    let dy = y - this.oy;
    const d = Math.hypot(dx, dy);
    if (d > RADIUS) {
      dx = (dx / d) * RADIUS;
      dy = (dy / d) * RADIUS;
    }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    this.input.touchMove = d > 6 ? { x: dx / RADIUS, y: dy / RADIUS } : null;
    this.input.touchSprint = d / RADIUS > 0.92;
  }

  /** Bouton Attaque : maintenir pour attaquer ; glisser pour viser à la main. */
  private bindAttack(b: HTMLElement) {
    let id: number | null = null;
    let sx = 0;
    let sy = 0;
    b.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      e.preventDefault();
      e.stopPropagation();
      id = e.pointerId;
      try {
        b.setPointerCapture(e.pointerId);
      } catch {
        /* pointeur déjà relâché */
      }
      sx = e.clientX;
      sy = e.clientY;
      this.manualAim = null;
      this.input.touchAttack = true;
      b.classList.add('down');
    });
    b.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (Math.hypot(dx, dy) > AIM_DEADZONE) this.manualAim = Math.atan2(dy, dx);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      this.input.touchAttack = false;
      this.manualAim = null;
      b.classList.remove('down');
    };
    b.addEventListener('pointerup', end);
    b.addEventListener('pointercancel', end);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Texte du bouton Action selon ce qui est à portée (Ramasser, Ouvrir, Boire). */
  setAction(label: string | null) {
    const l = label ?? 'Action';
    if (l === this.actionLabel) return;
    this.actionLabel = l;
    this.actionBtn.textContent = l;
    this.actionBtn.classList.toggle('ready', !!label);
  }

  setSpectating(on: boolean) {
    this.play.style.display = on ? 'none' : '';
    this.moveZone.style.display = on ? 'none' : '';
    this.spect.style.display = on ? '' : 'none';
    if (on) {
      this.input.touchAttack = false;
      this.input.touchMove = null;
      this.manualAim = null;
    }
  }

  /** Place la rangée du haut sous les jauges du HUD (qui grandissent avec l'échelle). */
  layout(hudScale: number) {
    this.top.style.top = `${Math.round(46 * hudScale) + 6}px`;
  }

  destroy() {
    this.el.remove();
  }
}
