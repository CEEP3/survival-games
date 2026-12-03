// Mouvement partagé (serveur + prédiction client) : vitesse par sol, glace, course, esquive, collisions.
import { CONFIG, TILE, MAP_TILES } from '../config';
import { GROUND } from '../tiles';
import type { GameMap } from '../map';
import { isSolidAt } from '../map';
import type { MoveState } from './types';

const C = CONFIG.tribute;

export interface MoveParams {
  mx: number;
  my: number;
  sprint: boolean;
  dodge: boolean; // front montant
  aim: number;
  speedMult: number; // utilisation d'objet, immobilisation…
}

export function groundAt(map: GameMap, x: number, y: number): number {
  const tx = Math.floor(x / TILE);
  const ty = Math.floor(y / TILE);
  if (tx < 0 || ty < 0 || tx >= MAP_TILES || ty >= MAP_TILES) return 0;
  return map.ground[ty * MAP_TILES + tx];
}

/** Avance l'état de mouvement d'un pas. Renvoie true si une esquive démarre. */
export function stepMovement(map: GameMap, s: MoveState, p: MoveParams, dt: number): boolean {
  let started = false;
  s.dodgeCd = Math.max(0, s.dodgeCd - dt);
  let mx = p.mx;
  let my = p.my;
  const len = Math.sqrt(mx * mx + my * my);
  if (len > 0) {
    mx /= len;
    my /= len;
  }
  const g = GROUND[groundAt(map, s.x, s.y)];

  if (p.dodge && s.dodgeCd <= 0 && s.dodgeT <= 0 && p.speedMult > 0 && !g.water) {
    s.dodgeT = C.dodgeDuration;
    s.dodgeCd = C.dodgeCooldown;
    if (len > 0) {
      s.dodgeDx = mx;
      s.dodgeDy = my;
    } else {
      s.dodgeDx = Math.cos(p.aim);
      s.dodgeDy = Math.sin(p.aim);
    }
    started = true;
  }

  let tvx: number;
  let tvy: number;
  if (s.dodgeT > 0) {
    s.dodgeT -= dt;
    tvx = s.dodgeDx * C.dodgeSpeed;
    tvy = s.dodgeDy * C.dodgeSpeed;
    s.vx = tvx;
    s.vy = tvy;
  } else {
    let speed = C.walkSpeed * g.speed * p.speedMult;
    const moving = len > 0;
    if (p.sprint && moving && s.stamina > 1 && !g.water && p.speedMult >= 1) {
      speed *= C.sprintMult;
      s.stamina = Math.max(0, s.stamina - CONFIG.tribute.sprintDrain * dt);
      s.staminaDelay = C.staminaRegenDelay;
    } else {
      s.staminaDelay = Math.max(0, s.staminaDelay - dt);
      if (s.staminaDelay <= 0) s.stamina = Math.min(C.staminaMax, s.stamina + C.staminaRegen * dt);
    }
    tvx = mx * speed;
    tvy = my * speed;
    const accel = g.ice ? C.iceAccel : C.groundAccel;
    const k = Math.min(1, accel * dt);
    s.vx += (tvx - s.vx) * k;
    s.vy += (tvy - s.vy) * k;
  }

  // recul (décroissance rapide)
  const kd = Math.min(1, 9 * dt);
  const vx = s.vx + s.kbx;
  const vy = s.vy + s.kby;
  s.kbx -= s.kbx * kd;
  s.kby -= s.kby * kd;
  if (Math.abs(s.kbx) < 1) s.kbx = 0;
  if (Math.abs(s.kby) < 1) s.kby = 0;

  moveBox(map, s, vx * dt, vy * dt, C.radius);
  return started;
}

/** Déplace une boîte (demi-taille r) avec collision axe par axe contre les tuiles solides. */
export function moveBox(map: GameMap, s: { x: number; y: number; vx: number; vy: number }, dx: number, dy: number, r: number) {
  // sous-pas pour éviter de traverser les murs
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 6));
  const sx = dx / steps;
  const sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (sx !== 0) {
      const nx = s.x + sx;
      if (boxHits(map, nx, s.y, r)) {
        if (sx > 0) s.x = Math.floor((nx + r) / TILE) * TILE - r - 0.01;
        else s.x = (Math.floor((nx - r) / TILE) + 1) * TILE + r + 0.01;
        if (boxHits(map, s.x, s.y, r)) s.x -= sx; // garde-fou
        s.vx = 0;
      } else s.x = nx;
    }
    if (sy !== 0) {
      const ny = s.y + sy;
      if (boxHits(map, s.x, ny, r)) {
        if (sy > 0) s.y = Math.floor((ny + r) / TILE) * TILE - r - 0.01;
        else s.y = (Math.floor((ny - r) / TILE) + 1) * TILE + r + 0.01;
        if (boxHits(map, s.x, s.y, r)) s.y -= sy;
        s.vy = 0;
      } else s.y = ny;
    }
  }
}

export function boxHits(map: GameMap, x: number, y: number, r: number): boolean {
  const x0 = Math.floor((x - r) / TILE);
  const x1 = Math.floor((x + r) / TILE);
  const y0 = Math.floor((y - r) / TILE);
  const y1 = Math.floor((y + r) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (isSolidAt(map, tx, ty)) return true;
  return false;
}
