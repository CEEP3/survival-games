// Application PixiJS : résolution interne basse (~480×270), mise à l'échelle entière, sans anticrénelage.
import { Application, Container } from 'pixi.js';
import 'pixi.js/graphics';

export interface Scene {
  root: Container;
  update(dt: number): void;
  resize(w: number, h: number): void;
  destroy(): void;
}

export class PixelApp {
  app = new Application();
  scale = 1;
  w = 480;
  h = 270;
  scene: Scene | null = null;
  private resizeListeners: ((w: number, h: number, s: number) => void)[] = [];

  async init(parent: HTMLElement) {
    const opts = {
      width: 480,
      height: 270,
      background: 0x120a22,
      antialias: false,
      resolution: 1,
      autoDensity: false,
      roundPixels: true,
      powerPreference: 'high-performance' as const,
    };
    try {
      await this.app.init({ ...opts, preference: 'webgl' });
    } catch {
      // repli : rendu Canvas 2D
      await this.app.init({ ...opts, preference: 'canvas' as any });
    }
    parent.appendChild(this.app.canvas);
    this.app.canvas.style.imageRendering = 'pixelated';
    window.addEventListener('resize', () => this.fit());
    this.fit();
    this.app.ticker.add((t) => {
      const dt = Math.min(0.1, t.deltaMS / 1000);
      this.scene?.update(dt);
    });
  }

  fit() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    // échelle entière choisie pour garder environ 270 px de hauteur interne
    const s = Math.max(1, Math.round(Math.min(H / 270, W / 400)));
    this.scale = s;
    this.w = Math.ceil(W / s);
    this.h = Math.ceil(H / s);
    this.app.renderer.resize(this.w, this.h);
    const c = this.app.canvas;
    c.style.width = `${this.w * s}px`;
    c.style.height = `${this.h * s}px`;
    this.scene?.resize(this.w, this.h);
    for (const l of this.resizeListeners) l(this.w, this.h, s);
  }

  onResize(l: (w: number, h: number, s: number) => void) {
    this.resizeListeners.push(l);
  }

  setScene(s: Scene | null) {
    if (this.scene) {
      this.app.stage.removeChild(this.scene.root);
      this.scene.destroy();
    }
    this.scene = s;
    if (s) {
      this.app.stage.addChild(s.root);
      s.resize(this.w, this.h);
    }
  }

  /** Coordonnées écran (CSS) → coordonnées internes. */
  toInternal(x: number, y: number): [number, number] {
    const r = this.app.canvas.getBoundingClientRect();
    return [(x - r.left) / this.scale, (y - r.top) / this.scale];
  }
}

export const pixelApp = new PixelApp();
