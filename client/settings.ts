// Préférences locales (localStorage, lectures et écritures protégées par try/catch).
import type { Appearance } from '@shared/sim/types';
import { I } from '@shared/items';
import { ARENA_SIZES, DIFFICULTIES, type ArenaSize, type Difficulty } from '@shared/config';

export interface Prefs {
  name: string;
  district: number;
  appearance: Appearance;
  showcase: number; // arme en vitrine (dernière choisie dans l'Arsenal)
  master: number;
  music: number;
  sfx: number;
  shake: boolean;
  particles: 0 | 1 | 2;
  layout: 'azerty' | 'qwerty';
  damageNumbers: boolean;
  soloDifficulty: Difficulty;
  soloBots: number;
  soloArena: ArenaSize | 'auto';
}

const KEY = 'survival-games.prefs.v1';

function defaults(): Prefs {
  let layout: Prefs['layout'] = 'qwerty';
  try {
    if ((navigator.language || '').toLowerCase().startsWith('fr')) layout = 'azerty';
  } catch {
    /* ignoré */
  }
  return {
    name: '',
    district: Math.floor(Math.random() * 12),
    appearance: {
      hair: Math.floor(Math.random() * 8), hairColor: Math.floor(Math.random() * 8), skin: Math.floor(Math.random() * 6),
      eyes: Math.floor(Math.random() * 5), outfit: Math.floor(Math.random() * 6), accessory: 0,
    },
    showcase: I.BOW,
    master: 0.8,
    music: 0.5,
    sfx: 0.8,
    shake: true,
    particles: 2,
    layout,
    damageNumbers: true,
    soloDifficulty: 'easy',
    soloBots: 11,
    soloArena: 'auto',
  };
}

function load(): Prefs {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const p = JSON.parse(raw);
    if (!DIFFICULTIES.includes(p.soloDifficulty)) delete p.soloDifficulty;
    if (!(Number(p.soloBots) >= 1 && Number(p.soloBots) <= 11)) delete p.soloBots;
    if (p.soloArena !== 'auto' && !ARENA_SIZES.includes(p.soloArena)) delete p.soloArena;
    return { ...d, ...p, appearance: { ...d.appearance, ...(p.appearance ?? {}) } };
  } catch {
    return d;
  }
}

export const prefs: Prefs = load();

type Listener = (p: Prefs) => void;
const listeners: Listener[] = [];

export function savePrefs(patch: Partial<Prefs> = {}) {
  Object.assign(prefs, patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* stockage indisponible (navigation privée…) */
  }
  for (const l of listeners) l(prefs);
}

export function onPrefs(l: Listener) {
  listeners.push(l);
}

export function sessionGet(k: string): string | null {
  try {
    return sessionStorage.getItem(k);
  } catch {
    return null;
  }
}
export function sessionSet(k: string, v: string | null) {
  try {
    if (v === null) sessionStorage.removeItem(k);
    else sessionStorage.setItem(k, v);
  } catch {
    /* ignoré */
  }
}

const NAMES = ['Ardent', 'Brume', 'Cendre', 'Daim', 'Écho', 'Faucon', 'Givre', 'Héron', 'Lynx', 'Orage', 'Roseau', 'Silex'];
export function playerName(): string {
  if (!prefs.name) savePrefs({ name: NAMES[Math.floor(Math.random() * NAMES.length)] + Math.floor(Math.random() * 90 + 10) });
  return prefs.name;
}
