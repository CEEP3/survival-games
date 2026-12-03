// Entrées clavier / souris (et état partagé avec les contrôles tactiles).
import { prefs } from '../settings';
import {
  B_ALT, B_ALT_EDGE, B_ATTACK, B_ATTACK_EDGE, B_DODGE, B_DROP, B_INTERACT, B_SPRINT, B_THROW, type Input,
} from '@shared/sim/types';

export class InputState {
  keys = new Set<string>();
  mouseX = 0; // coordonnées écran CSS
  mouseY = 0;
  left = false;
  right = false;
  edges = 0;
  slot = 0;
  aim = 0;
  seq = 0;
  enabled = true;
  // contrôles tactiles
  touchMove: { x: number; y: number } | null = null;
  touchAim: number | null = null;
  touchAttack = false;
  touchSprint = false;
  onKey: (code: string, e: KeyboardEvent) => boolean = () => false;
  onWheel: (dir: number) => void = () => {};
  private listeners: [string, EventListener, any?][] = [];

  attach(canvas: HTMLElement) {
    const on = (target: EventTarget, ev: string, fn: (e: any) => void, opts?: any) => {
      target.addEventListener(ev, fn, opts);
      this.listeners.push([ev, fn as EventListener, target]);
    };
    on(window, 'keydown', (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (this.onKey(e.code, e)) {
        e.preventDefault();
        return;
      }
      if (!this.enabled) return;
      const k = this.normKey(e);
      if (!this.keys.has(k)) {
        if (k === 'dodge') this.edges |= B_DODGE;
        if (k === 'interact') this.edges |= B_INTERACT;
        if (k === 'drop') this.edges |= B_DROP;
        if (k === 'throw') this.edges |= B_THROW;
        if (k.startsWith('slot')) this.slot = Number(k.slice(4));
      }
      this.keys.add(k);
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    on(window, 'keyup', (e: KeyboardEvent) => {
      this.keys.delete(this.normKey(e));
    });
    on(window, 'blur', () => {
      this.keys.clear();
      this.left = this.right = false;
    });
    on(window, 'mousemove', (e: MouseEvent) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
    });
    on(canvas, 'mousedown', (e: MouseEvent) => {
      if (!this.enabled) return;
      if (e.button === 0) {
        this.left = true;
        this.edges |= B_ATTACK_EDGE;
      } else if (e.button === 2) {
        this.right = true;
        this.edges |= B_ALT_EDGE;
      }
    });
    on(window, 'mouseup', (e: MouseEvent) => {
      if (e.button === 0) this.left = false;
      else if (e.button === 2) this.right = false;
    });
    on(canvas, 'contextmenu', (e: Event) => e.preventDefault());
    on(
      canvas,
      'wheel',
      (e: WheelEvent) => {
        e.preventDefault();
        if (!this.enabled) return;
        const d = Math.sign(e.deltaY);
        this.slot = (this.slot + d + 4) % 4;
        this.onWheel(d);
      },
      { passive: false },
    );
  }

  detach() {
    for (const [ev, fn, target] of this.listeners) (target as EventTarget).removeEventListener(ev, fn);
    this.listeners = [];
  }

  private normKey(e: KeyboardEvent): string {
    const key = (e.key || '').toLowerCase();
    const az = prefs.layout === 'azerty';
    if (e.code === 'ArrowUp' || key === (az ? 'z' : 'w')) return 'up';
    if (e.code === 'ArrowDown' || key === 's') return 'down';
    if (e.code === 'ArrowLeft' || key === (az ? 'q' : 'a')) return 'left';
    if (e.code === 'ArrowRight' || key === 'd') return 'right';
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') return 'sprint';
    if (e.code === 'Space') return 'dodge';
    if (key === 'e') return 'interact';
    if (key === 'g') return 'drop';
    if (key === 'r') return 'throw';
    if (/^Digit[1-4]$/.test(e.code)) return 'slot' + (Number(e.code.slice(5)) - 1);
    return e.code;
  }

  /** Construit l'entrée à envoyer pour ce tick (et consomme les fronts montants). */
  build(aim: number): Input {
    let mx = 0;
    let my = 0;
    if (this.enabled) {
      if (this.keys.has('left')) mx -= 1;
      if (this.keys.has('right')) mx += 1;
      if (this.keys.has('up')) my -= 1;
      if (this.keys.has('down')) my += 1;
      if (this.touchMove) {
        mx = Math.abs(this.touchMove.x) > 0.35 ? Math.sign(this.touchMove.x) : 0;
        my = Math.abs(this.touchMove.y) > 0.35 ? Math.sign(this.touchMove.y) : 0;
      }
    }
    let buttons = this.edges;
    if (this.enabled) {
      if (this.left || this.touchAttack) buttons |= B_ATTACK;
      if (this.right) buttons |= B_ALT;
      if (this.keys.has('sprint') || this.touchSprint) buttons |= B_SPRINT;
    }
    this.edges = 0;
    if (this.touchAim !== null) aim = this.touchAim;
    this.aim = aim;
    return { seq: ++this.seq, mx, my, aim, buttons, slot: this.slot };
  }
}
