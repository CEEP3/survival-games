// Icône d'arme avec le skin choisi par un joueur.
import type { Texture } from 'pixi.js';
import { skinnedIcon } from './items';
import { SKINS } from '../progress';

export function weaponIcon(id: number, skins: number[] | undefined): { tex: Texture; url: string } {
  const s = skins?.[id] ?? 0;
  return skinnedIcon(id, s, SKINS[s]);
}

export function skinIcon(id: number, skin: number): { tex: Texture; url: string } {
  return skinnedIcon(id, skin, SKINS[skin]);
}
