// Mise en relation des navigateurs (signalisation WebRTC) à travers la collection `survival_salons` de PocketBase,
// sur le serveur de la maison. Seuls quelques messages passent par là (demande d'entrée, offre et réponse WebRTC) :
// la partie elle-même circule ensuite directement entre navigateurs.
//
// Les messages arrivent en direct (temps réel de PocketBase) ; une vérification toutes les secondes reste en
// secours si le direct est coupé. On ne lit que les messages de son salon (`?code=XXXX`).
// PocketBase est servi à la racine du serveur (`/pb/api/`), pour le jeu comme pour ses préversions.

const PB_URL = '/pb/api';
const COLLECTION = 'survival_salons';
const MSG_URL = PB_URL + '/collections/' + COLLECTION + '/records';
const POLL_MS = 1000;
const POLL_LIVE_MS = 5000; // quand le direct marche, simple filet de sécurité

export const P2P_CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const P2P_CODE_LENGTH = 4;

export interface SignalMsg {
  k: 'join' | 'offer' | 'answer' | 'bye';
  to?: string;
  sdp?: string;
}

export interface Signal {
  readonly me: string;
  /** Messages des autres navigateurs du même code (jamais les siens). */
  onMessage: (from: string, msg: SignalMsg) => void;
  send(msg: SignalMsg): Promise<void>;
  /** Le code est-il déjà utilisé récemment par quelqu'un ? */
  busy(): Promise<boolean>;
  close(): void;
}

export class SignalError extends Error {
  constructor(
    msg: string,
    public kind: 'network' | 'missing',
  ) {
    super(msg);
  }
}

function newId(): string {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 14);
}

async function pbFetch(url: string, opts: RequestInit = {}): Promise<any> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal, headers: { 'Content-Type': 'application/json' } });
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      throw new SignalError(`HTTP ${r.status}`, r.status === 404 && /collection/i.test(body) ? 'missing' : 'network');
    }
    return r.status === 204 ? null : r.json();
  } catch (e) {
    if (e instanceof SignalError) throw e;
    throw new SignalError(String(e), 'network');
  } finally {
    clearTimeout(timer);
  }
}

/** Date au format de PocketBase (« 2026-12-08 19:23:44.722Z »). */
const pbDate = (ms: number) => new Date(ms).toISOString().replace('T', ' ');

interface Row {
  id: string;
  sender: string;
  payload: any;
  created: string;
}

class ServerSignal implements Signal {
  readonly me = newId();
  onMessage: (from: string, msg: SignalMsg) => void = () => {};
  private since = '';
  private seen = new Set<string>();
  private alive = true;
  private live = false;
  private es: EventSource | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private fails = 0;

  constructor(private code: string) {}

  private list(filter: string, sort: string, perPage: number): Promise<{ items: Row[] }> {
    const q = new URLSearchParams({ code: this.code, sort, perPage: String(perPage), skipTotal: '1' });
    if (filter) q.set('filter', filter);
    return pbFetch(MSG_URL + '?' + q);
  }

  async open() {
    // Les messages déjà présents ne sont pas pour nous : on part du plus récent.
    const last = await this.list('', '-created', 1);
    this.since = last.items[0]?.created ?? '';
    if (this.since) for (const r of (await this.list(`created>='${this.since}'`, 'created', 50)).items) this.seen.add(r.id);
    this.connectLive();
    this.poll();
  }

  private handle(r: Row) {
    if (this.seen.has(r.id)) return;
    this.seen.add(r.id);
    if (r.created > this.since) this.since = r.created;
    const p = r.payload;
    if (!this.alive || r.sender === this.me || !p) return;
    if (p.to && p.to !== this.me) return;
    this.onMessage(r.sender, { k: p.k, to: p.to, sdp: p.sdp });
  }

  /** Temps réel : flux d'événements de PocketBase, abonné aux seuls messages du salon. */
  private connectLive() {
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource(PB_URL + '/realtime');
    this.es = es;
    // PocketBase nomme les événements d'après l'abonnement complet (options comprises)
    const topic = COLLECTION + '?options=' + encodeURIComponent(JSON.stringify({ query: { code: this.code } }));
    es.addEventListener('PB_CONNECT', (ev) => {
      const clientId = JSON.parse((ev as MessageEvent).data).clientId;
      pbFetch(PB_URL + '/realtime', { method: 'POST', body: JSON.stringify({ clientId, subscriptions: [topic] }) })
        .then(() => {
          this.live = true;
          void this.catchUp(); // rien ne se perd pendant le branchement du direct
        })
        .catch(() => {
          this.live = false;
        });
    });
    es.addEventListener(topic, (ev) => {
      const d = JSON.parse((ev as MessageEvent).data);
      if (d.action === 'create' && d.record) this.handle(d.record);
    });
    es.onerror = () => {
      this.live = false; // EventSource se reconnecte tout seul ; la vérification par seconde prend le relais
    };
  }

  private async catchUp() {
    try {
      for (const r of (await this.list(this.since ? `created>='${this.since}'` : '', 'created', 50)).items) this.handle(r);
    } catch {
      /* la vérification régulière rattrapera */
    }
  }

  private poll = async () => {
    if (!this.alive) return;
    try {
      const filter = this.since ? `created>='${this.since}'` : '';
      for (const r of (await this.list(filter, 'created', 50)).items) this.handle(r);
      this.fails = 0;
    } catch {
      this.fails++;
    }
    if (this.alive) this.timer = setTimeout(this.poll, this.live ? POLL_LIVE_MS : POLL_MS * Math.min(4, 1 + this.fails));
  };

  async send(msg: SignalMsg) {
    await pbFetch(MSG_URL, {
      method: 'POST',
      body: JSON.stringify({ code: this.code, sender: this.me, payload: { ...msg } }),
    });
  }

  async busy() {
    const rows = await this.list(`created>='${pbDate(Date.now() - 30 * 60 * 1000)}'`, '-created', 1);
    return rows.items.length > 0;
  }

  close() {
    this.alive = false;
    this.es?.close();
    if (this.timer) clearTimeout(this.timer);
  }
}

/** Variante locale (`?signal=local`) : BroadcastChannel entre onglets du même navigateur, pour les tests. */
class LocalSignal implements Signal {
  readonly me = newId();
  onMessage: (from: string, msg: SignalMsg) => void = () => {};
  private bc: BroadcastChannel;
  constructor(private code: string) {
    this.bc = new BroadcastChannel('sg-signal');
    this.bc.onmessage = (ev) => {
      const d = ev.data;
      if (!d || d.code !== this.code || d.sender === this.me) return;
      if (d.payload.to && d.payload.to !== this.me) return;
      this.onMessage(d.sender, d.payload);
    };
  }
  async open() {}
  async send(msg: SignalMsg) {
    this.bc.postMessage({ code: this.code, sender: this.me, payload: msg });
  }
  async busy() {
    return false;
  }
  close() {
    this.bc.close();
  }
}

export async function openSignal(code: string): Promise<Signal> {
  const local = new URLSearchParams(location.search).get('signal') === 'local' || (window as any).__localSignal;
  const s = local ? new LocalSignal(code) : new ServerSignal(code);
  await s.open();
  return s;
}

export function randomP2PCode(): string {
  const a = new Uint8Array(P2P_CODE_LENGTH);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => P2P_CODE_LETTERS[b % P2P_CODE_LETTERS.length]).join('');
}
