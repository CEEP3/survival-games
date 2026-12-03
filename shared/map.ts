// Génération procédurale déterministe de l'arène.
import { ARENA, MAP_TILES, TILE, CONFIG, type ArenaSize } from './config';
import { Rng, hash2 } from './rng';
import { Simplex, diamondAngle } from './noise';
import { G, O, Biome, GROUND, OBJECT } from './tiles';

export type PoiKind = 'cabin' | 'ruin' | 'tower' | 'camp' | 'cave';

export interface Poi {
  kind: PoiKind;
  x: number; // tuiles (coin haut-gauche)
  y: number;
  w: number;
  h: number;
}
export interface Building {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface ChestSpawn {
  id: number;
  x: number; // px (centre)
  y: number;
  tier: number;
}
export interface Vent {
  x: number; // px
  y: number;
  phase: number;
}

export interface GameMap {
  seed: number;
  size: number;
  arena: ArenaSize;
  /** rayon jouable en tuiles autour du centre (grande arène : demi-côté de la carte) */
  radius: number;
  ground: Uint8Array;
  obj: Uint8Array;
  biome: Uint8Array;
  reach: Uint8Array;
  sectorBiomes: Biome[];
  cx: number; // centre en px
  cy: number;
  pedestals: { x: number; y: number }[];
  chests: ChestSpawn[];
  pois: Poi[];
  buildings: Building[];
  vents: Vent[];
}

const S3 = Math.sqrt(3) / 2;
/** Vecteurs unitaires exacts tous les 30° (sans trigonométrie). */
export const DIR12: [number, number][] = [
  [0, 1], [-0.5, S3], [-S3, 0.5], [-1, 0], [-S3, -0.5], [-0.5, -S3],
  [0, -1], [0.5, -S3], [S3, -0.5], [1, 0], [S3, 0.5], [0.5, S3],
];

const BIOME_POOL: Biome[] = [
  Biome.FOREST, Biome.SAVANNA, Biome.DESERT, Biome.CANYON, Biome.TUNDRA,
  Biome.SWAMP, Biome.VOLCANIC, Biome.LAKE, Biome.PLAIN,
];

export function generateMap(seed: number, arena: ArenaSize = 'large'): GameMap {
  const N = MAP_TILES;
  const A = ARENA[arena] ?? ARENA.large;
  const R = A.radius; // 0 = tout le carré
  const rng = new Rng(seed);
  const nA = new Simplex(seed ^ 0x1234);
  const nB = new Simplex(seed ^ 0x5678);
  const nC = new Simplex(seed ^ 0x9abc);
  const nW = new Simplex(seed ^ 0xdef0);

  const ground = new Uint8Array(N * N);
  const obj = new Uint8Array(N * N);
  const biome = new Uint8Array(N * N);
  const reach = new Uint8Array(N * N);

  // --- 1. Choix des biomes ---------------------------------------------------
  const k = rng.int(3, 6);
  const pool = rng.shuffle(BIOME_POOL.slice());
  const sectorBiomes = pool.slice(0, k);
  const angOffset = rng.next() * 4;
  const c = N / 2;
  const centralR = 21;

  const idx = (x: number, y: number) => y * N + x;
  const inMap = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N;

  // --- 2. Biome par tuile ----------------------------------------------------
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const r = Math.sqrt(dx * dx + dy * dy);
      const warpR = nW.fbm(x / 22, y / 22, 2) * 5;
      let b: Biome;
      if (r < centralR + warpR) b = Biome.PLAIN;
      else {
        let a = diamondAngle(dx, dy) + nW.fbm(x / 35 + 7, y / 35 + 7, 3) * 0.45 + angOffset;
        a = ((a % 4) + 4) % 4;
        b = sectorBiomes[Math.min(k - 1, Math.floor((a / 4) * k))];
      }
      biome[idx(x, y)] = b;
    }
  }

  // --- 3. Sol et décor par biome ---------------------------------------------
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = idx(x, y);
      const b = biome[i] as Biome;
      const a = nA.fbm(x / 14, y / 14, 3);
      const bb = nB.fbm(x / 9, y / 9, 2);
      const h = hash2(x, y, seed);
      const h2 = hash2(x + 999, y - 77, seed);
      let g: G = G.GRASS;
      let o: O = O.NONE;
      switch (b) {
        case Biome.PLAIN:
          g = bb > 0.32 ? G.FLOWERS : a > 0.38 ? G.TALLGRASS : G.GRASS;
          if (h < 0.022) o = O.TREE;
          else if (h < 0.035) o = O.BUSH;
          else if (h < 0.04) o = O.ROCK;
          break;
        case Biome.FOREST:
          g = a > 0.45 ? G.TALLGRASS : G.FOREST;
          if (h < (a > -0.3 ? 0.2 : 0.09)) o = O.TREE;
          else if (h < 0.25) o = O.BUSH;
          else if (h < 0.26) o = O.STUMP;
          else if (h < 0.28) o = O.MUSHROOM;
          break;
        case Biome.SAVANNA:
          g = a > 0.12 ? G.SAVANNA_TALL : G.SAVANNA;
          if (h < 0.009) o = O.BAOBAB;
          else if (h < 0.02) o = O.FLATROCK;
          else if (h < 0.03) o = O.BUSH;
          break;
        case Biome.DESERT:
          g = a > 0.3 ? G.DUNE : G.SAND;
          if (h < 0.022) o = O.CACTUS;
          else if (h < 0.032) o = O.BONES;
          else if (h < 0.038) o = O.ROCK;
          break;
        case Biome.CANYON: {
          g = G.CANYON;
          const ridge = Math.abs(nC.fbm(x / 18, y / 18, 3));
          const gap = nB.noise(x / 7 + 40, y / 7 + 40);
          if (ridge < 0.075 && gap < 0.35) g = G.CLIFF;
          else if (h < 0.025) o = O.ROCK;
          else if (h < 0.035) o = O.BONES;
          break;
        }
        case Biome.TUNDRA:
          g = a > 0.35 ? G.ICE : G.SNOW;
          if (g === G.SNOW) {
            if (h < 0.075) o = O.SNOWPINE;
            else if (h < 0.095) o = O.SNOWBUSH;
            else if (h < 0.105) o = O.ROCK;
          }
          break;
        case Biome.SWAMP:
          g = a > 0.08 ? G.SWAMP_WATER : G.SWAMP;
          if (g === G.SWAMP_WATER) {
            if (h < 0.12) o = O.REEDS;
          } else {
            if (h < 0.04) o = O.TREE;
            else if (h < 0.08) o = O.BUSH;
            else if (h < 0.1) o = O.MUSHROOM;
            else if (h < 0.14) o = O.REEDS;
          }
          break;
        case Biome.VOLCANIC:
          g = G.VOLCANIC;
          if (h < 0.03) o = O.ROCK;
          else if (h < 0.036) o = O.BONES;
          break;
        case Biome.LAKE: {
          const l = nC.fbm(x / 16 + 3, y / 16 + 3, 3) + 0.25;
          if (l > 0.12) {
            const island = nA.noise(x / 6 + 11, y / 6 + 11);
            if (island > 0.62) {
              g = G.GRASS;
              if (h < 0.08) o = O.TREE;
              else if (h < 0.14) o = O.BUSH;
            } else g = G.WATER_DEEP;
          } else if (l > 0.02) {
            g = G.WATER;
            if (h < 0.08) o = O.REEDS;
          } else {
            g = a > 0.3 ? G.TALLGRASS : G.GRASS;
            if (h < 0.05) o = O.TREE;
            else if (h < 0.08) o = O.BUSH;
          }
          break;
        }
      }
      if (h2 < 0.0015 && o === O.NONE && b !== Biome.LAKE && b !== Biome.SWAMP) o = O.BUSH;
      ground[i] = g;
      obj[i] = o;
    }
  }

  // Lissage des bords de lac : eau peu profonde entre eau profonde et terre.
  for (let y = 1; y < N - 1; y++) {
    for (let x = 1; x < N - 1; x++) {
      const i = idx(x, y);
      if (ground[i] !== G.WATER_DEEP) continue;
      for (let d = 0; d < 4; d++) {
        const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0);
        const ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
        const ng = ground[idx(nx, ny)];
        if (ng !== G.WATER_DEEP && ng !== G.WATER && ng !== G.BRIDGE) {
          ground[i] = G.WATER;
          break;
        }
      }
    }
  }

  // --- 4. Ponts sur le lac ----------------------------------------------------
  if (sectorBiomes.includes(Biome.LAKE)) {
    let bridges = 0;
    for (let tries = 0; tries < 400 && bridges < 4; tries++) {
      const x = rng.int(4, N - 5);
      const y = rng.int(4, N - 5);
      if (ground[idx(x, y)] !== G.WATER_DEEP) continue;
      const horiz = rng.chance(0.5);
      const dx = horiz ? 1 : 0;
      const dy = horiz ? 0 : 1;
      let a = 0;
      let b = 0;
      while (inMap(x - dx * (a + 1), y - dy * (a + 1)) && isWaterG(ground[idx(x - dx * (a + 1), y - dy * (a + 1))])) a++;
      while (inMap(x + dx * (b + 1), y + dy * (b + 1)) && isWaterG(ground[idx(x + dx * (b + 1), y + dy * (b + 1))])) b++;
      if (a + b > 34 || a + b < 4) continue;
      for (let t = -a; t <= b; t++) {
        const j = idx(x + dx * t, y + dy * t);
        ground[j] = G.BRIDGE;
        obj[j] = O.NONE;
      }
      bridges++;
    }
  }

  // --- 5. Oasis dans le désert -----------------------------------------------
  const vents: Vent[] = [];
  for (const b of sectorBiomes) {
    if (b === Biome.DESERT) {
      for (let n = 0; n < 2; n++) {
        const p = findTileInBiome(rng, biome, Biome.DESERT, 30);
        if (!p) continue;
        const rr = rng.range(2, 3.2);
        for (let y = Math.floor(p.y - 5); y <= p.y + 5; y++)
          for (let x = Math.floor(p.x - 5); x <= p.x + 5; x++) {
            if (!inMap(x, y)) continue;
            const d = Math.sqrt((x - p.x) ** 2 + (y - p.y) ** 2);
            const j = idx(x, y);
            if (d < rr) {
              ground[j] = G.WATER;
              obj[j] = O.NONE;
            } else if (d < rr + 2) {
              ground[j] = G.GRASS;
              obj[j] = hash2(x, y, seed + 5) < 0.18 ? O.PALM : O.NONE;
            }
          }
      }
    }
    if (b === Biome.VOLCANIC) {
      const count = rng.int(5, 8);
      for (let n = 0; n < count; n++) {
        const p = findTileInBiome(rng, biome, Biome.VOLCANIC, 30);
        if (!p) continue;
        const rr = rng.range(0.8, 1.9);
        for (let y = Math.floor(p.y - 3); y <= p.y + 3; y++)
          for (let x = Math.floor(p.x - 3); x <= p.x + 3; x++) {
            if (!inMap(x, y)) continue;
            const d = Math.sqrt((x + 0.5 - p.x) ** 2 + (y + 0.5 - p.y) ** 2);
            if (d < rr) {
              ground[idx(x, y)] = G.LAVA;
              obj[idx(x, y)] = O.NONE;
            }
          }
        vents.push({ x: p.x * TILE, y: p.y * TILE, phase: rng.next() * CONFIG.combat.eruptionPeriod });
      }
    }
  }

  // --- 6. Centre : plaine, place, piédestaux, Corne ---------------------------
  const pedR = CONFIG.match.pedestalRadius / TILE;
  for (let y = c - 12; y < c + 12; y++) {
    for (let x = c - 12; x < c + 12; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const d = Math.sqrt(dx * dx + dy * dy);
      const j = idx(x, y);
      if (d < 11) {
        if (OBJECT[obj[j]].solid || obj[j] === O.BUSH) obj[j] = O.NONE;
        if (GROUND[ground[j]].solid || GROUND[ground[j]].water || ground[j] === G.WATER || ground[j] === G.LAVA)
          ground[j] = G.GRASS;
      }
      if (d < 4.6) ground[j] = G.PLAZA;
      else if (d < pedR + 1.2 && d > pedR - 1.2 && ground[j] === G.TALLGRASS) ground[j] = G.GRASS;
    }
  }
  const pedestals: { x: number; y: number }[] = [];
  for (let n = 0; n < 12; n++) {
    const [ux, uy] = DIR12[n];
    const px = c * TILE + ux * CONFIG.match.pedestalRadius;
    const py = c * TILE + uy * CONFIG.match.pedestalRadius;
    pedestals.push({ x: px, y: py });
    ground[idx(Math.floor(px / TILE), Math.floor(py / TILE))] = G.PEDESTAL;
  }
  // La Corne : 3×2 tuiles solides au centre, ouverture vers le sud.
  for (let y = c - 2; y < c; y++) for (let x = c - 2; x < c + 1; x++) obj[idx(x, y)] = O.HORN;

  // --- 7. Points d'intérêt ---------------------------------------------------
  const pois: Poi[] = [];
  const buildings: Building[] = [];
  const poiCount = Math.round(rng.int(11, 15) * A.poiScale);
  const poiMin = R ? Math.min(26, Math.round(R * 0.55)) : 26;
  const poiMax = R ? R - 12 : 74;
  for (let tries = 0; tries < 600 && pois.length < poiCount; tries++) {
    const x = rng.int(8, N - 16);
    const y = rng.int(8, N - 16);
    const dc = Math.sqrt((x - c) ** 2 + (y - c) ** 2);
    if (dc < poiMin || dc > poiMax) continue;
    if (pois.some((p) => Math.abs(p.x - x) < 15 && Math.abs(p.y - y) < 15)) continue;
    const b = biome[idx(x, y)] as Biome;
    if (b === Biome.LAKE) continue;
    let bad = false;
    for (let yy = y - 1; yy < y + 9 && !bad; yy++)
      for (let xx = x - 1; xx < x + 9; xx++) {
        const gg = ground[idx(xx, yy)];
        if (gg === G.WATER_DEEP || gg === G.LAVA || gg === G.BRIDGE || gg === G.WATER) {
          bad = true;
          break;
        }
      }
    if (bad) continue;
    let kind: PoiKind;
    if (b === Biome.CANYON) kind = rng.chance(0.7) ? 'cave' : 'ruin';
    else if (b === Biome.DESERT || b === Biome.VOLCANIC) kind = rng.pick(['ruin', 'camp', 'tower'] as PoiKind[]);
    else kind = rng.pick(['cabin', 'cabin', 'tower', 'camp', 'ruin'] as PoiKind[]);
    const poi = buildPoi(kind, x, y, rng, ground, obj, biome, seed);
    pois.push(poi);
    if (kind === 'cabin') buildings.push({ x: poi.x, y: poi.y, w: poi.w, h: poi.h });
  }

  // --- 8. Bordure : champ de force --------------------------------------------
  // petite ou moyenne arène : disque jouable de R tuiles (bord légèrement irrégulier), le reste est hors arène
  const outside = (x: number, y: number) => R > 0 && Math.hypot(x + 0.5 - c, y + 0.5 - c) > R + nW.fbm(x / 10 + 3, y / 10 + 3, 2) * 2;
  if (R > 0) {
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++)
        if (outside(x, y)) {
          ground[idx(x, y)] = G.FORCEFIELD;
          obj[idx(x, y)] = O.NONE;
        }
    for (let i = vents.length - 1; i >= 0; i--) if (outside(Math.floor(vents[i].x / TILE), Math.floor(vents[i].y / TILE))) vents.splice(i, 1);
  }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (x < 2 || y < 2 || x >= N - 2 || y >= N - 2) {
        ground[idx(x, y)] = G.FORCEFIELD;
        obj[idx(x, y)] = O.NONE;
      }
    }

  // --- 9. Accessibilité (remplissage depuis le centre) ------------------------
  floodReach(ground, obj, reach, c, c + 3);
  for (let i = 0; i < N * N; i++) {
    if (!reach[i] && biome[i] === Biome.CANYON && !GROUND[ground[i]].solid && !OBJECT[obj[i]].solid) {
      ground[i] = G.CLIFF;
      obj[i] = O.NONE;
    }
  }

  // --- 10. Coffres ------------------------------------------------------------
  const chests: ChestSpawn[] = [];
  const addChest = (tx: number, ty: number) => {
    const i = idx(tx, ty);
    if (!reach[i] || obj[i] !== O.NONE) return false;
    const g = ground[i];
    if (g === G.WATER_DEEP || g === G.LAVA || g === G.PEDESTAL || g === G.BRIDGE || g === G.WATER || g === G.SWAMP_WATER)
      return false;
    const px = tx * TILE + TILE / 2;
    const py = ty * TILE + TILE / 2;
    if (chests.some((ch) => Math.abs(ch.x - px) < TILE * 1.5 && Math.abs(ch.y - py) < TILE * 1.5)) return false;
    chests.push({ id: chests.length, x: px, y: py, tier: tierAt(px, py, R ? 76 / R : 1) });
    return true;
  };
  // Coffres de la Corne
  const hornChests = [[c - 4, c + 1], [c + 3, c + 1], [c - 1, c - 4], [c - 4, c - 3], [c + 3, c - 3]];
  for (const [x, y] of hornChests) addChest(x, y);
  // Coffres des points d'intérêt
  for (const p of pois) {
    let placed = 0;
    const want = CONFIG.loot.chestsPerPoi + (p.kind === 'cave' ? 1 : 0);
    for (let t = 0; t < 40 && placed < want; t++) {
      const tx = rng.int(p.x, p.x + p.w - 1);
      const ty = rng.int(p.y, p.y + p.h - 1);
      if (addChest(tx, ty)) placed++;
    }
  }
  // Coffres éparpillés
  const scattered = Math.round(CONFIG.loot.scatteredChests * A.chestScale);
  for (let t = 0, placed = 0; t < 3000 && placed < scattered; t++) {
    const tx = rng.int(3, N - 4);
    const ty = rng.int(3, N - 4);
    const d = Math.sqrt((tx - c) ** 2 + (ty - c) ** 2);
    if (d < 12 || (R && d > R - 3)) continue;
    if (chests.some((ch) => Math.abs(ch.x / TILE - tx) < 7 && Math.abs(ch.y / TILE - ty) < 7)) continue;
    if (addChest(tx, ty)) placed++;
  }

  return {
    seed, size: N, arena, radius: R || N / 2, ground, obj, biome, reach, sectorBiomes,
    cx: c * TILE, cy: c * TILE, pedestals, chests, pois, buildings, vents,
  };
}

function isWaterG(g: number) {
  return g === G.WATER_DEEP || g === G.WATER;
}

/** Rareté d'un coffre selon la distance à la Corne (`stretch` > 1 : petite arène, distances étirées). */
export function tierAt(px: number, py: number, stretch = 1): number {
  const c = (MAP_TILES / 2) * TILE;
  const d = Math.sqrt((px - c) ** 2 + (py - c) ** 2) * stretch;
  const td = CONFIG.loot.tierDistances;
  if (d < td[0]) return 3;
  if (d < td[1]) return 2;
  if (d < td[2]) return 1;
  return 0;
}

function findTileInBiome(rng: Rng, biome: Uint8Array, b: Biome, minDist: number) {
  const N = MAP_TILES;
  for (let t = 0; t < 300; t++) {
    const x = rng.int(6, N - 7);
    const y = rng.int(6, N - 7);
    if (biome[y * N + x] !== b) continue;
    if ((x - N / 2) ** 2 + (y - N / 2) ** 2 < minDist * minDist) continue;
    // éviter les bords du secteur
    let ok = true;
    for (let d = -3; d <= 3 && ok; d += 3)
      for (let e = -3; e <= 3; e += 3) if (biome[(y + e) * N + x + d] !== b) ok = false;
    if (ok) return { x: x + 0.5, y: y + 0.5 };
  }
  return null;
}

function buildPoi(
  kind: PoiKind, x: number, y: number, rng: Rng, ground: Uint8Array, obj: Uint8Array, biome: Uint8Array, seed: number,
): Poi {
  const N = MAP_TILES;
  const idx = (a: number, b: number) => b * N + a;
  const clear = (x0: number, y0: number, w: number, h: number) => {
    for (let yy = y0; yy < y0 + h; yy++)
      for (let xx = x0; xx < x0 + w; xx++) {
        obj[idx(xx, yy)] = O.NONE;
        const g = ground[idx(xx, yy)];
        if (GROUND[g].solid || g === G.ICE || g === G.SWAMP_WATER) ground[idx(xx, yy)] = defaultGround(biome[idx(xx, yy)]);
      }
  };
  if (kind === 'cabin') {
    const w = rng.int(5, 7);
    const h = rng.int(4, 5);
    clear(x - 2, y - 2, w + 4, h + 5);
    const door = x + Math.floor(w / 2);
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) {
        const edge = xx === x || yy === y || xx === x + w - 1 || yy === y + h - 1;
        ground[idx(xx, yy)] = G.FLOOR;
        if (edge && !(yy === y + h - 1 && xx === door)) obj[idx(xx, yy)] = O.WALL;
      }
    for (let yy = y + h; yy < y + h + 3; yy++) ground[idx(door, yy)] = G.DIRT;
    return { kind, x: x + 1, y: y + 1, w: w - 2, h: h - 2 };
  }
  if (kind === 'ruin') {
    const w = rng.int(5, 7);
    const h = rng.int(5, 6);
    clear(x - 1, y - 1, w + 2, h + 2);
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) {
        const edge = xx === x || yy === y || xx === x + w - 1 || yy === y + h - 1;
        ground[idx(xx, yy)] = G.PLAZA;
        if (edge && hash2(xx, yy, seed + 31) < 0.55) obj[idx(xx, yy)] = O.RUIN;
      }
    return { kind, x: x + 1, y: y + 1, w: w - 2, h: h - 2 };
  }
  if (kind === 'tower') {
    clear(x - 1, y - 1, 7, 7);
    for (let yy = y; yy < y + 5; yy++) for (let xx = x; xx < x + 5; xx++) ground[idx(xx, yy)] = G.DIRT;
    for (let yy = y + 1; yy < y + 3; yy++) for (let xx = x + 1; xx < x + 3; xx++) obj[idx(xx, yy)] = O.TOWER;
    return { kind, x, y: y + 3, w: 5, h: 2 };
  }
  if (kind === 'camp') {
    clear(x - 1, y - 1, 8, 8);
    for (let yy = y; yy < y + 6; yy++)
      for (let xx = x; xx < x + 6; xx++)
        if ((xx - x - 2.5) ** 2 + (yy - y - 2.5) ** 2 < 9) ground[idx(xx, yy)] = G.DIRT;
    obj[idx(x + 2, y + 3)] = O.CAMPFIRE;
    obj[idx(x, y + 1)] = O.TENT;
    obj[idx(x + 4, y)] = O.TENT;
    if (rng.chance(0.6)) obj[idx(x + 5, y + 4)] = O.TENT;
    return { kind, x, y, w: 6, h: 6 };
  }
  // grotte : anneau de falaise avec une ouverture
  const r = 3.6;
  const cx = x + 4;
  const cy = y + 4;
  const openDir = rng.int(0, 3);
  for (let yy = y - 1; yy < y + 10; yy++)
    for (let xx = x - 1; xx < x + 10; xx++) {
      const d = Math.sqrt((xx + 0.5 - cx) ** 2 + (yy + 0.5 - cy) ** 2);
      const j = idx(xx, yy);
      if (d < r) {
        ground[j] = G.CAVE;
        obj[j] = O.NONE;
      } else if (d < r + 1.4) {
        const ox = xx + 0.5 - cx;
        const oy = yy + 0.5 - cy;
        const open =
          (openDir === 0 && oy > 0 && Math.abs(ox) < 1.3) ||
          (openDir === 1 && oy < 0 && Math.abs(ox) < 1.3) ||
          (openDir === 2 && ox > 0 && Math.abs(oy) < 1.3) ||
          (openDir === 3 && ox < 0 && Math.abs(oy) < 1.3);
        ground[j] = open ? G.CAVE : G.CLIFF;
        obj[j] = O.NONE;
      }
    }
  // dégager l'entrée
  const ex = openDir === 2 ? 1 : openDir === 3 ? -1 : 0;
  const ey = openDir === 0 ? 1 : openDir === 1 ? -1 : 0;
  for (let s = 4; s < 8; s++)
    for (let w = -1; w <= 1; w++) {
      const xx = Math.floor(cx + ex * s + (ey !== 0 ? w : 0));
      const yy = Math.floor(cy + ey * s + (ex !== 0 ? w : 0));
      if (xx > 2 && yy > 2 && xx < N - 3 && yy < N - 3) {
        const j = idx(xx, yy);
        if (GROUND[ground[j]].solid) ground[j] = G.CANYON;
        obj[j] = O.NONE;
      }
    }
  return { kind, x: cx - 2, y: cy - 2, w: 4, h: 4 };
}

function defaultGround(b: number): G {
  switch (b as Biome) {
    case Biome.FOREST: return G.FOREST;
    case Biome.SAVANNA: return G.SAVANNA;
    case Biome.DESERT: return G.SAND;
    case Biome.CANYON: return G.CANYON;
    case Biome.TUNDRA: return G.SNOW;
    case Biome.SWAMP: return G.SWAMP;
    case Biome.VOLCANIC: return G.VOLCANIC;
    default: return G.GRASS;
  }
}

function floodReach(ground: Uint8Array, obj: Uint8Array, reach: Uint8Array, sx: number, sy: number) {
  const N = MAP_TILES;
  const stack = new Int32Array(N * N);
  let sp = 0;
  reach.fill(0);
  const start = sy * N + sx;
  reach[start] = 1;
  stack[sp++] = start;
  while (sp > 0) {
    const i = stack[--sp];
    const x = i % N;
    const y = (i / N) | 0;
    const nb = [i - 1, i + 1, i - N, i + N];
    const ok = [x > 0, x < N - 1, y > 0, y < N - 1];
    for (let d = 0; d < 4; d++) {
      if (!ok[d]) continue;
      const j = nb[d];
      if (reach[j]) continue;
      if (GROUND[ground[j]].solid || OBJECT[obj[j]].solid) continue;
      reach[j] = 1;
      stack[sp++] = j;
    }
  }
}

// --- Requêtes -----------------------------------------------------------------

export function tileIndex(px: number, py: number): number {
  const tx = Math.floor(px / TILE);
  const ty = Math.floor(py / TILE);
  if (tx < 0 || ty < 0 || tx >= MAP_TILES || ty >= MAP_TILES) return -1;
  return ty * MAP_TILES + tx;
}

export function isSolidAt(map: GameMap, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= MAP_TILES || ty >= MAP_TILES) return true;
  const i = ty * MAP_TILES + tx;
  return GROUND[map.ground[i]].solid || OBJECT[map.obj[i]].solid;
}

export function blocksShotAt(map: GameMap, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= MAP_TILES || ty >= MAP_TILES) return true;
  const i = ty * MAP_TILES + tx;
  const g = map.ground[i];
  return g === G.CLIFF || g === G.FORCEFIELD || OBJECT[map.obj[i]].blocksShots;
}

/** Ligne de vue/tir entre deux points (pas d'1/2 tuile). */
export function lineClear(map: GameMap, x0: number, y0: number, x1: number, y1: number): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const steps = Math.ceil(dist / (TILE / 2));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    if (blocksShotAt(map, Math.floor((x0 + dx * t) / TILE), Math.floor((y0 + dy * t) / TILE))) return false;
  }
  return true;
}

/** Vérifie si une tuile est à proximité d'eau douce. */
export function nearFreshWater(map: GameMap, px: number, py: number, range = 20): boolean {
  for (let oy = -range; oy <= range; oy += 8)
    for (let ox = -range; ox <= range; ox += 8) {
      const i = tileIndex(px + ox, py + oy);
      if (i >= 0 && GROUND[map.ground[i]].fresh) return true;
    }
  return false;
}
