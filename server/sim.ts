// Partie 100 % bots en accéléré : `npm run sim -- --fast [--games 50] [--seed 123]`
import { Game } from '@shared/sim/game';
import { makeBotSetups } from '@shared/sim/setup';
import { ARENA_SIZES, DIFFICULTIES, TICK_RATE } from '@shared/config';

const args = process.argv.slice(2);
const getArg = (k: string, d: number) => {
  const i = args.indexOf(k);
  return i >= 0 ? Number(args[i + 1]) : d;
};
const games = getArg('--games', args.includes('--fast') ? 50 : 1);
const baseSeed = getArg('--seed', 1000);
const verbose = args.includes('--verbose');

let failures = 0;
let totalMs = 0;
let totalTicks = 0;
let maxTick = 0;
for (let g = 0; g < games; g++) {
  const seed = baseSeed + g * 7717;
  const difficulty = DIFFICULTIES[g % DIFFICULTIES.length];
  // tailles d'arène en alternance, avec un nombre de Tributs adapté
  const arena = ARENA_SIZES[Math.floor(g / DIFFICULTIES.length) % ARENA_SIZES.length];
  const count = arena === 'small' ? 4 : arena === 'medium' ? 8 : 12;
  const game = new Game({ seed, arcade: false, difficulty, arena }, makeBotSetups(seed, count, []));
  const limit = 15 * 60 * TICK_RATE;
  let ticks = 0;
  const t0 = performance.now();
  try {
    while (game.phase !== 'ended' && ticks < limit) {
      const a = performance.now();
      game.step();
      const dt = performance.now() - a;
      if (dt > maxTick) maxTick = dt;
      game.events.length = 0;
      ticks++;
    }
  } catch (e) {
    console.error(`Graine ${seed} : ERREUR`, e);
    failures++;
    continue;
  }
  const ms = performance.now() - t0;
  totalMs += ms;
  totalTicks += ticks;
  const alive = game.tributes.filter((t) => t.alive);
  const ok = game.phase === 'ended' && alive.length === 1 && game.winner === alive[0].id;
  if (!ok) failures++;
  const w = game.tributes[game.winner];
  const kills = game.tributes.reduce((a, t) => a + t.kills, 0);
  console.log(
    `${ok ? 'OK ' : 'ÉCHEC'} graine=${seed} diff=${difficulty} arène=${arena}/${count} durée=${(game.playTime / 60).toFixed(1)}min ` +
      `vainqueur=${w ? `${w.name} (D${w.district + 1}, ${w.profile}, ${w.kills} élim.)` : 'aucun'} éliminations=${kills} ` +
      `calcul=${ms.toFixed(0)}ms (${(ms / ticks).toFixed(3)} ms/tick)`,
  );
  if (verbose) {
    const causes: Record<string, number> = {};
    for (const t of game.tributes) if (!t.alive) causes[(t as any).lastCause] = (causes[(t as any).lastCause] ?? 0) + 1;
    console.log('   causes :', causes);
  }
}
console.log(
  `\n${games - failures}/${games} parties terminées avec exactement un vainqueur. ` +
    `Moyenne ${(totalMs / Math.max(1, totalTicks)).toFixed(3)} ms/tick, pire tick ${maxTick.toFixed(2)} ms.`,
);
process.exit(failures ? 1 : 0);
