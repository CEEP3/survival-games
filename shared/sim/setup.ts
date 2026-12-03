// Construction des participants (humains + bots).
import { Rng } from '../rng';
import { botNames } from '../names';
import { profileFor } from './bots';
import type { Appearance, PlayerSetup } from './types';

export function randomAppearance(rng: Rng): Appearance {
  return {
    hair: rng.int(0, 7),
    hairColor: rng.int(0, 7),
    skin: rng.int(0, 5),
    eyes: rng.int(0, 4),
    outfit: rng.int(0, 5),
    accessory: rng.int(0, 7),
  };
}

/** Complète la liste des humains avec des bots jusqu'à `total`. Les districts libres sont attribués aux bots. */
export function makeBotSetups(seed: number, total: number, humans: PlayerSetup[]): PlayerSetup[] {
  const rng = new Rng(seed ^ 0xa11);
  const out = humans.slice(0, total);
  const usedDistricts = new Set(out.map((h) => h.district));
  const free = rng.shuffle([...Array(12).keys()].filter((d) => !usedDistricts.has(d)));
  const names = botNames(seed, total - out.length, out.map((h) => h.name));
  let k = 0;
  while (out.length < total) {
    out.push({
      name: names[k] ?? `Tribut ${k + 1}`,
      district: free.length ? free.shift()! : rng.int(0, 11),
      appearance: randomAppearance(rng),
      isBot: true,
      profile: profileFor(k + (seed % 3)),
    });
    k++;
  }
  return out;
}
