// HUD en pixels (dans la scène basse résolution) : barres, emplacements, mini-carte, bandeaux, fil des éliminations,
// tableau des Tributs (Tab), carte (M), portraits des tombés à la nuit, compte à rebours des piédestaux.
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { CONFIG, MAP_TILES, TILE, DISTRICT_COLORS } from '@shared/config';
import { O, OBJECT } from '@shared/tiles';
import { I, ITEMS, QUIVER_MAX } from '@shared/items';
import { zoneAt } from '@shared/sim/world';
import { textTexture, wrap } from '../gfx/font';
import { canvasTexture, makeCanvas, px, shade } from '../gfx/pixel';
import { GROUND_MINI } from '../gfx/tiles';
import { weaponIcon } from '../gfx/skins';
import { itemAtlas } from '../gfx/items';
import { portraitCanvas } from '../gfx/character';
import { fr, fmtTime } from '../i18n/fr';
import { sampleAt, type ClientState } from './state';

const INK = 0x140d1c;
const GOLD = 0xf2c14e;
const TXT = 0xf4efe6;
const MUTED = 0xa89cc0;
const MINI = 72;

interface Banner {
  s: Sprite;
  t: number;
  dur: number;
}
interface Feed {
  c: Container;
  t: number;
}

function label(str: string, color = TXT, scale = 1) {
  const s = new Sprite(textTexture(str, color, { outline: INK, scale }));
  return s;
}

export class Hud {
  root = new Container();
  private g = new Graphics();
  private texts = new Container();
  private slots = new Container();
  private slotIcons: Sprite[] = [];
  private slotCounts: Sprite[] = [];
  private mini = new Container();
  private miniMap: Sprite;
  private miniG = new Graphics();
  private miniCanvas: HTMLCanvasElement;
  private banners: Banner[] = [];
  private bannerL = new Container();
  private feed: Feed[] = [];
  private feedL = new Container();
  private announceS: Container | null = null;
  private announceT = 0;
  private board = new Container();
  private bigMap = new Container();
  private bigMapS: Sprite;
  private bigG = new Graphics();
  private fallen = new Container();
  private fallenT = 0;
  private center = new Container();
  private portraits = new Map<number, Texture>();
  showBoard = false;
  showMap = false;
  w = 480;
  h = 270;
  private time = 0;
  private lastHp = 100;
  private hpGhost = 100;

  constructor(private st: ClientState) {
    this.miniCanvas = this.renderMapCanvas();
    const tex = canvasTexture(this.miniCanvas);
    this.miniMap = new Sprite(tex);
    this.miniMap.width = MINI;
    this.miniMap.height = MINI;
    const mask = new Graphics().rect(0, 0, MINI, MINI).fill(0xffffff);
    this.mini.addChild(this.miniMap, this.miniG, mask);
    this.miniG.mask = mask;
    this.bigMapS = new Sprite(tex);
    this.bigMap.addChild(this.bigMapS, this.bigG);
    for (let i = 0; i < 4; i++) {
      const ic = new Sprite();
      const cn = new Sprite();
      this.slotIcons.push(ic);
      this.slotCounts.push(cn);
      this.slots.addChild(ic, cn);
    }
    this.root.addChild(this.g, this.slots, this.mini, this.texts, this.feedL, this.center, this.bannerL, this.fallen, this.bigMap, this.board);
    this.board.visible = false;
    this.bigMap.visible = false;
  }

  /** Partie de la grille montrée sur les cartes (petite arène : recadrée autour du disque jouable). */
  private get view() {
    const m = this.st.map;
    const n = m.arena === 'large' ? MAP_TILES : Math.min(MAP_TILES, 2 * (m.radius + 4));
    return { o: (MAP_TILES - n) / 2, n };
  }

  /** Carte : 1 px par tuile, décor solide assombri. */
  renderMapCanvas() {
    const m = this.st.map;
    const { o, n } = this.view;
    const [c, ctx] = makeCanvas(n, n);
    const img = ctx.createImageData(n, n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = (y + o) * MAP_TILES + x + o;
        const p = y * n + x;
        let col = GROUND_MINI[m.ground[i] as keyof typeof GROUND_MINI] ?? 0x808080;
        const ob = m.obj[i];
        if (ob !== O.NONE && OBJECT[ob].solid) col = shade(col, -0.3);
        if (ob === O.HORN) col = 0xf2c14e;
        img.data[p * 4] = (col >> 16) & 255;
        img.data[p * 4 + 1] = (col >> 8) & 255;
        img.data[p * 4 + 2] = col & 255;
        img.data[p * 4 + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    for (const b of m.buildings) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) px(ctx, x - o, y - o, 0x7a3a2a);
    return c;
  }

  private portrait(id: number): Texture {
    let t = this.portraits.get(id);
    if (!t) {
      const r = this.st.roster[id];
      t = canvasTexture(portraitCanvas(r.appearance, r.district, 1));
      this.portraits.set(id, t);
    }
    return t;
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
  }

  banner(text: string, color = GOLD, dur = 2.5, scale = 2) {
    for (const b of this.banners) b.t = Math.max(b.t, b.dur - 0.3);
    const s = label(text, color, scale);
    s.anchor.set(0.5);
    this.bannerL.addChild(s);
    this.banners.push({ s, t: 0, dur });
  }

  announce(text: string) {
    this.announceS?.destroy({ children: true });
    // largeur libre entre les barres (gauche) et la mini-carte (droite)
    const side = Math.max(112, MINI + 14);
    const maxW = Math.max(160, this.w - side * 2);
    const lines = wrap(text, maxW);
    const c = new Container();
    lines.forEach((l, i) => {
      const s = label(l, 0xfff0b0);
      s.anchor.set(0.5, 0);
      s.y = i * 11;
      c.addChild(s);
    });
    this.announceS = c;
    this.root.addChild(c);
    this.announceT = 4 + lines.length * 1.5;
  }

  killFeed(victim: number, killer: number, cause: string) {
    const c = new Container();
    const vr = this.st.roster[victim];
    const parts: Sprite[] = [];
    if (killer >= 0 && this.st.roster[killer]) {
      const kr = this.st.roster[killer];
      parts.push(label(kr.name, shade(DISTRICT_COLORS[kr.district], 0.3)));
      parts.push(label(' > ', 0xe05a4a));
    } else if (killer === -9) {
      parts.push(label('? > ', MUTED));
    }
    parts.push(label(vr?.name ?? '?', shade(DISTRICT_COLORS[vr?.district ?? 0], 0.3)));
    if (killer < 0 && killer !== -9) parts.push(label(' — ' + (fr.causes[cause] ?? fr.causes.unknown), MUTED));
    let x = 0;
    for (const p of parts) {
      p.x = x;
      x += p.width - 2;
      c.addChild(p);
    }
    const bg = new Graphics().rect(-3, -1, x + 5, 12).fill({ color: 0x0a0414, alpha: 0.6 });
    c.addChildAt(bg, 0);
    this.feedL.addChild(c);
    this.feed.unshift({ c, t: 0 });
    if (this.feed.length > 5) this.feed.pop()!.c.destroy({ children: true });
  }

  nightfall(fallen: number[]) {
    this.fallen.removeChildren().forEach((c) => c.destroy());
    const t = label(fr.hud.night, 0xb8c8ff, 2);
    t.anchor.set(0.5, 0);
    this.fallen.addChild(t);
    if (fallen.length) {
      const sub = label(fr.hud.fallen, MUTED);
      sub.anchor.set(0.5, 0);
      sub.y = 28;
      this.fallen.addChild(sub);
      const per = Math.min(fallen.length, 6);
      fallen.forEach((id, i) => {
        const r = this.st.roster[id];
        if (!r) return;
        const col = i % per;
        const row = Math.floor(i / per);
        const x = (col - (per - 1) / 2) * 40;
        const fr2 = new Graphics().rect(x - 13, 42 + row * 44, 26, 26).fill(INK).rect(x - 12, 43 + row * 44, 24, 24).fill(0x2b2140);
        const p = new Sprite(this.portrait(id));
        p.anchor.set(0.5, 0);
        p.scale.set(1.25);
        p.position.set(x, 45 + row * 44);
        p.tint = 0xb0a8c0;
        const d = label(`D${r.district + 1}`, shade(DISTRICT_COLORS[r.district], 0.3));
        d.anchor.set(0.5, 0);
        d.position.set(x, 70 + row * 44);
        this.fallen.addChild(fr2, p, d);
      });
    }
    this.fallenT = 7;
  }

  update(dt: number, opts: { prompt: string | null; sponsor?: string | null }) {
    this.time += dt;
    const st = this.st;
    const s = st.snap;
    const g = this.g;
    g.clear();
    this.texts.removeChildren().forEach((c) => c.destroy());
    if (!s) return;
    const W = this.w;
    const H = this.h;
    const me = s.me;
    const spect = st.spectating;
    const pt = s.time - CONFIG.match.pedestalTime;

    // --- barres (en haut à gauche) ---------------------------------------------
    if (!spect || s.follow !== st.you) {
      /* en spectateur on affiche les barres du Tribut suivi (données privées du suivi) */
    }
    {
      const x = 6;
      let y = 6;
      const bw = 92;
      if (me.hp < this.lastHp) this.hpGhost = Math.max(this.hpGhost, this.lastHp);
      this.lastHp = me.hp;
      this.hpGhost = Math.max(me.hp, this.hpGhost - dt * 30);
      const bar = (v: number, max: number, col: number, hgt: number, ghost?: number) => {
        g.rect(x, y, bw + 4, hgt + 4).fill(INK);
        g.rect(x + 1, y + 1, bw + 2, hgt + 2).fill(0x2b2140);
        g.rect(x + 2, y + 2, bw, hgt).fill(0x120a1a);
        if (ghost !== undefined) g.rect(x + 2, y + 2, Math.round((bw * ghost) / max), hgt).fill(0xfff0b0);
        const ww = Math.round((bw * Math.max(0, v)) / max);
        g.rect(x + 2, y + 2, ww, hgt).fill(col);
        g.rect(x + 2, y + 2, ww, 1).fill({ color: 0xffffff, alpha: 0.35 });
      };
      const low = me.hp <= 25 && Math.floor(this.time * 4) % 2 === 0;
      bar(me.hp, 100, low ? 0xff8070 : 0xd94141, 6, this.hpGhost);
      const hpT = label(`${Math.ceil(me.hp)}`, TXT);
      hpT.position.set(x + bw + 8, y - 2);
      this.texts.addChild(hpT);
      if (me.armor > 0) {
        g.rect(x + 2, y + 8, Math.round((bw * me.armor) / 100), 2).fill(0x7ab0e8);
      }
      y += 12;
      // endurance
      g.rect(x + 2, y, bw, 2).fill(0x120a1a);
      g.rect(x + 2, y, Math.round((bw * me.stamina) / CONFIG.tribute.staminaMax), 2).fill(me.staminaDelay > 0 ? 0xb08a3a : 0xf2e070);
      y += 5;
      if (!st.arcade) {
        bar(me.energy, 100, me.energy < 20 && Math.floor(this.time * 3) % 2 ? 0xffc080 : 0xe8963a, 3);
        const ic = label('ÉNERGIE', 0xe8963a);
        ic.position.set(x + bw + 8, y - 3);
        this.texts.addChild(ic);
        y += 8;
        bar(me.hydration, 100, me.hydration < 20 && Math.floor(this.time * 3) % 2 ? 0x9ad8ff : 0x4a9ad8, 3);
        const ic2 = label('EAU', 0x4a9ad8);
        ic2.position.set(x + bw + 8, y - 3);
        this.texts.addChild(ic2);
        y += 8;
      }
      // statuts
      const stx: [string, number][] = [];
      if (me.status & 1) stx.push(['SAIGNE', 0xe05a4a]);
      if (me.status & 2) stx.push(['POISON', 0x8ad050]);
      if (me.status & 4) stx.push([fr.hud.stunned, 0xc8d8ff]);
      if (me.status & 8) stx.push([fr.hud.hidden, 0x6fcf5a]);
      let sx = x;
      for (const [t, c] of stx) {
        const l = label(t, c);
        l.position.set(sx, y + 2);
        this.texts.addChild(l);
        sx += l.width + 4;
      }
    }

    // --- emplacements (en bas au centre) ---------------------------------------
    {
      const at = itemAtlas();
      const n = 4;
      const sz = 22;
      const x0 = Math.round(W / 2 - (n * (sz + 2)) / 2);
      const y0 = H - sz - 6;
      for (let i = 0; i < n; i++) {
        const x = x0 + i * (sz + 2);
        const sel = i === me.slot;
        g.rect(x, y0, sz, sz).fill(sel ? GOLD : INK);
        g.rect(x + 1, y0 + 1, sz - 2, sz - 2).fill(sel ? 0x45346a : 0x1e1630);
        g.rect(x + 2, y0 + 2, sz - 4, 1).fill({ color: 0xffffff, alpha: 0.12 });
        const it = me.inv[i];
        const ic = this.slotIcons[i];
        const cn = this.slotCounts[i];
        if (it && it.id !== I.NONE) {
          ic.visible = true;
          ic.texture = it.id === I.GOURD && it.n === 0 ? at.gourdEmpty : weaponIcon(it.id, this.st.roster[this.st.you]?.skins).tex ?? Texture.EMPTY;
          ic.position.set(x + 3, y0 + 3);
          const showN = ITEMS[it.id].stack > 1 || it.id === I.GOURD;
          cn.visible = showN;
          if (showN) {
            cn.texture = textTexture(String(it.n), TXT, { outline: INK });
            cn.position.set(x + sz - cn.width, y0 + sz - 10);
          }
        } else {
          ic.visible = false;
          cn.visible = false;
        }
        const k = label(String(i + 1), sel ? GOLD : MUTED);
        k.position.set(x + 1, y0 - 9);
        this.texts.addChild(k);
      }
      // nom de l'objet tenu
      const cur = me.inv[me.slot];
      const nm = label(cur && cur.id !== I.NONE ? ITEMS[cur.id].name : 'Poings', TXT);
      nm.anchor.set(0.5, 1);
      nm.position.set(W / 2, y0 - 10);
      this.texts.addChild(nm);
      // carquois
      if (me.inv.some((it) => it.id === I.BOW)) {
        const qx = x0 + n * (sz + 2) + 4;
        const q = new Sprite(at.icons[I.ARROWS]);
        q.position.set(qx, y0 + 3);
        this.texts.addChild(q);
        const qt = label(`${me.arrows}/${QUIVER_MAX}`, me.arrows ? TXT : 0xe05a4a);
        qt.position.set(qx + 17, y0 + 6);
        this.texts.addChild(qt);
      }
      // charge de l'arc / progression d'action
      const barAt = (v: number, col: number) => {
        const bw = 30;
        const bx = Math.round(W / 2 - bw / 2);
        const by = Math.round(H / 2 + 12);
        g.rect(bx - 1, by - 1, bw + 2, 5).fill(INK);
        g.rect(bx, by, Math.round(bw * Math.min(1, v)), 3).fill(col);
      };
      if (me.action > 0 && me.actionProgress > 0) barAt(me.actionProgress, 0x6fcf5a);
      else if (me.charge >= 0) {
        const def = ITEMS[I.BOW];
        const k = Math.min(1, me.charge / (def.maxCharge ?? 1));
        barAt(k, k >= 1 ? 0xfff0b0 : GOLD);
      }
      if (opts.prompt) {
        const p = label(opts.prompt, 0xfff0b0);
        p.anchor.set(0.5, 1);
        p.position.set(W / 2, y0 - 22);
        this.texts.addChild(p);
      }
      if (me.status & 16) {
        const p = label(fr.hud.swimming, 0x8ac8f0);
        p.anchor.set(0.5, 1);
        p.position.set(W / 2, y0 - 32);
        this.texts.addChild(p);
      }
    }

    // --- mini-carte + compteurs (en haut à droite) -----------------------------
    {
      const mx = W - MINI - 6;
      const my = 6;
      g.rect(mx - 2, my - 2, MINI + 4, MINI + 4).fill(INK);
      g.rect(mx - 1, my - 1, MINI + 2, MINI + 2).fill(0xa8743a);
      this.mini.position.set(mx, my);
      this.drawMapOverlay(this.miniG, MINI / (this.view.n * TILE), pt, true);
      const rem = label(fr.hud.remaining(s.alive), TXT);
      rem.anchor.set(1, 0);
      rem.position.set(W - 6, my + MINI + 4);
      this.texts.addChild(rem);
      const tm = label(fmtTime(Math.max(0, pt)), MUTED);
      tm.anchor.set(1, 0);
      tm.position.set(W - 6, my + MINI + 15);
      this.texts.addChild(tm);
      // fil des éliminations
      let fy = my + MINI + 30;
      for (let i = 0; i < this.feed.length; i++) {
        const f = this.feed[i];
        f.t += dt;
        f.c.position.set(Math.round(W - 6 - f.c.width + 3), fy);
        f.c.alpha = Math.max(0, Math.min(1, (8 - f.t) / 1));
        fy += 13;
      }
      for (let i = this.feed.length - 1; i >= 0; i--)
        if (this.feed[i].t > 8) {
          this.feed[i].c.destroy({ children: true });
          this.feed.splice(i, 1);
        }
    }

    // --- message de zone (en haut au centre) -----------------------------------
    if (s.phase === 1 && pt >= 0) {
      const z = zoneAt(pt, this.st.map.arena);
      let msg: string | null = null;
      let col = 0x9ac0ff;
      if (z.shrinking) {
        msg = z.nextR <= 0 && z.r < 200 ? fr.hud.zoneFinal : fr.hud.zoneShrinking;
        col = 0xffb0a0;
      } else if (z.showNext) msg = fr.hud.zoneIn(Math.ceil(z.timer));
      if (msg) {
        const l = label(msg, col);
        l.anchor.set(0.5, 0);
        l.position.set(W / 2, 6);
        this.texts.addChild(l);
      }
      // hors zone
      const d = Math.hypot(me.x - st.map.cx, me.y - st.map.cy);
      if (d > z.r && !spect) {
        const l = label(fr.hud.outOfZone, Math.floor(this.time * 4) % 2 ? 0xff7060 : 0xffd0c0, 2);
        l.anchor.set(0.5, 0);
        l.position.set(W / 2, 40);
        this.texts.addChild(l);
      }
    }
    if (this.announceS) {
      const c = this.announceS;
      this.announceT -= dt;
      c.position.set(Math.round(W / 2), 18);
      c.alpha = Math.max(0, Math.min(1, this.announceT));
      if (this.announceT <= 0) {
        c.destroy({ children: true });
        this.announceS = null;
      }
    }

    // --- compte à rebours des piédestaux ---------------------------------------
    this.center.removeChildren().forEach((c) => c.destroy());
    if (s.phase === 0) {
      const left = Math.ceil(CONFIG.match.pedestalTime - s.time);
      const n = label(String(Math.max(1, left)), left <= 3 ? 0xff9070 : GOLD, 4);
      n.anchor.set(0.5);
      const k = 1 + Math.max(0, (s.time % 1) - 0.8) * 1.5;
      n.scale.set(k);
      n.position.set(W / 2, H / 2 - 50);
      const p = label(fr.hud.pedestal, TXT);
      p.anchor.set(0.5);
      p.position.set(W / 2, H / 2 - 26);
      this.center.addChild(n, p);
    }
    if (spect) {
      const fr0 = st.roster[s.follow];
      const l = label(fr.hud.spectating(fr0?.name ?? '?'), 0xc8d8ff);
      l.anchor.set(0.5, 0);
      l.position.set(W / 2, H - 80);
      const hint = label(st.mode === 'solo' ? fr.hud.spectateHintSolo : fr.hud.spectateHint, MUTED);
      hint.anchor.set(0.5, 0);
      hint.position.set(W / 2, H - 69);
      this.center.addChild(l, hint);
      if (opts.sponsor) {
        const sp = label(opts.sponsor, Math.floor(this.time * 2) % 2 ? 0xffe070 : 0xfff0b0);
        sp.anchor.set(0.5, 0);
        sp.position.set(W / 2, H - 91);
        this.center.addChild(sp);
      }
    }

    // --- bandeaux ----------------------------------------------------------------
    for (let i = this.banners.length - 1; i >= 0; i--) {
      const b = this.banners[i];
      b.t += dt;
      const k = b.t / b.dur;
      b.s.position.set(Math.round(W / 2), Math.round(H / 2 - 60));
      b.s.alpha = k < 0.1 ? k / 0.1 : k > 0.8 ? Math.max(0, (1 - k) / 0.2) : 1;
      const sc = k < 0.1 ? 1.4 - k * 4 : 1;
      b.s.scale.set(sc);
      if (b.t >= b.dur) {
        b.s.destroy();
        this.banners.splice(i, 1);
      }
    }
    // --- tombés de la nuit -------------------------------------------------------
    if (this.fallenT > 0) {
      this.fallenT -= dt;
      this.fallen.visible = true;
      this.fallen.position.set(Math.round(W / 2), Math.round(H * 0.18));
      this.fallen.alpha = Math.min(1, this.fallenT, (7 - this.fallenT) * 2);
    } else this.fallen.visible = false;

    // --- carte (M) ---------------------------------------------------------------
    this.bigMap.visible = this.showMap;
    if (this.showMap) {
      const size = Math.min(W - 40, H - 40, 320);
      const x = Math.round(W / 2 - size / 2);
      const y = Math.round(H / 2 - size / 2);
      this.bigMap.position.set(x, y);
      this.bigMapS.width = size;
      this.bigMapS.height = size;
      g.rect(x - 4, y - 16, size + 8, size + 20).fill({ color: INK, alpha: 0.9 });
      const t = label(fr.hud.map, GOLD);
      t.anchor.set(0.5, 0);
      t.position.set(W / 2, y - 14);
      this.texts.addChild(t);
      this.drawMapOverlay(this.bigG, size / (this.view.n * TILE), pt, false);
    }

    // --- tableau des Tributs (Tab) ----------------------------------------------
    this.board.visible = this.showBoard;
    if (this.showBoard) this.drawBoard();
  }

  private drawMapOverlay(g: Graphics, k: number, pt: number, mini: boolean) {
    g.clear();
    const st = this.st;
    const s = st.snap!;
    const off = this.view.o * TILE;
    const cx = st.map.cx - off;
    const cy = st.map.cy - off;
    if (pt >= 0) {
      const z = zoneAt(pt, this.st.map.arena);
      if (z.r > 0) g.circle(cx * k, cy * k, z.r * k).stroke({ width: 1, color: 0x9ac0ff });
      if (z.showNext && z.nextR > 0) g.circle(cx * k, cy * k, z.nextR * k).stroke({ width: 1, color: 0xffffff, alpha: 0.9 });
    }
    // colis / festin
    for (const p of s.parachutes) g.rect(Math.round((p.x - off) * k) - 1, Math.round((p.y - off) * k) - 1, 3, 3).fill(0xffe070);
    // Tributs visibles
    const rt = st.renderTime();
    for (const [id, tr] of st.tributes) {
      if (!st.visible(tr) || st.dead.has(id) || id === s.follow) continue;
      const sm = sampleAt(tr.hist, rt);
      if (!sm) continue;
      g.rect(Math.round((sm.x - off) * k) - 1, Math.round((sm.y - off) * k) - 1, 2, 2).fill(0xe05a4a);
    }
    // soi
    const blink = Math.floor(this.time * 3) % 2 === 0 || !mini;
    const sx = Math.round((s.me.x - off) * k);
    const sy = Math.round((s.me.y - off) * k);
    if (blink) {
      g.rect(sx - 1, sy - 1, 3, 3).fill(0xffffff);
      g.rect(sx, sy, 1, 1).fill(DISTRICT_COLORS[st.roster[s.follow]?.district ?? 0]);
    }
  }

  private drawBoard() {
    const b = this.board;
    b.removeChildren().forEach((c) => c.destroy());
    const st = this.st;
    const W = this.w;
    const H = this.h;
    const cols = 2;
    const rowH = 20;
    const colW = 150;
    const bw = cols * colW + 16;
    const bh = Math.ceil(st.roster.length / cols) * rowH + 30;
    const x0 = Math.round(W / 2 - bw / 2);
    const y0 = Math.round(H / 2 - bh / 2);
    const bg = new Graphics()
      .rect(x0 - 2, y0 - 2, bw + 4, bh + 4)
      .fill(INK)
      .rect(x0, y0, bw, bh)
      .fill({ color: 0x1e1630, alpha: 0.96 })
      .rect(x0, y0, bw, 1)
      .fill(GOLD);
    b.addChild(bg);
    const t = label(fr.hud.board, GOLD);
    t.anchor.set(0.5, 0);
    t.position.set(W / 2, y0 + 5);
    b.addChild(t);
    const kills = new Map<number, number>();
    for (const k of st.killers.values()) if (k >= 0) kills.set(k, (kills.get(k) ?? 0) + 1);
    const sorted = [...st.roster].sort((a, b2) => a.district - b2.district);
    sorted.forEach((r, i) => {
      const cx = x0 + 8 + (i % cols) * colW;
      const cy = y0 + 20 + Math.floor(i / cols) * rowH;
      const dead = st.dead.has(r.id);
      const p = new Sprite(this.portrait(r.id));
      p.position.set(cx, cy);
      if (dead) p.tint = 0x505060;
      b.addChild(p);
      const color = dead ? 0x6a6280 : r.id === st.you ? GOLD : TXT;
      const n = label(`D${r.district + 1} ${r.name}`, color);
      n.position.set(cx + 19, cy);
      b.addChild(n);
      const tag = dead ? fr.hud.dead : r.id === st.you ? fr.hud.you : r.isBot ? fr.hud.bot : fr.hud.alive;
      const info = label(`${tag}${kills.get(r.id) ? ' · ' + kills.get(r.id) + ' élim.' : ''}`, dead ? 0x8a5050 : MUTED);
      info.position.set(cx + 19, cy + 9);
      b.addChild(info);
      if (dead) b.addChild(new Graphics().rect(cx + 19, cy + 5, n.width, 1).fill(0xe05a4a));
    });
  }

  destroy() {
    this.root.destroy({ children: true });
    for (const t of this.portraits.values()) t.destroy(true);
  }
}
