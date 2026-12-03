// Progression du compte : expérience, niveaux, statistiques et récompenses (cosmétiques et skins d'armes).
// Sauvegardée dans le navigateur (localStorage, protégé par try/catch) ; exportable en « code de sauvegarde ».
import { I } from '@shared/items';
import type { Appearance } from '@shared/sim/types';
import type { Difficulty } from '@shared/config';

const KEY = 'survival-games.progress.v1';

export interface Progress {
  xp: number;
  matches: number;
  wins: number;
  kills: number;
  best: number; // meilleure place (99 = aucune)
  /** skin choisi pour chaque arme (id d'objet → index dans SKINS) */
  skins: Record<number, number>;
  /** récompenses déjà annoncées (pour n'afficher « Nouveau ! » qu'une fois) */
  seen: string[];
}

// =============================================================================
//  Skins d'armes
// =============================================================================
export interface WeaponSkin {
  key: string;
  name: string;
  /** dégradé appliqué aux parties métalliques (sombre → clair) ; vide = couleurs d'origine */
  main: number[];
  /** dégradé appliqué au bois, au cuir et aux ornements */
  alt: number[];
}

export const SKINS: WeaponSkin[] = [
  { key: 'std', name: 'Standard', main: [], alt: [] },
  { key: 'bronze', name: 'Bronze', main: [0x4a2a12, 0x8a5a2a, 0xc88a4a, 0xf0c08a], alt: [0x3a2214, 0x5e3a1e, 0x8a5a32] },
  { key: 'frost', name: 'Givre', main: [0x2a5a8a, 0x5aa0d8, 0xa8e0ff, 0xffffff], alt: [0x1e3a66, 0x3a6aa0, 0x6aa8d8] },
  { key: 'obsidian', name: 'Obsidienne', main: [0x1e1030, 0x3a2260, 0x6a4aa8, 0xc8a8ff], alt: [0x2a0e1e, 0x4a1a34, 0x7a2a50] },
  { key: 'ember', name: 'Braise', main: [0x5a1a0a, 0xc8401a, 0xff8a2a, 0xffe08a], alt: [0x2a1a1a, 0x4a2a24, 0x7a3a2a] },
  { key: 'gold', name: 'Doré', main: [0x8a5a12, 0xc8922e, 0xf2c14e, 0xfff4c0], alt: [0x6a3e0a, 0xa8741c, 0xd8a83a] },
];

/** Armes qui peuvent porter un skin. */
export const SKINNABLE = [I.DAGGER, I.MACHETE, I.SPEAR, I.AXE, I.TRIDENT, I.BOW, I.SLING];

// =============================================================================
//  Récompenses
// =============================================================================
export type RewardKind = 'hair' | 'hairColor' | 'outfit' | 'accessory' | 'skin';
export interface Reward {
  id: string;
  kind: RewardKind;
  value: number;
  /** condition : niveau, victoires ou éliminations cumulées */
  level?: number;
  wins?: number;
  kills?: number;
  matches?: number;
}

/** Disponibles dès le départ : 4 coiffures, 4 couleurs de cheveux, toutes les carnations et couleurs d'yeux,
 *  2 tenues, 2 accessoires et le skin Standard. */
const FREE: Record<Exclude<RewardKind, 'skin'>, number[]> = {
  hair: [0, 1, 2, 3],
  hairColor: [0, 1, 2, 3],
  outfit: [0, 1],
  accessory: [0, 1],
};

export const REWARDS: Reward[] = [
  { id: 'hair4', kind: 'hair', value: 4, level: 2 },
  { id: 'hc4', kind: 'hairColor', value: 4, level: 2 },
  { id: 'skin-bronze', kind: 'skin', value: 1, level: 3 },
  { id: 'out3', kind: 'outfit', value: 3, level: 3 },
  { id: 'acc2', kind: 'accessory', value: 2, level: 4 },
  { id: 'hair5', kind: 'hair', value: 5, level: 4 },
  { id: 'hc5', kind: 'hairColor', value: 5, level: 5 },
  { id: 'out2', kind: 'outfit', value: 2, level: 5 },
  { id: 'acc3', kind: 'accessory', value: 3, level: 6 },
  { id: 'hc6', kind: 'hairColor', value: 6, level: 7 },
  { id: 'acc5', kind: 'accessory', value: 5, level: 7 },
  { id: 'skin-frost', kind: 'skin', value: 2, level: 8 },
  { id: 'hair7', kind: 'hair', value: 7, level: 9 },
  { id: 'out4', kind: 'outfit', value: 4, level: 10 },
  { id: 'acc6', kind: 'accessory', value: 6, level: 11 },
  { id: 'hc7', kind: 'hairColor', value: 7, level: 12 },
  { id: 'acc4', kind: 'accessory', value: 4, level: 13 },
  { id: 'skin-obsidian', kind: 'skin', value: 3, level: 15 },
  { id: 'hair6', kind: 'hair', value: 6, wins: 1 },
  { id: 'skin-gold', kind: 'skin', value: 5, wins: 3 },
  { id: 'acc7', kind: 'accessory', value: 7, wins: 5 },
  { id: 'out5', kind: 'outfit', value: 5, wins: 10 },
  { id: 'skin-ember', kind: 'skin', value: 4, kills: 50 },
];

// =============================================================================
//  Niveaux
// =============================================================================
/** XP totale nécessaire pour atteindre le niveau `lvl` (niveau 1 = 0 XP ; +100 XP de plus à chaque niveau). */
export function xpForLevel(lvl: number): number {
  return (100 * (lvl - 1) * lvl) / 2;
}
export function levelOf(xp: number): number {
  let l = 1;
  while (xpForLevel(l + 1) <= xp) l++;
  return l;
}

// =============================================================================
//  Sauvegarde
// =============================================================================
function fresh(): Progress {
  return { xp: 0, matches: 0, wins: 0, kills: 0, best: 99, skins: {}, seen: [] };
}

function sanitize(p: any): Progress {
  const d = fresh();
  const n = (v: any, max = 1e9) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
  const skins: Record<number, number> = {};
  if (p && typeof p.skins === 'object')
    for (const [k, v] of Object.entries(p.skins)) if (SKINNABLE.includes(Number(k))) skins[Number(k)] = n(v, SKINS.length - 1);
  return {
    xp: n(p?.xp),
    matches: n(p?.matches),
    wins: n(p?.wins),
    kills: n(p?.kills),
    best: Math.max(1, Math.min(99, n(p?.best) || d.best)),
    skins,
    seen: Array.isArray(p?.seen) ? p.seen.filter((s: any) => typeof s === 'string').slice(0, 200) : [],
  };
}

function load(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return sanitize(JSON.parse(raw));
  } catch {
    /* stockage indisponible ou illisible */
  }
  return fresh();
}

export const progress: Progress = load();

export function saveProgress() {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    /* stockage plein ou interdit : la progression reste en mémoire pour cette visite */
  }
}

export function level(): number {
  return levelOf(progress.xp);
}

export function unlocked(r: Reward, p: Progress = progress): boolean {
  return (
    (r.level === undefined || levelOf(p.xp) >= r.level) &&
    (r.wins === undefined || p.wins >= r.wins) &&
    (r.kills === undefined || p.kills >= r.kills) &&
    (r.matches === undefined || p.matches >= r.matches)
  );
}

/** Option cosmétique disponible ? */
export function isUnlocked(kind: RewardKind, value: number): boolean {
  if (kind === 'skin') return value === 0 || REWARDS.some((r) => r.kind === 'skin' && r.value === value && unlocked(r));
  if (FREE[kind].includes(value)) return true;
  const r = REWARDS.find((x) => x.kind === kind && x.value === value);
  return !r || unlocked(r);
}

export function rewardFor(kind: RewardKind, value: number): Reward | undefined {
  return REWARDS.find((x) => x.kind === kind && x.value === value);
}

/** Texte de la condition d'une récompense. */
export function conditionText(r: Reward): string {
  if (r.level !== undefined) return `Niveau ${r.level}`;
  if (r.wins !== undefined) return r.wins === 1 ? '1 victoire' : `${r.wins} victoires`;
  if (r.kills !== undefined) return `${r.kills} éliminations`;
  return `${r.matches} parties`;
}

/** Apparence réellement portée : une option verrouillée est remplacée par une option libre. */
export function allowedAppearance(a: Appearance): Appearance {
  const fix = (kind: Exclude<RewardKind, 'skin'>, v: number) => (isUnlocked(kind, v) ? v : FREE[kind][v % FREE[kind].length]);
  return { ...a, hair: fix('hair', a.hair), hairColor: fix('hairColor', a.hairColor), outfit: fix('outfit', a.outfit), accessory: fix('accessory', a.accessory) };
}

/** Skin porté pour chaque arme (verrouillé → Standard), sous forme de tableau compact indexé par id d'objet. */
export function equippedSkins(): number[] {
  const out: number[] = [];
  for (const id of SKINNABLE) {
    const s = progress.skins[id] ?? 0;
    out[id] = isUnlocked('skin', s) ? s : 0;
  }
  for (let i = 0; i < out.length; i++) out[i] ??= 0;
  return out;
}

// =============================================================================
//  Fin de partie
// =============================================================================
const DIFF_XP: Record<string, number> = { beginner: 0.5, easy: 0.75, normal: 1, hard: 1.3 };

export interface MatchReward {
  xp: number;
  levelBefore: number;
  levelAfter: number;
  newRewards: Reward[];
  countedWin: boolean;
}

/**
 * Enregistre une partie terminée (ou quittée après élimination) et rend le détail des gains.
 * XP = 30 de participation + 15 par élimination + bonus de place et de victoire proportionnels au nombre
 * d'adversaires, × la difficulté des bots. Une victoire ne compte pour les récompenses qu'à 4 Tributs ou plus.
 */
export function recordMatch(r: { placement: number; kills: number; tributes: number; difficulty?: Difficulty }): MatchReward {
  const n = Math.max(2, r.tributes);
  const opp = n - 1;
  const before = REWARDS.filter((x) => unlocked(x));
  const levelBefore = level();
  const place = Math.max(1, Math.min(n, r.placement));
  let xp = 30 + 15 * r.kills + Math.round((5 * opp * (n - place)) / (n - 1));
  if (place === 1) xp += 10 * opp;
  xp = Math.round(xp * (DIFF_XP[r.difficulty ?? 'normal'] ?? 1));
  const countedWin = place === 1 && n >= 4;
  progress.xp += xp;
  progress.matches++;
  progress.kills += r.kills;
  if (countedWin) progress.wins++;
  progress.best = Math.min(progress.best, place);
  saveProgress();
  const newRewards = REWARDS.filter((x) => unlocked(x) && !before.includes(x));
  return { xp, levelBefore, levelAfter: level(), newRewards, countedWin };
}

// =============================================================================
//  Code de sauvegarde (copier/coller entre appareils)
// =============================================================================
function checksum(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

export function exportCode(): string {
  const json = JSON.stringify(progress);
  const b64 = btoa(unescape(encodeURIComponent(json)));
  return `SG1-${b64}-${checksum(b64)}`;
}

/** Importe un code de sauvegarde. Rend false si le code est invalide. */
export function importCode(code: string): boolean {
  const m = /^SG1-([A-Za-z0-9+/=]+)-([a-z0-9]+)$/.exec(code.trim().replace(/\s+/g, ''));
  if (!m || checksum(m[1]) !== m[2]) return false;
  try {
    const p = sanitize(JSON.parse(decodeURIComponent(escape(atob(m[1])))));
    Object.assign(progress, p);
    saveProgress();
    return true;
  } catch {
    return false;
  }
}

export const REWARD_KIND_NAMES: Record<RewardKind, string> = {
  hair: 'Coiffure',
  hairColor: 'Couleur de cheveux',
  outfit: 'Tenue',
  accessory: 'Accessoire',
  skin: 'Skin d’armes',
};
