import { describe, expect, it } from 'vitest';
import {
  progress, recordMatch, levelOf, xpForLevel, isUnlocked, exportCode, importCode, allowedAppearance, equippedSkins,
} from '../client/progress';
import { I } from '@shared/items';

describe('progression du compte', () => {
  it('niveaux : 100 XP de plus à chaque niveau', () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(100);
    expect(xpForLevel(3)).toBe(300);
    expect(levelOf(299)).toBe(2);
    expect(levelOf(300)).toBe(3);
  });
  it('débloque au fil des parties ; une victoire à 2 Tributs ne compte pas', () => {
    expect(isUnlocked('skin', 5)).toBe(false); // Doré : 3 victoires
    expect(allowedAppearance({ hair: 7, hairColor: 7, skin: 2, eyes: 1, outfit: 5, accessory: 7 }).outfit).toBeLessThan(2);
    const small = recordMatch({ placement: 1, kills: 1, tributes: 2, difficulty: 'normal' });
    expect(small.countedWin).toBe(false);
    for (let i = 0; i < 3; i++) recordMatch({ placement: 1, kills: 3, tributes: 12, difficulty: 'hard' });
    expect(progress.wins).toBe(3);
    expect(isUnlocked('skin', 5)).toBe(true);
    progress.skins[I.AXE] = 5;
    expect(equippedSkins()[I.AXE]).toBe(5);
    expect(equippedSkins()[I.BOW]).toBe(0);
  });
  it('code de sauvegarde : aller-retour et rejet des codes abîmés', () => {
    const code = exportCode();
    const xp = progress.xp;
    progress.xp = 0;
    expect(importCode(code)).toBe(true);
    expect(progress.xp).toBe(xp);
    expect(importCode(code.slice(0, -2) + 'zz')).toBe(false);
    expect(importCode('n’importe quoi')).toBe(false);
  });
});
