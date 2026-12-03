// Pseudos de bots générés.
import { Rng } from './rng';

const FIRST = [
  'Arlo', 'Brin', 'Cael', 'Dara', 'Elio', 'Fenn', 'Gaïa', 'Hale', 'Isko', 'Jory', 'Kaya', 'Lior', 'Mira', 'Nox',
  'Orin', 'Pell', 'Quin', 'Rhea', 'Sable', 'Tavi', 'Ulla', 'Vesna', 'Wren', 'Xan', 'Yara', 'Zeph', 'Ambre', 'Basile',
  'Céleste', 'Doran', 'Eira', 'Flint', 'Garance', 'Hugo', 'Iris', 'Jade', 'Kilian', 'Lune', 'Maël', 'Nina', 'Opale',
  'Pavel', 'Roxane', 'Silas', 'Tess', 'Ulysse', 'Vik', 'Willow', 'Ysé', 'Zélie',
];

export function botNames(seed: number, count: number, taken: string[] = []): string[] {
  const rng = new Rng(seed ^ 0xbeef);
  const pool = rng.shuffle(FIRST.filter((n) => !taken.includes(n)));
  return pool.slice(0, count);
}

export function sanitizeName(name: unknown): string {
  const s = String(name ?? '')
    .replace(/[^\p{L}\p{N} _\-.'!]/gu, '')
    .trim()
    .slice(0, 14);
  return s || 'Tribut';
}
