// Point d'entrée : écran d'accueil, menus, lancement des parties (Solo / Partie Rapide / Salon Privé).
// En premier : récupérer les données venues de l'ancienne adresse, avant que progress.ts et settings.ts les lisent.
import './demenagement';
import { pixelApp } from './app';
import { TitleScene } from './scenes/title';
import { installFrames, h, closeAllModals, toast } from './ui/dom';
import { buildMenu, openQuick, openPrivate, openSoloSetup, type SoloSetup } from './ui/menu';
import { openDressing } from './ui/dressing';
import { prefs, playerName, savePrefs } from './settings';
import { allowedAppearance, equippedSkins } from './progress';
import { unlockAudio, music, sfx } from './audio/synth';
import { WsTransport, WorkerTransport, type Transport } from './net/transport';
import { P2PError, P2PGuestTransport, P2PHostTransport } from './net/p2p';
import { P2P_CODE_LENGTH, SignalError } from './net/signal';
import type { Profile, ServerMsg } from '@shared/protocol';
import { randomSeed } from '@shared/rng';
import { fr } from './i18n/fr';

const ui = document.getElementById('ui')!;
let menuEl: HTMLElement | null = null;
let title: TitleScene | null = null;
let ws: WsTransport | null = null;
let p2p: P2PHostTransport | P2PGuestTransport | null = null;
// salons privés en pair à pair quand il n'y a pas de serveur de jeu (version web)
const p2pEnabled = !!import.meta.env.VITE_STATIC || new URLSearchParams(location.search).has('p2p');
let offline = false;
let inGame = false;
// paramètres d'URL lus une fois au chargement (l'URL est nettoyée ensuite)
const QUERY = new URLSearchParams(location.search);
if (QUERY.has('debug')) (window as any).__debug = true;
if (QUERY.get('signal') === 'local') (window as any).__localSignal = true;

function profile(): Profile {
  return { name: playerName(), district: prefs.district, appearance: allowedAppearance(prefs.appearance), skins: equippedSkins() };
}

async function ensureWs(): Promise<WsTransport> {
  if (ws && ws.open) {
    ws.sendJson({ t: 'profile', profile: profile() });
    return ws;
  }
  ws = new WsTransport();
  await ws.connect(profile());
  return ws;
}

function showMenu() {
  inGame = false;
  closeAllModals();
  ui.innerHTML = '';
  title = new TitleScene();
  pixelApp.setScene(title);
  menuEl = buildMenu(
    {
      solo: startSolo,
      quick: startQuick,
      privateRoom: () => startPrivate(),
      dressing: () =>
        openDressing(() => {
          (menuEl as any)?.refresh?.();
          title?.resize(pixelApp.w, pixelApp.h);
        }),
    },
    offline,
    p2pEnabled,
  );
  ui.append(menuEl, h('div', { class: 'version' }, 'v' + __APP_VERSION__));
  // réserver la place du menu dans le paysage
  requestAnimationFrame(() => {
    if (!menuEl || !title) return;
    const r = menuEl.getBoundingClientRect();
    title.menuSpace = Math.ceil((window.innerHeight - r.top) / pixelApp.scale) + 6;
    title.resize(pixelApp.w, pixelApp.h);
  });
  music.play('title');
  if (history.replaceState && location.search.includes('room=')) history.replaceState(null, '', location.pathname);
}

async function enterGame(t: Transport, start: Extract<ServerMsg, { t: 'start' }>, replay: () => void) {
  inGame = true;
  closeAllModals();
  ui.innerHTML = '';
  title = null;
  const { GameSession } = await import('./game/session');
  const session = new GameSession(t, start, {
    onExit: () => {
      t.close?.call(t);
      if (t === ws) ws = null;
      if (t === p2p) p2p = null;
      showMenu();
    },
    onReplay: replay,
  });
  pixelApp.setScene(session);
}

function startSolo() {
  unlockAudio();
  openSoloSetup(runSolo);
}

function runSolo(setup: SoloSetup) {
  const t = new WorkerTransport();
  t.onJson = (msg) => {
    if (msg.t === 'start') enterGame(t, msg, () => runSolo(setup));
  };
  t.start(profile(), randomSeed(), setup);
}

async function startQuick() {
  unlockAudio();
  let cancelled = false;
  const modal = openQuick(() => {
    cancelled = true;
    if (!inGame) ws?.sendJson({ t: 'leave' });
  });
  try {
    const conn = await ensureWs();
    if (cancelled) return;
    conn.onJson = (msg) => {
      if (msg.t === 'queue') modal.update(msg);
      else if (msg.t === 'start') enterGame(conn, msg, startQuick);
      else if (msg.t === 'error') modal.error(msg.msg);
    };
    conn.onClose = () => modal.error(fr.errors.disconnected);
    conn.sendJson({ t: 'quick' });
  } catch {
    modal.error(fr.errors.noServer);
  }
}

async function startPrivate(code?: string) {
  unlockAudio();
  if (offline) {
    if (p2pEnabled) startPrivateP2P(code);
    else toast(fr.errors.noServer);
    return;
  }
  let conn: WsTransport;
  try {
    conn = await ensureWs();
  } catch {
    toast(fr.errors.noServer);
    return;
  }
  const modal = openPrivate(
    {
      host: () => conn.sendJson({ t: 'host' }),
      join: (c) => conn.sendJson({ t: 'join', code: c }),
      settings: (s) => conn.sendJson({ t: 'settings', settings: s }),
      start: () => conn.sendJson({ t: 'start' }),
      chat: (text) => conn.sendJson({ t: 'chat', text }),
      profile: () => conn.sendJson({ t: 'profile', profile: profile() }),
      leave: () => {
        if (!inGame) conn.sendJson({ t: 'leave' });
        if (history.replaceState) history.replaceState(null, '', location.pathname);
      },
    },
    code,
  );
  wireLobby(conn, modal, () => startPrivate(modal.code() ?? undefined));
}

function wireLobby(conn: Transport, modal: ReturnType<typeof openPrivate>, replay: () => void) {
  conn.onJson = (msg) => {
    if (msg.t === 'lobby') modal.lobby(msg);
    else if (msg.t === 'chat') modal.chat(msg.from, msg.text, msg.channel);
    else if (msg.t === 'error') modal.error(msg.msg);
    else if (msg.t === 'start') {
      enterGame(conn, msg, () => {
        // Rejouer : revenir dans le même salon
        showMenu();
        replay();
      });
    }
  };
  conn.onClose = () => modal.error(conn.kind === 'p2p' ? fr.errors.hostLeft : fr.errors.disconnected);
}

/** Salon privé sans serveur de jeu : l'hôte héberge la partie dans son navigateur (voir net/p2p.ts). */
function startPrivateP2P(code?: string) {
  // salon déjà ouvert (retour de partie avec « Rejouer ») : on le rouvre tel quel
  const reuse = p2p && p2p.open ? p2p : null;
  let busy = false;
  const modal = openPrivate(
    {
      host: () => connect(() => P2PHostTransport.create(profile()), (t) => t.sendJson({ t: 'host' })),
      join: (c) => {
        const clean = c.toUpperCase().replace(/[^A-Z]/g, '');
        if (clean.length !== P2P_CODE_LENGTH) return modal.error(fr.lobby.badCode);
        connect(() => P2PGuestTransport.connect(clean, profile()), (t) => t.sendJson({ t: 'join', code: clean }));
      },
      settings: (s) => p2p?.sendJson({ t: 'settings', settings: s }),
      start: () => p2p?.sendJson({ t: 'start' }),
      chat: (text) => p2p?.sendJson({ t: 'chat', text }),
      profile: () => p2p?.sendJson({ t: 'profile', profile: profile() }),
      leave: () => {
        if (!inGame) {
          p2p?.close();
          p2p = null;
          busy = false;
        }
        if (history.replaceState) history.replaceState(null, '', location.pathname);
      },
    },
    reuse ? undefined : code,
  );
  const replay = () => startPrivateP2P();
  async function connect(open: () => Promise<P2PHostTransport | P2PGuestTransport>, then: (t: Transport) => void) {
    if (busy) return;
    busy = true;
    modal.status(fr.lobby.connecting);
    try {
      const t = await open();
      if (!modal.isOpen()) {
        t.close();
        return;
      }
      p2p = t;
      wireLobby(t, modal, replay);
      modal.status('');
      then(t);
    } catch (e) {
      busy = false;
      modal.status('');
      modal.error(
        e instanceof SignalError
          ? e.kind === 'missing' ? fr.errors.signalMissing : fr.errors.signalDown
          : e instanceof P2PError && e.kind === 'nohost' ? fr.errors.noHost : fr.errors.p2pFailed,
      );
    }
  }
  if (reuse) {
    busy = true;
    wireLobby(reuse, modal, replay);
    reuse.sendJson({ t: 'profile', profile: profile() });
  }
}

// fermeture de l'onglet : prévenir tout de suite les autres navigateurs du salon
window.addEventListener('pagehide', () => p2p?.close());

async function boot() {
  installFrames();
  // options cosmétiques pas encore débloquées (anciennes préférences) : remplacées par des options libres
  savePrefs({ appearance: allowedAppearance(prefs.appearance) });
  await pixelApp.init(document.getElementById('stage')!);
  if (location.search.includes('gallery')) {
    const { gallery } = await import('./scenes/gallery');
    await gallery();
    return;
  }
  // le serveur est-il joignable ? (sinon : mode hors ligne, Solo seulement)
  // version statique (GitHub Pages) : pas de serveur de jeu, Solo uniquement
  if (import.meta.env.VITE_STATIC) offline = true;
  else try {
    const r = await fetch('health', { cache: 'no-store', signal: AbortSignal.timeout?.(2500) });
    offline = !r.ok;
  } catch {
    offline = true;
  }
  showMenu();
  const unlock = () => {
    unlockAudio();
    music.play(inGame ? 'game' : 'title', true);
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  const room = QUERY.get('room');
  if (room && (!offline || p2pEnabled)) startPrivate(room.toUpperCase());
  void sfx;
}

boot();
