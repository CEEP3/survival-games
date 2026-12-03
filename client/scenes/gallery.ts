// Galerie de débogage du pixel art (ouvrir avec ?gallery).
import { Application, Container, Sprite, Texture } from 'pixi.js';
import { tributeSheet, FRAMES } from '../gfx/character';
import { itemAtlas } from '../gfx/items';
import { groundSheet, VARIANTS } from '../gfx/tiles';
import { objectSprite, chestSprite, effects } from '../gfx/sprites';
import { textTexture } from '../gfx/font';
import { canvasTexture, subTexture } from '../gfx/pixel';
import { O, G } from '@shared/tiles';
import { Rng } from '@shared/rng';
import { randomAppearance } from '@shared/sim/setup';

export async function gallery() {
  const app = new Application();
  await app.init({ width: 640, height: 400, background: 0x2b2140, antialias: false });
  app.canvas.style.width = '1280px';
  app.canvas.style.height = '800px';
  document.getElementById('stage')!.appendChild(app.canvas);
  const root = new Container();
  app.stage.addChild(root);
  const add = (t: Texture, x: number, y: number) => {
    const s = new Sprite(t);
    s.position.set(x, y);
    root.addChild(s);
    return s;
  };
  add(textTexture('GALERIE : TRIBUTS, OBJETS, TUILES — ÉPÉE À L’ŒIL ÇA VA ?', 0xf2c14e, { shadow: 0x000000 }), 4, 2);
  const rng = new Rng(4);
  for (let k = 0; k < 6; k++) {
    const a = randomAppearance(rng);
    a.hair = k + (k > 3 ? 2 : 0);
    a.outfit = k;
    a.accessory = k + 1;
    const sh = tributeSheet(a, k * 2);
    for (let d = 0; d < 3; d++)
      for (let f = 0; f < FRAMES.length; f++) add(sh.frames[d][f], 4 + f * 17, 16 + (k * 3 + d) * 0 + d * 25 + (k % 2) * 76);
    if (k % 2 === 1) {
      root.children.slice(-FRAMES.length * 6).forEach((s) => (s.x += 180 * ((k - 1) / 2)));
    }
  }
  const at = itemAtlas();
  Object.values(at.icons).forEach((t, i) => add(t, 4 + i * 18, 170));
  add(at.gourdEmpty, 4 + Object.keys(at.icons).length * 18, 170);
  const gs = canvasTexture(groundSheet());
  for (let g = 0; g < G.COUNT; g++) for (let v = 0; v < VARIANTS; v++) add(subTexture(gs, v * 16, g * 16, 16, 16), 4 + g * 17, 190 + v * 17);
  let x = 4;
  for (let o = 1; o < O.COUNT; o++) {
    const s = objectSprite(o, 1);
    if (!s) continue;
    add(s.tex, x, 330 - s.tex.height);
    x += s.tex.width + 3;
  }
  add(chestSprite(3, false).tex, 4, 340);
  add(chestSprite(1, true).tex, 24, 340);
  let fx = 50;
  for (const s of Object.values(effects())) {
    add(s.tex, fx, 340);
    fx += s.tex.width + 3;
  }
}
