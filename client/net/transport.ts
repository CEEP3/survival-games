// Transports : WebSocket (parties en ligne) et Web Worker (mode Solo). Même interface, même protocole.
import type { ClientMsg, Profile, ServerMsg } from '@shared/protocol';
import { sessionGet, sessionSet } from '../settings';

export interface Transport {
  readonly kind: 'ws' | 'worker' | 'p2p';
  sendJson(msg: ClientMsg): void;
  sendBinary(buf: ArrayBuffer): void;
  onJson: (msg: ServerMsg) => void;
  onBinary: (buf: ArrayBuffer) => void;
  onClose: () => void;
  close(): void;
}

const TOKEN_KEY = 'survival-games.token';

export class WsTransport implements Transport {
  readonly kind = 'ws' as const;
  ws: WebSocket | null = null;
  onJson: (msg: ServerMsg) => void = () => {};
  onBinary: (buf: ArrayBuffer) => void = () => {};
  onClose: () => void = () => {};
  onReconnect: () => void = () => {};
  open = false;
  private closedByUser = false;
  private profile: Profile | null = null;
  private retrying = false;

  static url() {
    // Relatif à la page : marche aussi quand le jeu est servi dans un sous-dossier
    const u = new URL('ws', location.href);
    u.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return u.href;
  }

  connect(profile: Profile, timeoutMs = 5000): Promise<void> {
    this.profile = profile;
    this.closedByUser = false;
    return new Promise((resolve, reject) => {
      let done = false;
      const ws = new WebSocket(WsTransport.url());
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          ws.close();
          reject(new Error('timeout'));
        }
      }, timeoutMs);
      ws.onopen = () => {
        this.open = true;
        ws.send(JSON.stringify({ t: 'hello', profile, token: sessionGet(TOKEN_KEY) ?? undefined } satisfies ClientMsg));
      };
      ws.onmessage = (ev) => {
        if (typeof ev.data === 'string') {
          const msg = JSON.parse(ev.data) as ServerMsg;
          if (msg.t === 'welcome') {
            sessionSet(TOKEN_KEY, msg.token);
            if (!done) {
              done = true;
              clearTimeout(timer);
              resolve();
            }
          }
          this.onJson(msg);
        } else this.onBinary(ev.data as ArrayBuffer);
      };
      ws.onerror = () => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          reject(new Error('ws'));
        }
      };
      ws.onclose = () => {
        this.open = false;
        if (!done) {
          done = true;
          clearTimeout(timer);
          reject(new Error('closed'));
        }
        if (!this.closedByUser) this.onClose();
      };
    });
  }

  /** Tente de se reconnecter pendant `windowMs` (jeton conservé en sessionStorage). */
  async reconnect(windowMs = 15000): Promise<boolean> {
    if (this.retrying || !this.profile) return false;
    this.retrying = true;
    const end = Date.now() + windowMs;
    while (Date.now() < end && !this.closedByUser) {
      try {
        await this.connect(this.profile, 3000);
        this.retrying = false;
        this.onReconnect();
        return true;
      } catch {
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    this.retrying = false;
    return false;
  }

  sendJson(msg: ClientMsg) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }
  sendBinary(buf: ArrayBuffer) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(buf);
  }
  close() {
    this.closedByUser = true;
    this.ws?.close();
    this.ws = null;
    this.open = false;
  }
}

export class WorkerTransport implements Transport {
  readonly kind = 'worker' as const;
  worker: Worker;
  onJson: (msg: ServerMsg) => void = () => {};
  onBinary: (buf: ArrayBuffer) => void = () => {};
  onClose: () => void = () => {};
  constructor() {
    this.worker = new Worker(new URL('./solo.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (ev) => {
      const d = ev.data;
      if (typeof d === 'string') this.onJson(JSON.parse(d));
      else this.onBinary(d as ArrayBuffer);
    };
    this.worker.onerror = (e) => console.error('Erreur du Worker Solo', e);
  }
  start(profile: Profile, seed: number, setup: { difficulty: string; bots: number; arena: string }) {
    this.worker.postMessage({ t: 'solo-start', profile, seed, ...setup });
  }
  sendJson(msg: ClientMsg) {
    this.worker.postMessage(JSON.stringify(msg));
  }
  sendBinary(buf: ArrayBuffer) {
    this.worker.postMessage(buf, [buf]);
  }
  close() {
    this.worker.terminate();
  }
}
