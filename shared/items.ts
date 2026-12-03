// Données des armes et objets.
import { TILE } from './config';

export const enum I {
  NONE = 0,
  FISTS,
  DAGGER,
  MACHETE,
  SPEAR,
  AXE,
  TRIDENT,
  BOW,
  SLING,
  SNARE,
  FOGHORN,
  MEDKIT,
  VEST,
  RATIONS,
  GOURD,
  BERRIES_RED,
  BERRIES_BLACK,
  BANDAGE,
  ARROWS,
  COUNT,
}

export type ItemKind = 'melee' | 'ranged' | 'trap' | 'consumable' | 'ammo';

export interface ItemDef {
  id: I;
  key: string;
  name: string;
  kind: ItemKind;
  desc: string;
  stack: number;
  // Mêlée
  damage?: number;
  cooldown?: number;
  range?: number; // px
  // Lancer
  throwDamage?: number;
  throwRange?: number;
  throwSpeed?: number;
  // Distance
  minDamage?: number;
  maxDamage?: number;
  minCharge?: number;
  maxCharge?: number;
  projSpeed?: number;
  // Consommable
  useTime?: number;
  heal?: number;
  armor?: number;
  energy?: number;
  hydration?: number;
  knockback?: number;
  bleeds?: boolean;
  special?: string;
  rarity: number; // 0 = commun … 3 = légendaire
  cadence?: string;
}

const T = TILE;

export const ITEMS: Record<number, ItemDef> = {
  [I.FISTS]: {
    id: I.FISTS, key: 'fists', name: 'Poings', kind: 'melee', stack: 1, damage: 6, cooldown: 0.35, range: 1 * T,
    desc: 'Toujours disponibles.', rarity: 0, cadence: 'rapide',
  },
  [I.DAGGER]: {
    id: I.DAGGER, key: 'dagger', name: 'Dague de Chasse', kind: 'melee', stack: 3, damage: 14, cooldown: 0.36,
    range: 1 * T, throwDamage: 22, throwRange: 8 * T, throwSpeed: 300, bleeds: true,
    desc: "Empilable par 3. Clic droit ou R pour la lancer, puis la ramasser.", rarity: 1, cadence: 'rapide',
  },
  [I.MACHETE]: {
    id: I.MACHETE, key: 'machete', name: 'Machette', kind: 'melee', stack: 1, damage: 22, cooldown: 0.55, range: 1.3 * T,
    desc: 'Coupe les buissons et les roseaux.', rarity: 1, cadence: 'moyenne',
  },
  [I.SPEAR]: {
    id: I.SPEAR, key: 'spear', name: 'Lance', kind: 'melee', stack: 1, damage: 26, cooldown: 0.85, range: 2 * T,
    throwDamage: 38, throwRange: 10 * T, throwSpeed: 320,
    desc: 'Grande allonge. Peut être lancée.', rarity: 2, cadence: 'lente',
  },
  [I.AXE]: {
    id: I.AXE, key: 'axe', name: 'Hache de Bûcheron', kind: 'melee', stack: 1, damage: 34, cooldown: 0.95, range: 1.3 * T,
    knockback: 260, desc: 'Abat les petits arbres. Repousse la cible.', rarity: 2, cadence: 'lente',
  },
  [I.TRIDENT]: {
    id: I.TRIDENT, key: 'trident', name: 'Trident Doré', kind: 'melee', stack: 1, damage: 30, cooldown: 0.7,
    range: 1.8 * T, throwDamage: 45, throwRange: 10 * T, throwSpeed: 340,
    desc: "Rare : uniquement dans la Corne ou un colis de sponsor.", rarity: 3, cadence: 'moyenne',
  },
  [I.BOW]: {
    id: I.BOW, key: 'bow', name: 'Arc Long', kind: 'ranged', stack: 1, minDamage: 20, maxDamage: 40, minCharge: 0.3,
    maxCharge: 1, range: 18 * T, projSpeed: 470, cooldown: 0.25,
    desc: 'Maintenir le clic pour charger (0,3 à 1 s). Utilise le carquois ; flèches récupérables.', rarity: 2,
    cadence: 'charge 0,3–1 s',
  },
  [I.SLING]: {
    id: I.SLING, key: 'sling', name: 'Fronde', kind: 'ranged', stack: 1, damage: 10, cooldown: 0.6, range: 10 * T,
    projSpeed: 300, desc: 'Munitions infinies, mais faible.', rarity: 0, cadence: 'moyenne',
  },
  [I.SNARE]: {
    id: I.SNARE, key: 'snare', name: 'Piège à collet', kind: 'trap', stack: 2, damage: 15,
    desc: 'Posé au sol. 15 dégâts et immobilise 2 s. Visible à 2 tuiles seulement.', rarity: 1,
  },
  [I.FOGHORN]: {
    id: I.FOGHORN, key: 'foghorn', name: 'Corne de Brume', kind: 'consumable', stack: 1, useTime: 0,
    desc: 'Nappe de fumée de 4 tuiles pendant 8 s qui bloque la vision.', rarity: 1,
  },
  [I.MEDKIT]: {
    id: I.MEDKIT, key: 'medkit', name: 'Trousse de Soin', kind: 'consumable', stack: 1, useTime: 1.5, heal: 45,
    desc: '+45 PV en 1,5 s (interrompue si touché).', rarity: 2,
  },
  [I.VEST]: {
    id: I.VEST, key: 'vest', name: 'Gilet Pare-Coups', kind: 'consumable', stack: 1, useTime: 0.5, armor: 45,
    desc: "+45 points d'Armure (absorbe les dégâts avant les PV).", rarity: 2,
  },
  [I.RATIONS]: {
    id: I.RATIONS, key: 'rations', name: 'Rations', kind: 'consumable', stack: 2, useTime: 1, energy: 30,
    desc: '+30 Énergie.', rarity: 0,
  },
  [I.GOURD]: {
    id: I.GOURD, key: 'gourd', name: 'Gourde', kind: 'consumable', stack: 1, useTime: 0.8, hydration: 40,
    desc: "+40 Hydratation. Se remplit à l'eau douce (E près d'un lac ou d'une oasis).", rarity: 0,
  },
  [I.BERRIES_RED]: {
    id: I.BERRIES_RED, key: 'berries_red', name: 'Baies rouges', kind: 'consumable', stack: 3, useTime: 0.4, energy: 15,
    desc: '+15 Énergie.', rarity: 0,
  },
  [I.BERRIES_BLACK]: {
    id: I.BERRIES_BLACK, key: 'berries_black', name: 'Baies noires', kind: 'consumable', stack: 3, useTime: 0.4,
    desc: 'Poison ! −4 PV/s pendant 6 s.', rarity: 0,
  },
  [I.BANDAGE]: {
    id: I.BANDAGE, key: 'bandage', name: 'Bandage', kind: 'consumable', stack: 2, useTime: 1, heal: 15,
    desc: '+15 PV et stoppe le saignement.', rarity: 0,
  },
  [I.ARROWS]: {
    id: I.ARROWS, key: 'arrows', name: 'Flèches', kind: 'ammo', stack: 10,
    desc: 'Rangées dans le carquois (10 max). Ramassées automatiquement si vous avez un arc.', rarity: 1,
  },
};

export const QUIVER_MAX = 10;
export const INVENTORY_SLOTS = 4;

export function isThrowable(id: I): boolean {
  const d = ITEMS[id];
  return !!d && d.throwDamage !== undefined;
}

/** Tables de butin par palier (0 = loin de la Corne, 3 = Corne). */
export const LOOT_TABLES: Record<number, [I, number][]> = {
  0: [
    [I.SLING, 6], [I.DAGGER, 4], [I.BANDAGE, 8], [I.RATIONS, 8], [I.GOURD, 6], [I.BERRIES_RED, 6],
    [I.BERRIES_BLACK, 4], [I.SNARE, 4], [I.FOGHORN, 3], [I.MACHETE, 3], [I.ARROWS, 3], [I.BOW, 1], [I.MEDKIT, 1],
  ],
  1: [
    [I.DAGGER, 6], [I.MACHETE, 5], [I.SLING, 3], [I.BANDAGE, 6], [I.RATIONS, 5], [I.GOURD, 5], [I.SNARE, 4],
    [I.FOGHORN, 4], [I.ARROWS, 5], [I.BOW, 2], [I.MEDKIT, 3], [I.SPEAR, 2], [I.AXE, 2], [I.VEST, 2],
    [I.BERRIES_RED, 3], [I.BERRIES_BLACK, 2],
  ],
  2: [
    [I.SPEAR, 5], [I.AXE, 5], [I.BOW, 4], [I.ARROWS, 6], [I.MEDKIT, 5], [I.VEST, 5], [I.DAGGER, 4],
    [I.MACHETE, 3], [I.FOGHORN, 3], [I.BANDAGE, 3], [I.RATIONS, 3], [I.GOURD, 3], [I.SNARE, 2],
  ],
  3: [
    [I.BOW, 6], [I.SPEAR, 6], [I.AXE, 5], [I.MEDKIT, 6], [I.VEST, 6], [I.ARROWS, 6], [I.DAGGER, 4],
    [I.TRIDENT, 1], [I.FOGHORN, 2],
  ],
};

/** Butin posé dans la Corne au début de la partie. */
export const HORN_LOOT: I[] = [
  I.TRIDENT, I.BOW, I.BOW, I.ARROWS, I.ARROWS, I.SPEAR, I.SPEAR, I.AXE, I.AXE, I.MACHETE, I.MACHETE,
  I.DAGGER, I.DAGGER, I.MEDKIT, I.MEDKIT, I.VEST, I.VEST, I.RATIONS, I.GOURD, I.FOGHORN, I.SNARE,
];

export function defaultCount(id: I): number {
  if (id === I.ARROWS) return 5;
  if (id === I.DAGGER) return 1;
  if (id === I.BERRIES_RED || id === I.BERRIES_BLACK) return 2;
  return 1;
}

/** Valeur indicative pour l'IA (plus haut = mieux). */
export function weaponScore(id: I): number {
  switch (id) {
    case I.TRIDENT: return 9;
    case I.BOW: return 8;
    case I.SPEAR: return 7;
    case I.AXE: return 6.5;
    case I.MACHETE: return 5;
    case I.DAGGER: return 4;
    case I.SLING: return 3;
    default: return 0;
  }
}
