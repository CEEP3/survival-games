// Inventaire : 4 emplacements + carquois dédié.
import { I, ITEMS, QUIVER_MAX, INVENTORY_SLOTS } from '../items';
import type { Slot } from './types';

export interface Holder {
  inv: Slot[];
  slot: number;
  arrows: number;
}

export function emptyInventory(): Slot[] {
  return Array.from({ length: INVENTORY_SLOTS }, () => ({ id: I.NONE, n: 0 }));
}

export function hasBow(h: Holder): boolean {
  return h.inv.some((s) => s.id === I.BOW);
}

export function heldItem(h: Holder): I {
  const s = h.inv[h.slot];
  return s && s.id !== I.NONE ? s.id : I.FISTS;
}

export interface AddResult {
  taken: number;
  swapped: Slot | null; // objet lâché pour faire de la place
}

/**
 * Ajoute un objet. `allowSwap` : si l'inventaire est plein, échange avec l'emplacement courant.
 * Les flèches vont dans le carquois uniquement si l'on possède un arc.
 */
export function addItem(h: Holder, id: I, n: number, allowSwap: boolean): AddResult {
  if (id === I.ARROWS) {
    if (!hasBow(h)) return { taken: 0, swapped: null };
    const take = Math.min(n, QUIVER_MAX - h.arrows);
    h.arrows += take;
    return { taken: take, swapped: null };
  }
  const def = ITEMS[id];
  if (!def) return { taken: 0, swapped: null };
  let left = n;
  if (def.stack > 1) {
    for (const s of h.inv) {
      if (s.id === id && s.n < def.stack) {
        const t = Math.min(left, def.stack - s.n);
        s.n += t;
        left -= t;
        if (left <= 0) return { taken: n, swapped: null };
      }
    }
  }
  for (const s of h.inv) {
    if (s.id === I.NONE) {
      s.id = id;
      if (def.stack > 1) {
        s.n = Math.min(left, def.stack);
        left -= s.n;
      } else {
        s.n = id === I.GOURD ? Math.min(1, n) : 1;
        left = 0;
      }
      if (left <= 0) return { taken: n, swapped: null };
    }
  }
  if (left === n && allowSwap) {
    const cur = h.inv[h.slot];
    const swapped: Slot = { id: cur.id, n: cur.n };
    cur.id = id;
    cur.n = def.stack > 1 ? Math.min(n, def.stack) : id === I.GOURD ? Math.min(1, n) : 1;
    return { taken: def.stack > 1 ? cur.n : n, swapped };
  }
  return { taken: n - left, swapped: null };
}

/** Retire `n` unités de l'emplacement donné. */
export function consumeSlot(h: Holder, slot: number, n = 1) {
  const s = h.inv[slot];
  if (!s || s.id === I.NONE) return;
  s.n -= n;
  if (s.n <= 0) {
    s.id = I.NONE;
    s.n = 0;
  }
}

/** Lâche l'emplacement courant (renvoie ce qui est lâché). */
export function dropSlot(h: Holder, slot: number): Slot | null {
  const s = h.inv[slot];
  if (!s || s.id === I.NONE) return null;
  const out = { id: s.id, n: s.n };
  s.id = I.NONE;
  s.n = 0;
  return out;
}

export function countItem(h: Holder, id: I): number {
  let c = 0;
  for (const s of h.inv) if (s.id === id) c += s.n;
  return c;
}

export function findSlot(h: Holder, id: I): number {
  return h.inv.findIndex((s) => s.id === id && (id !== I.GOURD || s.n > 0));
}
