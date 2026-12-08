// Salon privé pair à pair (version web, sans serveur de jeu) :
// - l'hôte fait tourner la logique du serveur dans un Web Worker (room.worker.ts) et joue lui-même par un transport
//   local ;
// - les invités se connectent directement à son navigateur par WebRTC (canal de données fiable et ordonné) ;
// - la mise en relation (offre/réponse WebRTC) passe par PocketBase, sur le serveur de la maison (signal.ts), quelques messages seulement.
import type { ClientMsg, Profile, ServerMsg } from '@shared/protocol';
import type { Transport } from './transport';
import type { FromWorker, ToWorker } from './room.worker';
import { openSignal, randomP2PCode, SignalError, type Signal } from './signal';

const ICE: RTCConfiguration = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }],
};
const MAX_GUESTS = 11;

/** Attend la fin de la collecte des candidats ICE (signalisation sans « trickle » : un seul message par sens). */
function gathered(pc: RTCPeerConnection, maxMs = 3000): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', check);
      resolve();
    };
    const check = () => pc.iceGatheringState === 'complete' && done();
    const timer = setTimeout(done, maxMs);
    pc.addEventListener('icegatheringstatechange', check);
  });
}

abstract class BaseTransport implements Transport {
  readonly kind = 'p2p' as const;
  onJson: (msg: ServerMsg) => void = () => {};
  onBinary: (buf: ArrayBuffer) => void = () => {};
  onClose: () => void = () => {};
  open = true;
  abstract code: string;
  abstract sendJson(msg: ClientMsg): void;
  abstract sendBinary(buf: ArrayBuffer): void;
  abstract close(): void;

  protected receive(d: string | ArrayBuffer) {
    if (typeof d === 'string') this.onJson(JSON.parse(d));
    else this.onBinary(d);
  }

  protected closed() {
    if (!this.open) return;
    this.open = false;
    this.onClose();
  }

  /** Envoie `hello` et attend `welcome` (même poignée de main qu'en ligne). */
  protected handshake(profile: Profile, timeoutMs = 8000): Promise<void> {
    return new Promise((resolve, reject) => {
      const prev = this.onJson;
      const timer = setTimeout(() => {
        this.onJson = prev;
        reject(new Error('timeout'));
      }, timeoutMs);
      this.onJson = (msg) => {
        if (msg.t === 'welcome') {
          clearTimeout(timer);
          this.onJson = prev;
          resolve();
        }
      };
      this.sendJson({ t: 'hello', profile });
    });
  }
}

interface Guest {
  pc: RTCPeerConnection;
  dc: RTCDataChannel;
  open: boolean;
}

// =============================================================================
//  Hôte
// =============================================================================
export class P2PHostTransport extends BaseTransport {
  code = '';
  readonly hosting = true;
  private worker: Worker;
  private signal: Signal | null = null;
  private guests = new Map<string, Guest>();

  private constructor() {
    super();
    this.worker = new Worker(new URL('./room.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (ev: MessageEvent<FromWorker>) => {
      const m = ev.data;
      if (m.t === 'send') {
        if (m.cid === 'local') this.receive(m.data);
        else {
          const g = this.guests.get(m.cid);
          if (g?.open && g.dc.readyState === 'open') g.dc.send(m.data as any);
        }
      } else if (m.t === 'kick') this.drop(m.cid);
    };
    this.worker.onerror = (e) => console.error('Erreur du Worker de salon', e);
  }

  static async create(profile: Profile): Promise<P2PHostTransport> {
    const t = new P2PHostTransport();
    try {
      // un code libre (pas utilisé dans la table depuis 30 min)
      for (let i = 0; i < 6; i++) {
        const code = randomP2PCode();
        const s = await openSignal(code);
        if (i < 5 && (await s.busy())) {
          s.close();
          continue;
        }
        t.code = code;
        t.signal = s;
        break;
      }
      t.signal!.onMessage = (from, msg) => t.onSignal(from, msg);
      t.post({ t: 'code', code: t.code });
      t.post({ t: 'open', cid: 'local' });
      await t.handshake(profile);
      return t;
    } catch (e) {
      t.close();
      throw e;
    }
  }

  private post(m: ToWorker, transfer: Transferable[] = []) {
    this.worker.postMessage(m, transfer);
  }

  private async onSignal(from: string, msg: SignalMsg2) {
    if (msg.k === 'bye') {
      this.drop(from);
      return;
    }
    if (msg.k === 'answer') {
      const g = this.guests.get(from);
      if (g && msg.sdp && g.pc.signalingState === 'have-local-offer') {
        await g.pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp }).catch(() => this.drop(from));
      }
      return;
    }
    if (msg.k !== 'join' || this.guests.has(from) || this.guests.size >= MAX_GUESTS) return;
    const pc = new RTCPeerConnection(ICE);
    const dc = pc.createDataChannel('game', { ordered: true });
    dc.binaryType = 'arraybuffer';
    const g: Guest = { pc, dc, open: false };
    this.guests.set(from, g);
    dc.onopen = () => {
      g.open = true;
      this.post({ t: 'open', cid: from });
    };
    dc.onmessage = (ev) => {
      if (!g.open) return;
      const data = ev.data as string | ArrayBuffer;
      if (typeof data !== 'string' && !(data instanceof ArrayBuffer)) return;
      if (typeof data === 'string' && data.length > 4000) return;
      this.post({ t: 'msg', cid: from, data });
    };
    dc.onclose = () => this.drop(from);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.drop(from);
    };
    // invité qui n'arrive jamais au bout de la connexion
    setTimeout(() => {
      if (this.guests.get(from) === g && !g.open) this.drop(from);
    }, 25000);
    try {
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc);
      await this.signal?.send({ k: 'offer', to: from, sdp: pc.localDescription!.sdp });
    } catch {
      this.drop(from);
    }
  }

  private drop(cid: string) {
    if (cid === 'local') {
      this.close();
      return;
    }
    const g = this.guests.get(cid);
    if (!g) return;
    this.guests.delete(cid);
    if (g.open) this.post({ t: 'close', cid });
    g.open = false;
    try {
      g.dc.close();
      g.pc.close();
    } catch {
      /* déjà fermé */
    }
  }

  sendJson(msg: ClientMsg) {
    if (this.open) this.post({ t: 'msg', cid: 'local', data: JSON.stringify(msg) });
  }
  sendBinary(buf: ArrayBuffer) {
    if (this.open) this.post({ t: 'msg', cid: 'local', data: buf }, [buf]);
  }
  close() {
    this.open = false;
    this.signal?.close();
    for (const cid of [...this.guests.keys()]) this.drop(cid);
    this.worker.terminate();
  }
}

type SignalMsg2 = Parameters<Signal['onMessage']>[1];

// =============================================================================
//  Invité
// =============================================================================
export class P2PGuestTransport extends BaseTransport {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private signal: Signal | null = null;

  private constructor(public code: string) {
    super();
  }

  static async connect(code: string, profile: Profile, timeoutMs = 20000): Promise<P2PGuestTransport> {
    const t = new P2PGuestTransport(code);
    try {
      await t.link(timeoutMs);
      await t.handshake(profile);
      return t;
    } catch (e) {
      t.close();
      throw e;
    }
  }

  private async link(timeoutMs: number) {
    const signal = await openSignal(this.code);
    this.signal = signal;
    await new Promise<void>((resolve, reject) => {
      let host: string | null = null;
      let settled = false;
      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(retry);
        if (err) reject(err);
        else resolve();
      };
      const timer = setTimeout(() => finish(new P2PError(host ? 'webrtc' : 'nohost')), timeoutMs);
      // la demande est répétée tant qu'aucun hôte n'a répondu (l'hôte peut rater un message)
      const ask = () => signal.send({ k: 'join' }).catch((e) => e instanceof SignalError && e.kind === 'missing' && finish(e));
      const retry = setInterval(() => !host && ask(), 4000);
      ask();
      signal.onMessage = async (from, msg) => {
        if (msg.k !== 'offer' || !msg.sdp || host) return;
        host = from;
        const pc = new RTCPeerConnection(ICE);
        this.pc = pc;
        pc.ondatachannel = (ev) => {
          const dc = ev.channel;
          dc.binaryType = 'arraybuffer';
          this.dc = dc;
          dc.onopen = () => finish();
          dc.onmessage = (e) => this.receive(e.data);
          dc.onclose = () => this.closed();
        };
        let lost: ReturnType<typeof setTimeout> | null = null;
        pc.onconnectionstatechange = () => {
          const st = pc.connectionState;
          if (st === 'failed' || st === 'closed') {
            finish(new P2PError('webrtc'));
            this.closed();
          } else if (st === 'disconnected' && !lost) {
            // l'hôte a fermé son onglet ou perdu le réseau : on attend un peu une reprise
            lost = setTimeout(() => pc.connectionState !== 'connected' && this.closed(), 6000);
          } else if (st === 'connected' && lost) {
            clearTimeout(lost);
            lost = null;
          }
        };
        try {
          await pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
          await pc.setLocalDescription(await pc.createAnswer());
          await gathered(pc);
          await signal.send({ k: 'answer', to: from, sdp: pc.localDescription!.sdp });
        } catch {
          finish(new P2PError('webrtc'));
        }
      };
    });
    // connecté : plus besoin de la table de messages
    signal.close();
  }

  sendJson(msg: ClientMsg) {
    if (this.dc?.readyState === 'open') this.dc.send(JSON.stringify(msg));
  }
  sendBinary(buf: ArrayBuffer) {
    if (this.dc?.readyState === 'open') this.dc.send(buf);
  }
  close() {
    this.open = false;
    this.signal?.close();
    try {
      this.dc?.close();
      this.pc?.close();
    } catch {
      /* déjà fermé */
    }
  }
}

export class P2PError extends Error {
  constructor(public kind: 'nohost' | 'webrtc') {
    super(kind);
  }
}
