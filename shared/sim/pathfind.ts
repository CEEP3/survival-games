// A* sur la grille de tuiles, avec budget de nœuds et structures réutilisées.
import { MAP_TILES } from '../config';
import { G, GROUND, OBJECT } from '../tiles';
import type { GameMap } from '../map';

const N = MAP_TILES;

export class Pathfinder {
  private g = new Float32Array(N * N);
  private parent = new Int32Array(N * N);
  private stamp = new Uint32Array(N * N);
  private closed = new Uint32Array(N * N);
  private gen = 1;
  private heap = new Int32Array(N * N);
  private heapF = new Float32Array(N * N);
  private size = 0;
  cost = new Float32Array(N * N);

  constructor(private map: GameMap) {
    this.rebuild();
  }

  /** Coût de traversée par tuile (Infinity = infranchissable pour les bots). */
  rebuild() {
    for (let i = 0; i < N * N; i++) this.updateTile(i);
  }
  updateTile(i: number) {
    const g = this.map.ground[i];
    const gp = GROUND[g];
    if (gp.solid || OBJECT[this.map.obj[i]].solid || OBJECT[this.map.obj[i]].hurt) this.cost[i] = Infinity;
    else if (g === G.LAVA) this.cost[i] = Infinity;
    else if (gp.water) this.cost[i] = 6;
    else this.cost[i] = 1 / Math.max(0.4, gp.speed);
  }

  private push(i: number, f: number) {
    let k = this.size++;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (this.heapF[p] <= f) break;
      this.heap[k] = this.heap[p];
      this.heapF[k] = this.heapF[p];
      k = p;
    }
    this.heap[k] = i;
    this.heapF[k] = f;
  }
  private pop(): number {
    const top = this.heap[0];
    const last = this.heap[--this.size];
    const lf = this.heapF[this.size];
    let k = 0;
    while (true) {
      let c = 2 * k + 1;
      if (c >= this.size) break;
      if (c + 1 < this.size && this.heapF[c + 1] < this.heapF[c]) c++;
      if (this.heapF[c] >= lf) break;
      this.heap[k] = this.heap[c];
      this.heapF[k] = this.heapF[c];
      k = c;
    }
    this.heap[k] = last;
    this.heapF[k] = lf;
    return top;
  }

  /**
   * Chemin de (sx,sy) à (tx,ty) en tuiles. Renvoie une liste de tuiles (indices) du départ exclu à l'arrivée,
   * ou le meilleur chemin partiel si le budget est épuisé.
   */
  find(sx: number, sy: number, tx: number, ty: number, budget: number): number[] | null {
    if (sx < 0 || sy < 0 || sx >= N || sy >= N || tx < 0 || ty < 0 || tx >= N || ty >= N) return null;
    const gen = ++this.gen;
    const start = sy * N + sx;
    const goal = ty * N + tx;
    this.size = 0;
    this.g[start] = 0;
    this.stamp[start] = gen;
    this.parent[start] = -1;
    const h = (i: number) => {
      const dx = Math.abs((i % N) - tx);
      const dy = Math.abs(((i / N) | 0) - ty);
      return Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
    };
    this.push(start, h(start));
    let best = start;
    let bestH = h(start);
    let expanded = 0;
    while (this.size > 0) {
      const cur = this.pop();
      if (this.closed[cur] === gen) continue;
      this.closed[cur] = gen;
      if (cur === goal) {
        best = cur;
        break;
      }
      const hc = h(cur);
      if (hc < bestH) {
        bestH = hc;
        best = cur;
      }
      if (++expanded > budget) break;
      const cx = cur % N;
      const cy = (cur / N) | 0;
      for (let d = 0; d < 8; d++) {
        const dx = d < 3 ? -1 : d < 5 ? 0 : 1;
        const dy = d === 0 || d === 3 || d === 5 ? -1 : d === 1 || d === 6 ? 0 : 1;
        if (dx === 0 && dy === 0) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const ni = ny * N + nx;
        let c = this.cost[ni];
        if (c === Infinity && ni !== goal) continue;
        if (c === Infinity) c = 2;
        if (dx !== 0 && dy !== 0) {
          // pas de coupe de coin
          if (this.cost[cy * N + nx] === Infinity || this.cost[ny * N + cx] === Infinity) continue;
          c *= 1.414;
        }
        const ng = this.g[cur] + c;
        if (this.stamp[ni] === gen && ng >= this.g[ni]) continue;
        this.stamp[ni] = gen;
        this.g[ni] = ng;
        this.parent[ni] = cur;
        this.push(ni, ng + h(ni) * 1.1);
      }
    }
    if (best === start) return [];
    const path: number[] = [];
    let k = best;
    while (k !== start && k >= 0) {
      path.push(k);
      k = this.parent[k];
    }
    path.reverse();
    return path;
  }
}
