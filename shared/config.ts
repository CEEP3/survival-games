// =============================================================================
//  ÉQUILIBRAGE — toutes les valeurs de gameplay sont ici.
//  Les distances sont en pixels monde (1 tuile = 16 px), les durées en secondes.
// =============================================================================

export const TILE = 16;
export const MAP_TILES = 160;
export const MAP_PX = TILE * MAP_TILES;

/** Tailles d'arène. La grille reste de MAP_TILES² tuiles ; une arène plus petite est un disque jouable de `radius`
 *  tuiles autour de la Corne, entouré du champ de force. La zone et sa durée s'adaptent (`zoneScale`, `timeScale`).
 *  `large` est la carte d'origine (tout le carré). */
export const ARENA = {
  small: { radius: 42, zoneScale: 0.54, timeScale: 0.72, poiScale: 0.35, chestScale: 0.4 },
  medium: { radius: 58, zoneScale: 0.75, timeScale: 0.86, poiScale: 0.65, chestScale: 0.65 },
  large: { radius: 0, zoneScale: 1, timeScale: 1, poiScale: 1, chestScale: 1 },
} as const;
export type ArenaSize = keyof typeof ARENA;
export const ARENA_SIZES = Object.keys(ARENA) as ArenaSize[];
/** Choix automatique selon le nombre total de Tributs (humains + bots). */
export function arenaForCount(n: number): ArenaSize {
  return n <= 5 ? 'small' : n <= 9 ? 'medium' : 'large';
}

export const TICK_RATE = 20;
/** nombre de skins d'armes (Standard compris) */
export const WEAPON_SKIN_COUNT = 6;
export const DT = 1 / TICK_RATE;

export const MAX_TRIBUTES = 12;

export const CONFIG = {
  // --- Tribut -----------------------------------------------------------------
  tribute: {
    radius: 5,
    maxHp: 100,
    maxArmor: 100,
    walkSpeed: 66, // px/s
    sprintMult: 1.45,
    staminaMax: 100,
    sprintDrain: 28, // /s
    staminaRegen: 16, // /s
    staminaRegenDelay: 0.6,
    dodgeSpeed: 230,
    dodgeDuration: 0.18,
    dodgeCooldown: 2,
    useMoveMult: 0.5, // vitesse pendant l'utilisation d'un objet
    swimNoAttack: true,
    iceAccel: 2.2, // inertie sur la glace (plus petit = plus glissant)
    groundAccel: 30,
    hiddenRevealAfterAttack: 1.5,
    camoVisibleRange: 3 * TILE,
    pickupRange: 18,
    interactRange: 22,
    deathDropSpread: 14,
    disconnectGrace: 15,
  },
  // --- Survie ----------------------------------------------------------------
  survival: {
    energyMax: 100,
    hydrationMax: 100,
    energyDrain: 100 / 450, // ~7,5 min
    hydrationDrain: 100 / 390, // ~6,5 min
    starveDamage: 1,
    starveInterval: 2,
    drinkAmount: 20,
    drinkCooldown: 1.2,
    gourdRefill: 40,
  },
  // --- Partie -----------------------------------------------------------------
  match: {
    pedestalTime: 10,
    pedestalRadius: 6.5 * TILE,
    dayLength: 180,
    nightLength: 90,
    nightViewRadius: 6 * TILE,
    swampViewRadius: 7 * TILE,
    blizzardViewRadius: 5 * TILE,
    viewHalfW: 24 * TILE, // boîte de visibilité réseau
    viewHalfH: 15 * TILE,
    endDelay: 4,
    /** Jetons de sponsor donnés à chaque spectateur (Tribut éliminé) par partie. */
    sponsorTokens: 1,
    reconnectTokenTtl: 15,
  },
  // --- Zone (paliers) ---------------------------------------------------------
  zone: {
    startRadius: 1900,
    announceBefore: 20,
    phases: [
      { wait: 100, shrink: 30, radius: 1000, dps: 1 },
      { wait: 70, shrink: 25, radius: 720, dps: 2 },
      { wait: 55, shrink: 25, radius: 500, dps: 4 },
      { wait: 45, shrink: 20, radius: 320, dps: 7 },
      { wait: 40, shrink: 20, radius: 170, dps: 10 },
      { wait: 32, shrink: 20, radius: 60, dps: 15 },
      { wait: 25, shrink: 15, radius: 0, dps: 25 },
    ],
  },
  // --- Combat -----------------------------------------------------------------
  combat: {
    meleeArc: 1.1, // demi-angle en radians
    flashTime: 0.12,
    knockback: 140,
    axeKnockback: 260,
    bleedDps: 1,
    bleedTime: 6,
    poisonDps: 4,
    poisonTime: 6,
    cactusDamage: 3,
    cactusCooldown: 0.8,
    lavaDps: 10,
    eruptionDamage: 28,
    eruptionRadius: 2.2 * TILE,
    eruptionPeriod: 14,
    eruptionWarning: 2,
    eruptionDuration: 0.6,
    snareDamage: 15,
    snareStun: 2,
    snareVisibleRange: 2 * TILE,
    snareTriggerRadius: 8,
    projectileHitRadius: 4,
  },
  // --- Coffres et butin -------------------------------------------------------
  loot: {
    chestOpenTime: 1,
    hornRadius: 5 * TILE,
    tierDistances: [10 * TILE, 30 * TILE, 55 * TILE], // < d0 : tier 3 ; < d1 : tier 2 ; < d2 : tier 1 ; sinon tier 0
    scatteredChests: 46,
    chestsPerPoi: 2,
  },
  // --- Organisateurs ----------------------------------------------------------
  director: {
    quietTime: 60, // secondes sans mort avant d'intervenir
    eventCooldown: 40,
    firstEventMin: 70,
    sponsorIntervalMin: 45,
    sponsorIntervalMax: 75,
    parachuteFall: 4,
    feastMinTime: 150,
    fireWallSpeed: 22,
    fireWallDps: 12,
    fireWallLength: 26 * TILE,
    fireWallDepth: 2 * TILE,
    fireWallDuration: 22,
    toxicFogRadius: 6 * TILE,
    toxicFogDps: 5,
    toxicFogSpeed: 14,
    toxicFogDuration: 30,
    muttCount: [3, 4],
    muttHp: 38,
    muttSpeed: 74,
    muttDamage: 10,
    muttAttackCooldown: 0.9,
    muttLifetime: 55,
    blizzardDuration: 30,
    eruptionEventDuration: 12,
  },
  // --- Bots ------------------------------------------------------------------
  bots: {
    viewRange: 15 * TILE,
    decisionInterval: 0.3,
    /** Ouverture : pendant ces secondes après le gong, les bots pillent la Corne et ne se battent que s'ils sont attaqués
     *  (ou, pour les fonceurs armés, au contact). Évite qu'un débutant immobile tombe en quelques secondes. */
    openingGrace: 12,
    maxPathsPerTick: 2,
    pathNodeBudget: 2600,
    chaseGiveUp: 20 * TILE,
    healThreshold: 40,
    fleeThreshold: 28,
    /** aimError : imprécision (rad) ; reaction : délai avant d'agir (s) ; caution : tendance à fuir ;
     *  dmgVsHuman : multiplicateur des dégâts infligés par un bot à un joueur humain (pas entre bots). */
    difficulty: {
      beginner: { aimError: 0.55, reaction: 1.1, caution: 0.2, dmgVsHuman: 0.45 },
      easy: { aimError: 0.35, reaction: 0.75, caution: 0.3, dmgVsHuman: 0.7 },
      normal: { aimError: 0.17, reaction: 0.4, caution: 0.5, dmgVsHuman: 1 },
      hard: { aimError: 0.07, reaction: 0.2, caution: 0.7, dmgVsHuman: 1.15 },
    },
  },
  // --- Réseau ----------------------------------------------------------------
  net: {
    interpDelay: 0.1,
    maxInputQueue: 6,
    chatMaxLength: 120,
    chatMinInterval: 0.8,
    chatBurst: 4,
    quickMatchWait: 20,
    quickMatchMinStart: 6, // secondes après que la file atteint au moins 1 joueur
  },
} as const;

export type Difficulty = keyof typeof CONFIG.bots.difficulty;
export const DIFFICULTIES = Object.keys(CONFIG.bots.difficulty) as Difficulty[];

export const DISTRICT_COLORS = [
  0xd94141, // 1 rouge
  0x3e7cd6, // 2 bleu
  0x3aa65a, // 3 vert
  0xe5b53b, // 4 or
  0x9b59d0, // 5 violet
  0xe07b2c, // 6 orange
  0x35b7b0, // 7 turquoise
  0xd85aa4, // 8 rose
  0x8a6a3b, // 9 brun
  0xb8c4cc, // 10 argent
  0x6b8f2a, // 11 olive
  0x2d3e8c, // 12 indigo
];
