// Contrôles tactiles : joystick gauche = déplacement (à fond = course), joystick droit = visée (poussé loin =
// attaque maintenue), boutons d'action. Affichés seulement sur les écrans tactiles.
import { B_DODGE, B_INTERACT, B_THROW } from '@shared/sim/types';
import { h } from '../ui/dom';
import type { InputState } from './input';

export function isTouchDevice(): boolean {
  return (navigator.maxTouchPoints ?? 0) > 0 && matchMedia('(pointer: coarse)').matches;
}

interface Stick {
  zone: HTMLElement;
  base: HTMLElement;
  knob: HTMLElement;
  id: number | null;
  ox: number;
  oy: number;
}

const RADIUS = 52;

export class TouchControls {
  el: HTMLElement;
  private play: HTMLElement;
  private spect: HTMLElement;
  private left: Stick;
  private right: Stick;

  constructor(
    private input: InputState,
    cb: { pause(): void; map(): void; board(on: boolean): void; prev(): void; next(): void; sponsor(): void },
  ) {
    this.left = this.stick('left');
    this.right = this.stick('right');
    const tap = (label: string, cls: string, fn: () => void) => {
      const b = h('button', { class: `touch-btn ${cls}` }, label);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      });
      return b;
    };
    const boardBtn = h('button', { class: 'touch-btn small' }, 'Tributs');
    boardBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      cb.board(true);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) boardBtn.addEventListener(ev, () => cb.board(false));

    this.play = h(
      'div',
      { class: 'touch-actions' },
      tap('Esquive', 'b-dodge', () => (this.input.edges |= B_DODGE)),
      tap('Action', 'b-act', () => (this.input.edges |= B_INTERACT)),
      tap('Lancer', 'b-throw', () => (this.input.edges |= B_THROW)),
      tap('Objet ▸', 'b-slot', () => (this.input.slot = (this.input.slot + 1) % 4)),
    );
    this.spect = h(
      'div',
      { class: 'touch-spect' },
      tap('◂', 'small', cb.prev),
      tap('Colis', 'small', cb.sponsor),
      tap('▸', 'small', cb.next),
    );
    const top = h('div', { class: 'touch-top' }, tap('II', 'small', cb.pause), tap('Carte', 'small', cb.map), boardBtn);
    this.el = h('div', { class: 'touch-ui' }, this.left.zone, this.right.zone, this.play, this.spect, top);
    this.spect.style.display = 'none';
  }

  private stick(side: 'left' | 'right'): Stick {
    const knob = h('div', { class: 'stick-knob' });
    const base = h('div', { class: 'stick-base' }, knob);
    const zone = h('div', { class: `stick-zone ${side}` }, base);
    const s: Stick = { zone, base, knob, id: null, ox: 0, oy: 0 };
    zone.addEventListener('pointerdown', (e) => {
      if (s.id !== null) return;
      e.preventDefault();
      s.id = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      const r = zone.getBoundingClientRect();
      s.ox = e.clientX - r.left;
      s.oy = e.clientY - r.top;
      base.style.left = `${s.ox}px`;
      base.style.top = `${s.oy}px`;
      base.classList.add('on');
      this.move(side, s, e.clientX - r.left, e.clientY - r.top);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== s.id) return;
      const r = zone.getBoundingClientRect();
      this.move(side, s, e.clientX - r.left, e.clientY - r.top);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== s.id) return;
      s.id = null;
      base.classList.remove('on');
      knob.style.transform = '';
      if (side === 'left') {
        this.input.touchMove = null;
        this.input.touchSprint = false;
      } else this.input.touchAttack = false;
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    return s;
  }

  private move(side: 'left' | 'right', s: Stick, x: number, y: number) {
    let dx = x - s.ox;
    let dy = y - s.oy;
    const d = Math.hypot(dx, dy);
    if (d > RADIUS) {
      dx = (dx / d) * RADIUS;
      dy = (dy / d) * RADIUS;
    }
    s.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const k = Math.min(1, d / RADIUS);
    if (side === 'left') {
      this.input.touchMove = d > 6 ? { x: (dx / RADIUS), y: (dy / RADIUS) } : null;
      this.input.touchSprint = k > 0.92;
    } else if (d > 6) {
      this.input.touchAim = Math.atan2(dy, dx);
      this.input.touchAttack = k > 0.6;
    }
  }

  setSpectating(on: boolean) {
    this.play.style.display = on ? 'none' : '';
    this.left.zone.style.display = on ? 'none' : '';
    this.right.zone.style.display = on ? 'none' : '';
    this.spect.style.display = on ? '' : 'none';
  }

  destroy() {
    this.el.remove();
  }
}
