// Types de la simulation partagée.
import type { I } from '../items';
import type { ArenaSize, Difficulty } from '../config';

export const B_ATTACK = 1; // maintenu
export const B_ALT = 2; // clic droit maintenu
export const B_SPRINT = 4;
export const B_DODGE = 8; // front montant
export const B_INTERACT = 16; // front
export const B_DROP = 32; // front
export const B_THROW = 64; // front (touche R)
export const B_ATTACK_EDGE = 128;
export const B_ALT_EDGE = 256;

export interface Input {
  seq: number;
  mx: number; // -1, 0, 1
  my: number;
  aim: number; // radians
  buttons: number;
  slot: number;
}

export const emptyInput = (): Input => ({ seq: 0, mx: 0, my: 0, aim: 0, buttons: 0, slot: 0 });

export interface Appearance {
  hair: number; // 0..7
  hairColor: number; // index palette
  skin: number;
  eyes: number;
  outfit: number; // 0..5
  accessory: number; // 0..7 (0 = aucun)
}

export interface Slot {
  id: I;
  n: number;
}

export type BotProfile = 'rusher' | 'flanker' | 'scavenger';

export interface MoveState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kbx: number;
  kby: number;
  stamina: number;
  staminaDelay: number;
  dodgeT: number;
  dodgeCd: number;
  dodgeDx: number;
  dodgeDy: number;
}

export type ActionKind = 'use' | 'chest';

export interface Action {
  kind: ActionKind;
  t: number;
  total: number;
  target: number; // index d'inventaire ou id de coffre
}

export interface Tribute extends MoveState {
  id: number;
  name: string;
  district: number; // 0..11
  appearance: Appearance;
  isBot: boolean;
  skins?: number[];
  profile: BotProfile;
  aim: number;
  alive: boolean;
  hp: number;
  armor: number;
  energy: number;
  hydration: number;
  inv: Slot[];
  slot: number;
  arrows: number;
  atkCd: number;
  chargeT: number; // -1 = pas de charge
  action: Action | null;
  bleedT: number;
  poisonT: number;
  stunT: number;
  flashT: number;
  lastAttackT: number;
  starveAcc: number;
  cactusCd: number;
  drinkCd: number;
  hidden: boolean;
  swimming: boolean;
  animKind: number; // 0 aucun, 1 frappe, 2 tir, 3 lancer
  animT: number;
  prevButtons: number;
  lastInput: number; // seq
  kills: number;
  damageDealt: number;
  itemsFound: number;
  deathTime: number;
  placement: number;
  killerId: number;
  lastHitBy: number;
  lastHitTime: number;
  connected: boolean;
  disconnectT: number;
}

export interface Projectile {
  id: number;
  item: I;
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: number;
  dmg: number;
  dist: number;
  bleed: boolean;
}

export interface GroundItem {
  id: number;
  item: I;
  n: number;
  x: number;
  y: number;
}

export interface Trap {
  id: number;
  x: number;
  y: number;
  owner: number;
}

export interface Smoke {
  id: number;
  x: number;
  y: number;
  r: number;
  until: number;
}

export interface Mutt {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  target: number;
  atkCd: number;
  until: number;
  flashT: number;
  aim: number;
}

export interface Parachute {
  id: number;
  x: number;
  y: number;
  land: number; // temps d'atterrissage
  items: I[];
}

export type HazardKind = 'fire' | 'toxic';
export interface Hazard {
  id: number;
  kind: HazardKind;
  x: number;
  y: number;
  dx: number;
  dy: number;
  len: number; // feu : longueur du front ; brume : rayon
  until: number;
}

export interface PlayerSetup {
  name: string;
  district: number;
  appearance: Appearance;
  isBot: boolean;
  profile?: BotProfile;
  /** skin de chaque arme (indexé par id d'objet), purement visuel */
  skins?: number[];
}

export interface MatchSettings {
  seed: number;
  arcade: boolean;
  difficulty: Difficulty;
  /** taille de l'arène (défaut : grande) */
  arena?: ArenaSize;
}

export type GameEvent =
  | { t: 'gong' }
  | { t: 'cannon'; victim: number; killer: number; cause: string; left: number }
  | { t: 'announce'; key: string; params?: Record<string, string | number> }
  | { t: 'hit'; x: number; y: number; dmg: number; target: number; mutt?: boolean; armor?: boolean }
  | { t: 'swing'; id: number; item: I; x: number; y: number }
  | { t: 'shoot'; id: number; item: I; x: number; y: number }
  | { t: 'obj'; tx: number; ty: number; o: number }
  | { t: 'chest'; id: number; x: number; y: number }
  | { t: 'pickup'; id: number; item: I; x: number; y: number }
  | { t: 'use'; id: number; item: I; x: number; y: number }
  | { t: 'trap'; x: number; y: number; victim: number }
  | { t: 'dodge'; id: number; x: number; y: number }
  | { t: 'drink'; id: number; x: number; y: number }
  | { t: 'nightfall'; fallen: number[] }
  | { t: 'zone'; phase: number }
  | { t: 'win'; id: number }
  | { t: 'eruption'; x: number; y: number }
  | { t: 'land'; x: number; y: number };
