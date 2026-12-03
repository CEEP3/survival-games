// Point d'entrée : écran d'accueil, menus, lancement des parties (Solo / Partie Rapide / Salon Privé).
import { pixelApp } from './app';
import { TitleScene } from './scenes/title';
import { installFrames, h, closeAllModals, toast } from './ui/dom';
import { buildMenu, openQuick, openPrivate, openSoloSetup } from './ui/menu';
import { openDressing } from './ui/dressing';
import { prefs, playerName } from './settings';
import { unlockAudio, music, sfx } from './audio/synth';
import { WsTransport, WorkerTransport, type Transport } from './net/transport';
import type { Profile, ServerMsg } from '@shared/protocol';
import { randomSeed } from '@shared/rng';
import type { Difficulty } from '@shared/config';
import { fr } from './i18n/fr';

const ui = document.getElementById('ui')!;
let menuEl: HTMLElement | null = null;
let title: TitleScene | null = null;
let ws: WsTransport | null = null;
let offline = false;
let inGame = false;
// paramètres d'URL lus une fois au chargement (l'URL est nettoyée ensuite)
const QUERY = new URLSearchParams(location.search);
if (QUERY.has('debug')) (window as any).__debug = true;

function profile(): Profile {
  return { name: playerName(), district: prefs.district, appearance: prefs.appearance };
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

function runSolo(difficulty: Difficulty) {
  const t = new WorkerTransport();
  t.onJson = (msg) => {
    if (msg.t === 'start') enterGame(t, msg, () => runSolo(difficulty));
  };
  t.start(profile(), randomSeed(), difficulty);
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
      leave: () => {
        if (!inGame) conn.sendJson({ t: 'leave' });
        if (history.replaceState) history.replaceState(null, '', location.pathname);
      },
    },
    code,
  );
  conn.onJson = (msg) => {
    if (msg.t === 'lobby') modal.lobby(msg);
    else if (msg.t === 'chat') modal.chat(msg.from, msg.text, msg.channel);
    else if (msg.t === 'error') modal.error(msg.msg);
    else if (msg.t === 'start') {
      const roomCode = modal.code() ?? undefined;
      enterGame(conn, msg, () => {
        // Rejouer : revenir dans le même salon
        showMenu();
        startPrivate(roomCode);
      });
    }
  };
  conn.onClose = () => modal.error(fr.errors.disconnected);
}

async function boot() {
  installFrames();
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
    const r = await fetch('/health', { cache: 'no-store', signal: AbortSignal.timeout?.(2500) });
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
  if (room && !offline) startPrivate(room.toUpperCase());
  void sfx;
}

boot();
