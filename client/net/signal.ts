// Mise en relation des navigateurs (signalisation WebRTC) à travers une table de messages Supabase, lue toutes les
// secondes par de simples requêtes web, comme Ricochet. Seuls quelques messages passent par là (demande d'entrée,
// offre et réponse WebRTC) : la partie elle-même circule ensuite directement entre navigateurs.
//
// La table est celle de Ricochet (`ricochet_messages`, codes de 4 caractères) : aucune installation de plus.
// Chaque message porte `app: 'sg'` pour ignorer ceux de Ricochet si un code venait à être partagé.

const SUPABASE_URL = 'https://dyrmbcckbwqzycmqgwuf.supabase.co';
const SUPABASE_KEY = 'sb_publishable_MocVokSgC4FXklYDqzKXWA_1RdV79XT'; // clé publique, faite pour être dans le site
const MSG_URL = SUPABASE_URL + '/rest/v1/ricochet_messages';
const APP = 'sg';
const POLL_MS = 1000;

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

async function sbFetch(query: string, opts: RequestInit = {}): Promise<any> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(MSG_URL + query, {
      ...opts,
      signal: ctl.signal,
      headers: {
        apikey: SUPABASE_KEY,
        'Content-Type': 'application/json',
        ...(opts.method === 'POST' ? { Prefer: 'return=minimal' } : {}),
      },
    });
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      throw new SignalError(`HTTP ${r.status}`, r.status === 404 || /ricochet_messages/.test(body) ? 'missing' : 'network');
    }
    return opts.method === 'POST' ? null : r.json();
  } catch (e) {
    if (e instanceof SignalError) throw e;
    throw new SignalError(String(e), 'network');
  } finally {
    clearTimeout(timer);
  }
}

class SupabaseSignal implements Signal {
  readonly me = newId();
  onMessage: (from: string, msg: SignalMsg) => void = () => {};
  private lastId = 0;
  private alive = true;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private fails = 0;

  constructor(private code: string) {}

  async open() {
    const last = await sbFetch(`?code=eq.${this.code}&select=id&order=id.desc&limit=1`);
    this.lastId = last[0]?.id ?? 0;
    this.poll();
  }

  private poll = async () => {
    if (!this.alive) return;
    try {
      const rows: { id: number; sender: string; payload: any }[] = await sbFetch(
        `?code=eq.${this.code}&id=gt.${this.lastId}&select=id,sender,payload&order=id.asc&limit=50`,
      );
      this.fails = 0;
      for (const r of rows) {
        this.lastId = Math.max(this.lastId, r.id);
        const p = r.payload;
        if (!this.alive || r.sender === this.me || !p || p.app !== APP) continue;
        if (p.to && p.to !== this.me) continue;
        this.onMessage(r.sender, { k: p.k, to: p.to, sdp: p.sdp });
      }
    } catch {
      this.fails++;
    }
    if (this.alive) this.timer = setTimeout(this.poll, POLL_MS * Math.min(4, 1 + this.fails));
  };

  async send(msg: SignalMsg) {
    await sbFetch('', {
      method: 'POST',
      body: JSON.stringify({ code: this.code, sender: this.me, payload: { app: APP, ...msg } }),
    });
  }

  async busy() {
    const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const rows = await sbFetch(`?code=eq.${this.code}&created_at=gt.${encodeURIComponent(since)}&select=id&limit=1`);
    return rows.length > 0;
  }

  close() {
    this.alive = false;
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
  const s = local ? new LocalSignal(code) : new SupabaseSignal(code);
  await s.open();
  return s;
}

export function randomP2PCode(): string {
  const a = new Uint8Array(P2P_CODE_LENGTH);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => P2P_CODE_LETTERS[b % P2P_CODE_LETTERS.length]).join('');
}
