// Classement de session : vos résultats dans cet onglet (tous modes) + classement du serveur (parties en ligne).
import { h, openModal } from './dom';
import { fr, fmtTime } from '../i18n/fr';
import { sessionGet, sessionSet } from '../settings';
import { DISTRICT_COLORS } from '@shared/config';
import type { StatLine } from '@shared/protocol';
import { css, shade } from '../gfx/pixel';

const KEY = 'survival-games.session-stats';

export interface LocalStats {
  matches: number;
  wins: number;
  kills: number;
  best: number;
  longest: number;
}

export function localStats(): LocalStats {
  try {
    const raw = sessionGet(KEY);
    if (raw) return { matches: 0, wins: 0, kills: 0, best: 99, longest: 0, ...JSON.parse(raw) };
  } catch {
    /* données illisibles : on repart de zéro */
  }
  return { matches: 0, wins: 0, kills: 0, best: 99, longest: 0 };
}

/** Enregistre le résultat du joueur local à la fin d'une partie. */
export function recordLocal(line: StatLine) {
  const s = localStats();
  s.matches++;
  s.kills += line.kills;
  if (line.placement === 1) s.wins++;
  s.best = Math.min(s.best, line.placement);
  s.longest = Math.max(s.longest, line.survived);
  sessionSet(KEY, JSON.stringify(s));
}

interface Entry {
  name: string;
  district: number;
  matches: number;
  wins: number;
  kills: number;
  best: number;
}

export function trophyIcon(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  c.className = 'pix';
  c.style.width = '32px';
  c.style.height = '32px';
  const ctx = c.getContext('2d')!;
  const px = (x: number, y: number, w: number, hh: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, w, hh);
  };
  px(3, 2, 10, 1, '#fff0b0');
  px(3, 3, 10, 5, '#f2c14e');
  px(4, 8, 8, 1, '#d8a83a');
  px(5, 9, 6, 1, '#b07d1f');
  px(1, 3, 2, 1, '#f2c14e');
  px(1, 3, 1, 3, '#f2c14e');
  px(2, 6, 1, 1, '#f2c14e');
  px(13, 3, 2, 1, '#f2c14e');
  px(14, 3, 1, 3, '#f2c14e');
  px(13, 6, 1, 1, '#f2c14e');
  px(7, 10, 2, 2, '#b07d1f');
  px(5, 12, 6, 2, '#a8743a');
  px(4, 14, 8, 1, '#6a4420');
  px(5, 4, 1, 3, '#fff0b0');
  return c;
}

export async function openLeaderboard(online: boolean) {
  const L = fr.board;
  const s = localStats();
  const mine = h(
    'div',
    { class: 'inset', style: 'padding:8px 12px;margin-bottom:12px' },
    s.matches
      ? h(
          'div',
          { class: 'stat-grid' },
          h('div', {}, L.matches, h('b', {}, String(s.matches))),
          h('div', {}, L.wins, h('b', {}, String(s.wins))),
          h('div', {}, L.kills, h('b', {}, String(s.kills))),
          h('div', {}, L.best, h('b', {}, s.best === 1 ? '1er' : `${s.best}e`)),
          h('div', {}, L.longest, h('b', {}, fmtTime(s.longest))),
        )
      : h('div', { class: 'muted' }, L.noneYet),
  );
  const serverBox = h('div', {}, online ? h('div', { class: 'muted' }, '…') : h('div', { class: 'muted' }, L.offline));
  const body = h('div', {}, h('h3', {}, L.yours), mine, h('h3', {}, L.server), serverBox);
  openModal(L.title, body, { wide: true });
  if (!online) return;
  try {
    const r = await fetch('/leaderboard', { cache: 'no-store' });
    const rows = (await r.json()) as Entry[];
    serverBox.innerHTML = '';
    if (!rows.length) {
      serverBox.append(h('div', { class: 'muted' }, L.empty));
      return;
    }
    serverBox.append(
      h(
        'table',
        { class: 'recap-table' },
        h('tr', {}, h('th', {}, '#'), h('th', {}, 'Tribut'), h('th', {}, L.wins), h('th', {}, L.kills), h('th', {}, L.best), h('th', {}, L.matches)),
        ...rows.map((e, i) =>
          h(
            'tr',
            { class: i === 0 ? 'win' : '' },
            h('td', {}, String(i + 1)),
            h('td', {}, h('span', { style: `color:${css(shade(DISTRICT_COLORS[e.district] ?? 0xffffff, 0.3))}` }, `D${e.district + 1} `), e.name),
            h('td', {}, String(e.wins)),
            h('td', {}, String(e.kills)),
            h('td', {}, e.best === 1 ? '1er' : `${e.best}e`),
            h('td', {}, String(e.matches)),
          ),
        ),
      ),
    );
  } catch {
    serverBox.innerHTML = '';
    serverBox.append(h('div', { class: 'muted' }, L.offline));
  }
}
