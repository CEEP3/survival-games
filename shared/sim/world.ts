// Fonctions déterministes du temps : zone, jour/nuit, éruptions.
import { ARENA, CONFIG, TILE, type ArenaSize } from '../config';
import type { Vent } from '../map';

export interface ZoneState {
  r: number; // rayon actuel
  nextR: number; // prochain rayon (annoncé)
  showNext: boolean; // prochaine limite visible
  phase: number; // index du palier courant (-1 = pas commencé)
  shrinking: boolean;
  dps: number;
  timer: number; // secondes avant le prochain événement (début ou fin du rétrécissement)
}

/** État de la zone en fonction du temps écoulé depuis le gong. */
export function zoneAt(t: number, arena: ArenaSize = 'large'): ZoneState {
  const Z = zonePhases(arena);
  let r: number = Z.startRadius;
  let acc = 0;
  let dps = 0.5;
  for (let i = 0; i < Z.phases.length; i++) {
    const p = Z.phases[i];
    if (t < acc + p.wait) {
      const timer = acc + p.wait - t;
      return { r, nextR: p.radius, showNext: timer <= Z.announceBefore, phase: i, shrinking: false, dps, timer };
    }
    acc += p.wait;
    if (t < acc + p.shrink) {
      const k = (t - acc) / p.shrink;
      return {
        r: r + (p.radius - r) * k, nextR: p.radius, showNext: true, phase: i, shrinking: true, dps: p.dps,
        timer: acc + p.shrink - t,
      };
    }
    acc += p.shrink;
    r = p.radius;
    dps = p.dps;
  }
  return { r: 0, nextR: 0, showNext: false, phase: Z.phases.length, shrinking: false, dps: Z.phases[Z.phases.length - 1].dps * 1.5, timer: 0 };
}

const ZONES = new Map<ArenaSize, { startRadius: number; announceBefore: number; phases: { wait: number; shrink: number; radius: number; dps: number }[] }>();
/** Paliers de la zone pour une taille d'arène : rayons et attentes réduits pour les petites arènes. */
export function zonePhases(arena: ArenaSize = 'large') {
  let z = ZONES.get(arena);
  if (!z) {
    const A = ARENA[arena] ?? ARENA.large;
    const Z = CONFIG.zone;
    z = {
      startRadius: A.radius ? (A.radius + 4) * TILE : Z.startRadius,
      announceBefore: Z.announceBefore,
      phases: Z.phases.map((p) => ({
        wait: Math.round(p.wait * A.timeScale),
        shrink: Math.round(p.shrink * Math.max(0.8, A.timeScale)),
        radius: Math.round(p.radius * A.zoneScale),
        dps: p.dps,
      })),
    };
    ZONES.set(arena, z);
  }
  return z;
}

export function zoneTotalTime(arena: ArenaSize = 'large'): number {
  return zonePhases(arena).phases.reduce((a, p) => a + p.wait + p.shrink, 0);
}

/** Nuit ? et opacité du voile (0 = jour, 1 = nuit noire), avec transitions de 6 s. */
export function nightAt(t: number): { night: boolean; dark: number; cycle: number } {
  const D = CONFIG.match.dayLength;
  const N = CONFIG.match.nightLength;
  const L = D + N;
  const tt = Math.max(0, t);
  const cyc = tt % L;
  const cycle = Math.floor(tt / L);
  const fade = 6;
  let dark = 0;
  if (cyc >= D) {
    const into = cyc - D;
    const left = L - cyc;
    dark = Math.min(1, into / fade, left / fade);
  }
  return { night: cyc >= D, dark, cycle };
}

export function eruptionPeriod(boost: boolean): number {
  return boost ? 4.5 : CONFIG.combat.eruptionPeriod;
}

/** État d'une bouche de lave : 0 calme, 1 avertissement, 2 éruption. */
export function ventState(v: Vent, t: number, boost: boolean): number {
  const P = eruptionPeriod(boost);
  const cyc = (((t + v.phase) % P) + P) % P;
  const W = CONFIG.combat.eruptionWarning;
  const E = CONFIG.combat.eruptionDuration;
  if (cyc >= P - W) return 1;
  if (cyc < E) return 2;
  return 0;
}
