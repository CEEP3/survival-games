import { describe, expect, it } from 'vitest';
import { generateMap } from '@shared/map';
import { Game, ATTACKER_ENV } from '@shared/sim/game';
import { makeBotSetups, randomAppearance } from '@shared/sim/setup';
import { addItem, emptyInventory, type Holder } from '@shared/sim/inventory';
import { zoneAt, zoneTotalTime, nightAt } from '@shared/sim/world';
import { I, QUIVER_MAX } from '@shared/items';
import { CONFIG, MAP_TILES } from '@shared/config';
import { Rng } from '@shared/rng';
import { Simplex } from '@shared/noise';
import { decodeInput, decodeSnapshot, encodeInput } from '@shared/protocol';
import { MatchHost } from '@shared/host';
import { B_ATTACK, B_ATTACK_EDGE, type PlayerSetup } from '@shared/sim/types';

const human = (name = 'Testeur'): PlayerSetup => ({
  name, district: 0, appearance: randomAppearance(new Rng(1)), isBot: false,
});

function newGame(seed = 42, players?: PlayerSetup[]) {
  return new Game({ seed, arcade: false, difficulty: 'normal' }, players ?? [human('A'), human('B'), human('C')]);
}
function skipPedestal(g: Game) {
  while (g.phase === 'pedestal') g.step();
}

describe('génération procédurale', () => {
  it('même graine = même carte', () => {
    const a = generateMap(12345);
    const b = generateMap(12345);
    expect(Buffer.from(a.ground).equals(Buffer.from(b.ground))).toBe(true);
    expect(Buffer.from(a.obj).equals(Buffer.from(b.obj))).toBe(true);
    expect(a.chests).toEqual(b.chests);
    expect(a.sectorBiomes).toEqual(b.sectorBiomes);
    expect(a.pois).toEqual(b.pois);
  });
  it('graines différentes = cartes différentes', () => {
    const a = generateMap(1);
    const b = generateMap(2);
    expect(Buffer.from(a.ground).equals(Buffer.from(b.ground))).toBe(false);
  });
  it('3 à 6 biomes, 12 piédestaux, des coffres accessibles', () => {
    for (const seed of [3, 77, 999, 4242]) {
      const m = generateMap(seed);
      expect(m.sectorBiomes.length).toBeGreaterThanOrEqual(3);
      expect(m.sectorBiomes.length).toBeLessThanOrEqual(6);
      expect(m.pedestals.length).toBe(12);
      expect(m.chests.length).toBeGreaterThan(30);
      for (const ch of m.chests) {
        const i = Math.floor(ch.y / 16) * MAP_TILES + Math.floor(ch.x / 16);
        expect(m.reach[i]).toBe(1);
      }
    }
  });
  it('bruit Simplex déterministe et borné', () => {
    const n = new Simplex(9);
    const m = new Simplex(9);
    for (let i = 0; i < 200; i++) {
      const v = n.noise(i * 0.37, i * 0.11);
      expect(v).toBe(m.noise(i * 0.37, i * 0.11));
      expect(Math.abs(v)).toBeLessThanOrEqual(1.0001);
    }
  });
});

describe('tailles d’arène', () => {
  it('petite et moyenne arène : disque jouable, coffres et piédestaux dedans, zone plus courte', () => {
    for (const arena of ['small', 'medium'] as const) {
      const m = generateMap(4242, arena);
      const R = m.radius;
      const c = MAP_TILES / 2;
      for (const ch of m.chests) expect(Math.hypot(ch.x / 16 - c, ch.y / 16 - c)).toBeLessThan(R);
      for (const p of m.pedestals) expect(m.reach[Math.floor(p.y / 16) * MAP_TILES + Math.floor(p.x / 16)]).toBe(1);
      // rien d'accessible loin hors du disque
      let outside = 0;
      for (let y = 0; y < MAP_TILES; y++)
        for (let x = 0; x < MAP_TILES; x++) if (m.reach[y * MAP_TILES + x] && Math.hypot(x - c, y - c) > R + 3) outside++;
      expect(outside).toBe(0);
      expect(m.chests.length).toBeGreaterThan(10);
      expect(zoneTotalTime(arena)).toBeLessThan(zoneTotalTime('large'));
    }
  });
  it('la grande arène reste la carte d’origine', () => {
    const a = generateMap(99);
    const b = generateMap(99, 'large');
    expect(Buffer.from(a.ground).equals(Buffer.from(b.ground))).toBe(true);
    expect(a.radius).toBe(MAP_TILES / 2);
  });
});

describe('dégâts et armure', () => {
  it("l'armure absorbe les dégâts avant les PV", () => {
    const g = newGame();
    skipPedestal(g);
    const t = g.tributes[0];
    t.armor = 30;
    g.damage(t, 20, 1, 'test', {});
    expect(t.armor).toBe(10);
    expect(t.hp).toBe(100);
    g.damage(t, 25, 1, 'test', {});
    expect(t.armor).toBe(0);
    expect(t.hp).toBe(85);
  });
  it('les dégâts de la zone ignorent l’armure', () => {
    const g = newGame();
    skipPedestal(g);
    const t = g.tributes[0];
    t.armor = 50;
    g.damage(t, 10, -3, 'zone', { silent: true });
    expect(t.armor).toBe(50);
    expect(t.hp).toBe(90);
  });
  it('un coup de mêlée ne touche qu’une cible (la plus proche dans l’arc)', () => {
    const g = newGame();
    skipPedestal(g);
    const [a, b, c] = g.tributes;
    b.x = a.x + 9;
    b.y = a.y;
    c.x = a.x + 12;
    c.y = a.y + 4;
    g.setInput(a.id, { seq: 1, mx: 0, my: 0, aim: 0, buttons: B_ATTACK | B_ATTACK_EDGE, slot: 0 });
    g.step();
    expect(b.hp).toBeLessThan(100);
    expect(c.hp).toBe(100);
  });
  it('niveau Débutant : un bot inflige moins de dégâts à un humain, pas à un autre bot', () => {
    const setups = makeBotSetups(7, 3, [human('A')]);
    const g = new Game({ seed: 7, arcade: false, difficulty: 'beginner' }, setups);
    skipPedestal(g);
    const [h0, b1, b2] = g.tributes;
    expect(h0.isBot).toBe(false);
    g.damage(h0, 20, b1.id, 'test', {});
    expect(h0.hp).toBeCloseTo(100 - 20 * CONFIG.bots.difficulty.beginner.dmgVsHuman);
    g.damage(b2, 20, b1.id, 'test', {});
    expect(b2.hp).toBe(80);
  });
  it('pas de dégâts pendant les piédestaux', () => {
    const g = newGame();
    const t = g.tributes[0];
    g.damage(t, 50, 1, 'test', {});
    expect(t.hp).toBe(100);
  });
  it('la mort fait tomber tout l’inventaire et compte l’élimination', () => {
    const g = newGame();
    skipPedestal(g);
    const [a, b] = g.tributes;
    addItem(b, I.SPEAR, 1, false);
    addItem(b, I.BOW, 1, false);
    b.arrows = 4;
    const before = g.items.length;
    g.damage(b, 200, a.id, 'test', {});
    g.step();
    expect(b.alive).toBe(false);
    expect(a.kills).toBe(1);
    expect(g.items.length).toBeGreaterThanOrEqual(before + 3);
    expect(b.inv.every((s) => s.id === I.NONE)).toBe(true);
  });
});

describe('inventaire et carquois', () => {
  const holder = (): Holder => ({ inv: emptyInventory(), slot: 0, arrows: 0 });
  it('flèches ramassées uniquement avec un arc', () => {
    const h = holder();
    expect(addItem(h, I.ARROWS, 5, false).taken).toBe(0);
    expect(h.arrows).toBe(0);
    addItem(h, I.BOW, 1, false);
    expect(addItem(h, I.ARROWS, 5, false).taken).toBe(5);
    expect(h.arrows).toBe(5);
  });
  it('carquois limité à 10 flèches', () => {
    const h = holder();
    addItem(h, I.BOW, 1, false);
    addItem(h, I.ARROWS, 8, false);
    const r = addItem(h, I.ARROWS, 8, false);
    expect(r.taken).toBe(2);
    expect(h.arrows).toBe(QUIVER_MAX);
  });
  it('dagues empilables par 3', () => {
    const h = holder();
    for (let i = 0; i < 4; i++) addItem(h, I.DAGGER, 1, false);
    expect(h.inv[0]).toEqual({ id: I.DAGGER, n: 3 });
    expect(h.inv[1]).toEqual({ id: I.DAGGER, n: 1 });
  });
  it('4 emplacements ; inventaire plein → échange avec l’emplacement courant', () => {
    const h = holder();
    for (const it of [I.SPEAR, I.AXE, I.MACHETE, I.MEDKIT]) addItem(h, it, 1, false);
    expect(addItem(h, I.VEST, 1, false).taken).toBe(0);
    h.slot = 2;
    const r = addItem(h, I.VEST, 1, true);
    expect(r.taken).toBe(1);
    expect(r.swapped).toEqual({ id: I.MACHETE, n: 1 });
    expect(h.inv[2].id).toBe(I.VEST);
  });
  it('ramassage automatique des flèches au sol avec un arc', () => {
    const g = newGame();
    skipPedestal(g);
    const t = g.tributes[0];
    g.spawnItem(I.ARROWS, 3, t.x, t.y);
    g.step();
    expect(t.arrows).toBe(0);
    addItem(t, I.BOW, 1, false);
    g.step();
    expect(t.arrows).toBe(3);
  });
});

describe('zone', () => {
  it('se resserre par paliers vers la Corne jusqu’à 0', () => {
    let prev = Infinity;
    for (let t = 0; t <= zoneTotalTime() + 5; t += 5) {
      const z = zoneAt(t);
      expect(z.r).toBeLessThanOrEqual(prev + 1e-6);
      prev = z.r;
    }
    expect(zoneAt(zoneTotalTime() + 1).r).toBe(0);
    expect(zoneAt(0).r).toBe(CONFIG.zone.startRadius);
  });
  it('la prochaine limite est annoncée 20 s avant', () => {
    const w = CONFIG.zone.phases[0].wait;
    expect(zoneAt(w - 25).showNext).toBe(false);
    expect(zoneAt(w - 19).showNext).toBe(true);
  });
  it('dégâts croissants à chaque palier', () => {
    const dps = CONFIG.zone.phases.map((p) => p.dps);
    for (let i = 1; i < dps.length; i++) expect(dps[i]).toBeGreaterThan(dps[i - 1]);
  });
  it('durée de partie entre 6 et 10 minutes au maximum', () => {
    const total = (zoneTotalTime() + CONFIG.match.pedestalTime) / 60;
    expect(total).toBeGreaterThan(6);
    expect(total).toBeLessThan(10);
  });
  it('alternance jour/nuit : 3 min de jour, 1 min 30 de nuit', () => {
    expect(nightAt(100).night).toBe(false);
    expect(nightAt(200).night).toBe(true);
    expect(nightAt(275).night).toBe(false);
  });
});

describe('victoire', () => {
  it('dernier survivant = vainqueur', () => {
    const g = newGame();
    skipPedestal(g);
    const [a, b, c] = g.tributes;
    g.damage(b, 500, a.id, 't', {});
    g.step();
    expect(g.phase).toBe('play');
    g.damage(c, 500, a.id, 't', {});
    g.step();
    expect(g.phase).toBe('ended');
    expect(g.winner).toBe(a.id);
  });
  it('morts simultanées : exactement un vainqueur', () => {
    const g = newGame();
    skipPedestal(g);
    const [a, b, c] = g.tributes;
    g.damage(a, 150, ATTACKER_ENV, 't', {});
    g.damage(b, 120, ATTACKER_ENV, 't', {});
    g.damage(c, 130, ATTACKER_ENV, 't', {});
    g.step();
    expect(g.phase).toBe('ended');
    expect(g.aliveCount()).toBe(1);
    expect(g.winner).toBe(b.id);
  });
  it('partie de bots : se termine avec un vainqueur', () => {
    const g = new Game({ seed: 777, arcade: false, difficulty: 'normal' }, makeBotSetups(777, 12, []));
    let n = 0;
    while (g.phase !== 'ended' && n < 20 * 60 * 15) {
      g.step();
      g.events.length = 0;
      n++;
    }
    expect(g.phase).toBe('ended');
    expect(g.tributes.filter((t) => t.alive).length).toBe(1);
  });
});

describe('protocole', () => {
  it('entrées encodées/décodées', () => {
    const inp = { seq: 1234, mx: -1, my: 1, aim: 1.25, buttons: 0b101, slot: 2 };
    const d = decodeInput(encodeInput(inp))!;
    expect(d.seq).toBe(1234);
    expect(d.mx).toBe(-1);
    expect(d.my).toBe(1);
    expect(d.aim).toBeCloseTo(1.25, 3);
    expect(d.buttons).toBe(0b101);
    expect(d.slot).toBe(2);
  });
  it('snapshot binaire compact et lisible', () => {
    const h = new MatchHost('solo', { seed: 5, arcade: false, difficulty: 'normal' }, makeBotSetups(5, 12, [human()]));
    let last: ArrayBuffer | null = null;
    let total = 0;
    let count = 0;
    h.addClient('c', 0, (d) => {
      if (typeof d !== 'string') {
        last = d;
        total += d.byteLength;
        count++;
      }
    });
    for (let i = 0; i < 20 * 20; i++) h.step();
    const s = decodeSnapshot(last!);
    expect(s.tick).toBe(400);
    expect(s.phase).toBe(1);
    expect(s.tributes.some((t) => t.id === 0)).toBe(true);
    // < 30 Ko/s par client à 20 Hz → moyenne < 1500 octets par snapshot
    expect(total / count).toBeLessThan(1500);
  });
});

describe('jetons de sponsor', () => {
  it('un spectateur envoie un seul colis ; un Tribut vivant ne peut pas', () => {
    const setups = makeBotSetups(7, 12, [human('Spectateur')]);
    const host = new MatchHost('solo', { seed: 7, arcade: false, difficulty: 'normal' }, setups);
    host.addClient('c', 0, () => {});
    while (host.game.phase === 'pedestal') host.step();
    const target = host.game.tributes.find((t) => t.id !== 0 && t.alive)!;
    expect(host.onSponsor('c', target.id)).toBe(false); // encore en vie
    host.game.damage(host.game.tributes[0], 500, -1, 'test', {});
    host.step();
    expect(host.game.tributes[0].alive).toBe(false);
    const before = host.game.parachutes.length;
    expect(host.onSponsor('c', target.id)).toBe(true);
    expect(host.game.parachutes.length).toBe(before + 1);
    expect(host.onSponsor('c', target.id)).toBe(false); // plus de jeton
  });
});
