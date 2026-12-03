// Types de tuiles (sol), d'objets de décor et de biomes, avec leurs propriétés.

export const enum G {
  GRASS = 0,
  FLOWERS,
  TALLGRASS,
  FOREST,
  SAVANNA,
  SAVANNA_TALL,
  SAND,
  DUNE,
  CANYON,
  CLIFF,
  SNOW,
  ICE,
  SWAMP,
  SWAMP_WATER,
  VOLCANIC,
  LAVA,
  WATER_DEEP,
  WATER,
  BRIDGE,
  FLOOR,
  PLAZA,
  PEDESTAL,
  FORCEFIELD,
  CAVE,
  DIRT,
  COUNT,
}

export const enum O {
  NONE = 0,
  TREE,
  PINE,
  SNOWPINE,
  BUSH,
  BAOBAB,
  ROCK,
  FLATROCK,
  CACTUS,
  STUMP,
  MUSHROOM,
  BONES,
  REEDS,
  PALM,
  WALL,
  RUIN,
  TOWER,
  HORN,
  CAMPFIRE,
  TENT,
  SNOWBUSH,
  COUNT,
}

export const enum Biome {
  PLAIN = 0,
  FOREST,
  SAVANNA,
  DESERT,
  CANYON,
  TUNDRA,
  SWAMP,
  VOLCANIC,
  LAKE,
  COUNT,
}

export const BIOME_NAMES = [
  'Plaine Fleurie',
  'Forêt Dense',
  'Savane Dorée',
  'Désert Aride',
  'Canyon Rocheux',
  'Toundra Gelée',
  'Marais Brumeux',
  'Terres Volcaniques',
  'Lac Profond',
];

/** Couleurs de minimap par biome. */
export const BIOME_COLORS = [0x6dbb4a, 0x2f7a3a, 0xd6b450, 0xe8cf8a, 0xa8654a, 0xe6eef5, 0x5a6b48, 0x3a2f33, 0x2f6fb5];

export interface GroundProps {
  speed: number;
  solid: boolean;
  camo: boolean;
  water: boolean; // nage
  fresh: boolean; // eau douce (on peut boire)
  ice: boolean;
  lava: boolean;
  surface: 'grass' | 'sand' | 'snow' | 'water' | 'stone' | 'wood';
}

const gp = (speed: number, surface: GroundProps['surface'], extra: Partial<GroundProps> = {}): GroundProps => ({
  speed,
  solid: false,
  camo: false,
  water: false,
  fresh: false,
  ice: false,
  lava: false,
  surface,
  ...extra,
});

export const GROUND: GroundProps[] = [];
GROUND[G.GRASS] = gp(1, 'grass');
GROUND[G.FLOWERS] = gp(1, 'grass');
GROUND[G.TALLGRASS] = gp(1, 'grass', { camo: true });
GROUND[G.FOREST] = gp(0.9, 'grass');
GROUND[G.SAVANNA] = gp(1, 'grass');
GROUND[G.SAVANNA_TALL] = gp(1, 'grass', { camo: true });
GROUND[G.SAND] = gp(0.85, 'sand');
GROUND[G.DUNE] = gp(0.85, 'sand');
GROUND[G.CANYON] = gp(0.95, 'stone');
GROUND[G.CLIFF] = gp(0, 'stone', { solid: true });
GROUND[G.SNOW] = gp(0.8, 'snow');
GROUND[G.ICE] = gp(0.95, 'snow', { ice: true });
GROUND[G.SWAMP] = gp(0.7, 'grass');
GROUND[G.SWAMP_WATER] = gp(0.7, 'water');
GROUND[G.VOLCANIC] = gp(0.95, 'stone');
GROUND[G.LAVA] = gp(0.7, 'stone', { lava: true });
GROUND[G.WATER_DEEP] = gp(0.5, 'water', { water: true, fresh: true });
GROUND[G.WATER] = gp(0.75, 'water', { fresh: true });
GROUND[G.BRIDGE] = gp(1, 'wood');
GROUND[G.FLOOR] = gp(1, 'wood');
GROUND[G.PLAZA] = gp(1, 'stone');
GROUND[G.PEDESTAL] = gp(1, 'stone');
GROUND[G.FORCEFIELD] = gp(0, 'stone', { solid: true });
GROUND[G.CAVE] = gp(0.95, 'stone');
GROUND[G.DIRT] = gp(1, 'sand');

export interface ObjectProps {
  solid: boolean;
  camo: boolean;
  cut: boolean; // la machette le coupe
  chop: boolean; // la hache l'abat
  hurt: boolean; // dégâts au contact
  tall: boolean; // dessiné sur 2 tuiles (tri en Y)
  blocksShots: boolean;
}

const op = (extra: Partial<ObjectProps> = {}): ObjectProps => ({
  solid: false,
  camo: false,
  cut: false,
  chop: false,
  hurt: false,
  tall: false,
  blocksShots: false,
  ...extra,
});

export const OBJECT: ObjectProps[] = [];
OBJECT[O.NONE] = op();
OBJECT[O.TREE] = op({ solid: true, chop: true, tall: true, blocksShots: true });
OBJECT[O.PINE] = op({ solid: true, chop: true, tall: true, blocksShots: true });
OBJECT[O.SNOWPINE] = op({ solid: true, chop: true, tall: true, blocksShots: true });
OBJECT[O.BUSH] = op({ camo: true, cut: true });
OBJECT[O.BAOBAB] = op({ solid: true, tall: true, blocksShots: true });
OBJECT[O.ROCK] = op({ solid: true, blocksShots: true });
OBJECT[O.FLATROCK] = op();
OBJECT[O.CACTUS] = op({ solid: true, hurt: true, tall: true, chop: true });
OBJECT[O.STUMP] = op();
OBJECT[O.MUSHROOM] = op();
OBJECT[O.BONES] = op();
OBJECT[O.REEDS] = op({ camo: true, cut: true });
OBJECT[O.PALM] = op({ solid: true, chop: true, tall: true, blocksShots: true });
OBJECT[O.WALL] = op({ solid: true, blocksShots: true, tall: true });
OBJECT[O.RUIN] = op({ solid: true, blocksShots: true });
OBJECT[O.TOWER] = op({ solid: true, blocksShots: true, tall: true });
OBJECT[O.HORN] = op({ solid: true, blocksShots: true, tall: true });
OBJECT[O.CAMPFIRE] = op();
OBJECT[O.TENT] = op({ solid: true, blocksShots: true, tall: true });
OBJECT[O.SNOWBUSH] = op({ camo: true, cut: true });

/** Vitesse de base par biome (indicatif, la vitesse effective vient du sol). */
export const BIOME_SPEED = [1, 0.9, 1, 0.85, 0.95, 0.8, 0.7, 0.95, 0.5];
