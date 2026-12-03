// Session de jeu : relie transport, état client, rendu, HUD, entrées et audio.
import { Container } from 'pixi.js';
import type { Scene } from '../app';
import { pixelApp } from '../app';
import type { Transport } from '../net/transport';
import { WsTransport } from '../net/transport';
import { CONFIG, DT, MAP_TILES, TILE, DISTRICT_COLORS } from '@shared/config';
import { GROUND, Biome } from '@shared/tiles';
import { I, ITEMS } from '@shared/items';
import { nearFreshWater } from '@shared/map';
import { nightAt } from '@shared/sim/world';
import type { GameEvent } from '@shared/sim/types';
import { decodeSnapshot, encodeInput, type ServerMsg, type StatLine } from '@shared/protocol';
import { ClientState, sampleAt } from './state';
import { WorldRenderer } from './render';
import { Hud } from './hud';
import { InputState } from './input';
import { TouchControls, isTouchDevice } from './touch';
import { sfx, music, type SfxName } from '../audio/synth';
import { fr, fmtTime } from '../i18n/fr';
import { h, openModal, closeModal, btn, toast, pixText } from '../ui/dom';
import { css, shade } from '../gfx/pixel';
import { prefs } from '../settings';
import { recordLocal } from '../ui/leaderboard';
import { recordMatch, type MatchReward } from '../progress';
import { rewardSummary, rewardLabel } from '../ui/rewards';

type StartMsg = Extract<ServerMsg, { t: 'start' }>;

export class GameSession implements Scene {
  root = new Container();
  private st: ClientState;
  private world: WorldRenderer;
  private hud: Hud;
  private input = new InputState();
  private acc = 0;
  private stepT = 0;
  private alpha = 0;
  private pauseModal: HTMLElement | null = null;
  private recapShown = false;
  private chatBox: HTMLElement;
  private chatInput: HTMLInputElement | null = null;
  private dom: HTMLElement;
  private lastNight = false;
  private lastCountdown = -1;
  private ended = false;
  private destroyed = false;
  private recap: { winner: number; stats: StatLine[] } | null = null;
  private tokens = CONFIG.match.sponsorTokens;
  private touch: TouchControls | null = null;
  private wasSpect = false;

  constructor(
    private t: Transport,
    start: StartMsg,
    private cb: { onExit: () => void; onReplay: () => void },
  ) {
    this.st = new ClientState(start);
    this.difficulty = start.difficulty;
    this.world = new WorldRenderer(this.st);
    this.hud = new Hud(this.st);
    this.root.addChild(this.world.root, this.hud.root);
    this.dom = h('div', { class: 'game-dom' });
    this.chatBox = h('div', { class: 'chat-overlay' });
    this.dom.append(this.chatBox);
    document.getElementById('ui')!.append(this.dom);

    t.onBinary = (buf) => this.onSnapshot(buf);
    t.onJson = (msg) => this.onJson(msg);
    t.onClose = () => this.onClose();
    if (t instanceof WsTransport) t.onReconnect = () => toast('Reconnecté !');

    this.input.attach(pixelApp.app.canvas);
    this.input.onKey = (code, e) => this.onKey(code, e);
    if (isTouchDevice()) {
      this.touch = new TouchControls(this.input, {
        pause: () => this.togglePause(),
        map: () => (this.hud.showMap = !this.hud.showMap),
        board: (on) => (this.hud.showBoard = on),
        prev: () => this.cycleSpectate(-1),
        next: () => this.cycleSpectate(1),
        sponsor: () => this.sponsor(),
      });
      this.dom.append(this.touch.el);
    }
    music.play('game');
    if ((window as any).__debug) (window as any).__game = this;
  }

  // ---------------------------------------------------------------------------
  //  Réseau
  // ---------------------------------------------------------------------------
  private onSnapshot(buf: ArrayBuffer) {
    if (this.destroyed) return;
    let s;
    try {
      s = decodeSnapshot(buf);
    } catch (e) {
      console.warn('snapshot invalide', e);
      return;
    }
    this.st.applySnapshot(s);
    for (const e of s.events) this.onEvent(e);
  }

  private onJson(msg: ServerMsg) {
    if (msg.t === 'chat') this.chatLine(msg.from, msg.text, msg.channel);
    else if (msg.t === 'recap') {
      this.recap = msg;
      setTimeout(() => this.showRecap(), 400);
    } else if (msg.t === 'start') {
      // reprise après reconnexion : on resynchronise le décor
      for (const id of msg.opened) this.st.chestOpen[id] = 1;
      for (const [tx, ty, o] of msg.objs) {
        this.st.map.obj[ty * MAP_TILES + tx] = o;
        this.st.objDirty.push(ty * MAP_TILES + tx);
      }
    } else if (msg.t === 'error') toast(msg.msg);
    else if (msg.t === 'left') this.exit();
  }

  private async onClose() {
    if (this.destroyed || this.recapShown) return;
    if (this.t instanceof WsTransport) {
      toast(fr.hud.reconnecting, 15000);
      const ok = await this.t.reconnect(CONFIG.tribute.disconnectGrace * 1000);
      if (!ok && !this.destroyed) {
        toast(fr.errors.disconnected);
        this.exit();
      }
    } else if (this.t.kind === 'p2p') {
      toast(fr.errors.hostLeft, 6000);
      this.exit();
    }
  }

  // ---------------------------------------------------------------------------
  //  Événements de jeu → sons, effets, HUD
  // ---------------------------------------------------------------------------
  private pan(x: number): number {
    const [sx] = this.world.toScreen(x, 0);
    return Math.max(-1, Math.min(1, (sx - this.world.w / 2) / (this.world.w / 2)));
  }
  private vol(x: number, y: number): number {
    const c = this.world.cam;
    const d = Math.hypot(x - c.x, y - c.y);
    return Math.max(0, 1 - d / 420);
  }
  private sfxAt(name: SfxName, x: number, y: number, v = 1) {
    const vol = this.vol(x, y) * v;
    if (vol > 0.03) sfx(name, this.pan(x), vol);
  }

  private onEvent(e: GameEvent) {
    const st = this.st;
    const me = st.snap?.follow ?? st.you;
    switch (e.t) {
      case 'gong':
        sfx('gong');
        this.hud.banner(fr.hud.gong, 0xfff0b0, 2.2, 3);
        this.hud.announce(fr.announce.gong);
        this.world.shake(3);
        break;
      case 'cannon': {
        sfx('cannon');
        this.world.shake(2);
        const tr = st.tributes.get(e.victim);
        const sm = tr ? sampleAt(tr.hist, st.renderTime()) : null;
        if (sm && st.visible(tr!)) this.world.corpse(e.victim, sm.x, sm.y);
        this.hud.killFeed(e.victim, e.killer, e.cause);
        if (e.killer === st.you && e.victim !== st.you) this.myKills++;
        if (e.victim === st.you) {
          const killer = st.roster[e.killer];
          this.hud.banner(killer ? `ÉLIMINÉ PAR ${killer.name.toUpperCase()}` : 'VOUS ÊTES TOMBÉ', 0xe05a4a, 4, 2);
          const place = e.left + 1;
          setTimeout(() => this.deathChoice(place), 2500);
        } else this.hud.banner(fr.hud.cannon, 0xc8c0d8, 2, 1);
        break;
      }
      case 'announce': {
        let txt = fr.announce[e.key] ?? e.key;
        if (e.params) for (const [k, v] of Object.entries(e.params)) txt = txt.replace(`{${k}}`, String(v));
        this.hud.announce(txt);
        sfx('announce');
        break;
      }
      case 'hit': {
        const self = e.target === st.you && !st.spectating;
        this.sfxAt(e.armor ? 'armor' : 'hit', e.x, e.y);
        this.world.particlesAt(e.x, e.y - 6, 6, [0xd94141, 0xa02828], 45);
        const dmg = Math.round(e.dmg);
        if (dmg > 0) this.world.damageNumber(e.x, e.y, dmg, self ? 0xff7060 : 0xfff0b0);
        if (self) {
          this.world.flash(Math.min(0.4, 0.12 + e.dmg / 60));
          this.world.shake(Math.min(5, 1 + e.dmg / 8));
        }
        break;
      }
      case 'swing': {
        const it = e.item;
        const name: SfxName = it === I.FISTS ? 'fists' : it === I.AXE ? 'axe' : it === I.SPEAR || it === I.TRIDENT ? 'spear' : 'swing';
        this.sfxAt(name, e.x, e.y, 0.8);
        break;
      }
      case 'shoot': {
        const name: SfxName = e.item === I.BOW ? 'bow' : e.item === I.SLING ? 'sling' : 'throw';
        this.sfxAt(name, e.x, e.y);
        break;
      }
      case 'obj':
        this.sfxAt('step_wood', e.tx * TILE, e.ty * TILE, 0.8);
        break;
      case 'chest':
        this.sfxAt('chest', e.x, e.y);
        break;
      case 'pickup':
        if (e.id === me) sfx('pickup', 0, 0.8);
        break;
      case 'use': {
        if (e.id !== me) break;
        const d = ITEMS[e.item];
        if (e.item === I.FOGHORN) this.sfxAt('foghorn', e.x, e.y);
        else if (e.item === I.VEST) sfx('vest');
        else if (d.energy) sfx('eat');
        else if (e.item === I.GOURD) sfx('drink');
        else sfx('heal');
        if (d.heal) this.world.particlesAt(e.x, e.y - 8, 10, [0x6fcf5a, 0xb0f090], 30, -20, 0.8);
        break;
      }
      case 'trap':
        this.sfxAt('trap', e.x, e.y);
        if (e.victim === st.you) this.world.shake(3);
        break;
      case 'dodge':
        this.sfxAt('dodge', e.x, e.y, 0.7);
        this.world.particlesAt(e.x, e.y + 4, 5, [0xc8b890, 0xffffff], 30, 40, 0.4);
        break;
      case 'drink':
        if (e.id === me) sfx('drink');
        this.world.particlesAt(e.x, e.y, 6, [0x8ac8f0, 0xd8f0fc], 25);
        break;
      case 'nightfall':
        this.hud.nightfall(e.fallen);
        sfx('announce');
        break;
      case 'zone':
        sfx('zone');
        this.hud.announce(e.phase === 0 ? fr.announce.zoneNext : fr.announce.zoneShrink);
        break;
      case 'win': {
        const r = st.roster[e.id];
        this.ended = true;
        sfx('victory');
        if (e.id === st.you) this.hud.banner(fr.end.youWin, 0xfff0b0, 5, 2);
        else if (r) this.hud.banner(fr.end.victory(r.district + 1), 0xfff0b0, 5, 2);
        break;
      }
      case 'eruption':
        this.sfxAt('eruption', e.x, e.y, 1.2);
        if (this.vol(e.x, e.y) > 0.3) this.world.shake(4);
        break;
      case 'land':
        this.sfxAt('land', e.x, e.y);
        this.world.particlesAt(e.x, e.y, 12, [0xc8b890, 0xfff0b0], 50);
        break;
    }
  }

  // ---------------------------------------------------------------------------
  //  Clavier
  // ---------------------------------------------------------------------------
  private onKey(code: string, e: KeyboardEvent): boolean {
    if (code === 'Tab') {
      this.hud.showBoard = true;
      const up = (ev: KeyboardEvent) => {
        if (ev.code === 'Tab') {
          this.hud.showBoard = false;
          window.removeEventListener('keyup', up);
        }
      };
      window.addEventListener('keyup', up);
      return true;
    }
    if (e.repeat) return false;
    if (code === 'KeyM') {
      this.hud.showMap = !this.hud.showMap;
      return true;
    }
    if (code === 'Escape') {
      if (this.chatInput) {
        this.closeChat();
        return true;
      }
      if (this.hud.showMap) {
        this.hud.showMap = false;
        return true;
      }
      if (this.recapShown) return true;
      this.togglePause();
      return true;
    }
    if (this.st.spectating) {
      if (code === 'ArrowLeft' || code === 'ArrowRight') {
        this.cycleSpectate(code === 'ArrowLeft' ? -1 : 1);
        return true;
      }
      if (code === 'KeyP') {
        this.sponsor();
        return true;
      }
      if (code === 'Enter' && this.t.kind !== 'worker') {
        this.openChat();
        return true;
      }
    }
    return false;
  }

  private deathModal: HTMLElement | null = null;
  private difficulty: StartMsg['difficulty'];
  private matchReward: MatchReward | null = null;
  private myKills = 0;

  /** Progression du compte : une seule fois par partie (fin de partie ou départ après élimination). */
  private recordProgress(placement: number, kills: number) {
    if (this.matchReward) return this.matchReward;
    this.matchReward = recordMatch({ placement, kills, tributes: this.st.roster.length, difficulty: this.difficulty });
    return this.matchReward;
  }

  /** Après l'élimination : rester spectateur ou quitter. */
  private deathChoice(place: number) {
    if (this.destroyed || this.ended || this.recapShown || this.deathModal) return;
    if (this.pauseModal) this.togglePause();
    const E = fr.end;
    const host = this.t.kind === 'p2p' && (this.t as { hosting?: boolean }).hosting;
    const body = h(
      'div',
      { class: 'menu-col' },
      h('p', { class: 'center' }, E.deadPlace(place, this.st.roster.length)),
      btn(E.stay, () => m.close()),
      h('p', { class: 'muted center', style: 'font-size:12px;margin:2px 0 10px' }, E.stayHint),
      btn(E.leave, () => {
        m.close();
        const r = this.recordProgress(place, this.myKills);
        toast(`+${r.xp} XP${r.newRewards.length ? ` · ${fr.rewards.newRewards} ${r.newRewards.map(rewardLabel).join(', ')}` : ''}`, 5000);
        this.t.sendJson({ t: 'leave' });
        this.exit();
      }),
      host ? h('p', { class: 'muted center', style: 'font-size:12px;margin-top:6px' }, E.leaveHost) : null,
    );
    const m = openModal(E.deadTitle, body, { onClose: () => (this.deathModal = null) });
    this.deathModal = m.el;
  }

  /** Dépense un jeton : un colis descend vers le Tribut suivi. */
  private sponsor() {
    const s = this.st.snap;
    if (!s || this.tokens <= 0 || s.phase !== 1 || this.st.dead.has(s.follow)) return;
    this.tokens--;
    this.t.sendJson({ t: 'sponsor', target: s.follow });
    sfx('ui');
  }

  private sponsorHint(): string | null {
    const s = this.st.snap;
    if (!s || !this.st.spectating || this.tokens <= 0 || s.phase !== 1) return null;
    const r = this.st.roster[s.follow];
    return r ? fr.hud.sponsor(r.name, this.tokens) : null;
  }

  private cycleSpectate(d: number) {
    const s = this.st.snap;
    if (!s) return;
    const alive = this.st.roster.map((r) => r.id).filter((id) => !this.st.dead.has(id));
    if (!alive.length) return;
    let i = alive.indexOf(s.follow);
    i = (i + d + alive.length) % alive.length;
    this.t.sendJson({ t: 'spectate', target: alive[i] });
    sfx('ui');
  }

  private togglePause() {
    if (this.pauseModal) {
      closeModal(this.pauseModal);
      this.pauseModal = null;
      this.input.enabled = true;
      if (this.t.kind === 'worker') this.t.sendJson({ t: 'pause', paused: false });
      return;
    }
    const solo = this.t.kind === 'worker';
    if (solo) this.t.sendJson({ t: 'pause', paused: true });
    this.input.enabled = false;
    const body = h(
      'div',
      { class: 'menu-col' },
      btn(fr.hud.resume, () => this.togglePause()),
      btn(fr.hud.quit, () => {
        if (this.st.spectating || this.ended || confirm(fr.hud.quitConfirm)) {
          this.t.sendJson({ t: 'leave' });
          this.exit();
        }
      }),
      h('p', { class: 'muted', style: 'margin-top:10px;font-size:12px' }, solo ? 'Partie en pause.' : 'La partie continue en ligne pendant ce menu.'),
    );
    const m = openModal(fr.hud.paused, body, {
      onClose: () => {
        if (this.pauseModal) {
          this.pauseModal = null;
          this.input.enabled = true;
          if (solo) this.t.sendJson({ t: 'pause', paused: false });
        }
      },
    });
    this.pauseModal = m.el;
  }

  // ---------------------------------------------------------------------------
  //  Chat des spectateurs
  // ---------------------------------------------------------------------------
  private chatLine(from: string, text: string, channel: string) {
    const line = h('div', { class: 'line' }, channel === 'system' ? h('span', { class: 'sys' }, text) : h('span', {}, h('b', { style: 'color:var(--gold)' }, from + ' : '), text));
    this.chatBox.append(line);
    while (this.chatBox.children.length > 6) this.chatBox.firstChild?.remove();
    setTimeout(() => line.remove(), 12000);
  }

  private openChat() {
    if (this.chatInput) return;
    const inp = h('input', { maxlength: CONFIG.net.chatMaxLength, placeholder: 'Message aux spectateurs…' }) as HTMLInputElement;
    const wrap = h('div', { class: 'chat-input' }, inp);
    this.dom.append(wrap);
    this.chatInput = inp;
    inp.focus();
    inp.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') {
        const text = inp.value.trim();
        if (text) this.t.sendJson({ t: 'chat', text });
        this.closeChat();
      } else if (ev.key === 'Escape') this.closeChat();
    });
  }

  private closeChat() {
    this.chatInput?.parentElement?.remove();
    this.chatInput = null;
  }

  // ---------------------------------------------------------------------------
  //  Récapitulatif
  // ---------------------------------------------------------------------------
  private showRecap() {
    if (this.destroyed || this.recapShown || !this.recap) return;
    this.recapShown = true;
    if (this.deathModal) closeModal(this.deathModal);
    if (this.pauseModal) {
      closeModal(this.pauseModal);
      this.pauseModal = null;
    }
    const { winner, stats } = this.recap;
    const mine = stats.find((s) => s.id === this.st.you);
    if (mine) recordLocal(mine);
    const gain = mine && mine.placement > 0 ? this.recordProgress(mine.placement, mine.kills) : null;
    const wr = this.st.roster[winner];
    const head = h(
      'div',
      { style: 'text-align:center;margin-bottom:10px' },
      pixText(winner === this.st.you ? fr.end.youWin : wr ? fr.end.victory(wr.district + 1) : '', 0xfff0b0, 2),
      mine ? h('div', { style: 'margin-top:6px' }, fr.end.youPlace(mine.placement, this.st.roster.length)) : null,
    );
    const rows = [...stats].sort((a, b) => a.placement - b.placement);
    const table = h(
      'table',
      { class: 'recap-table' },
      h('tr', {}, h('th', {}, '#'), h('th', {}, 'Tribut'), h('th', {}, fr.end.kills), h('th', {}, fr.end.damage), h('th', {}, fr.end.items), h('th', {}, fr.end.survived)),
      ...rows.map((s) =>
        h(
          'tr',
          { class: (s.id === this.st.you ? 'me ' : '') + (s.id === winner ? 'win' : '') },
          h('td', {}, String(s.placement)),
          h('td', {}, h('span', { style: `color:${css(shade(DISTRICT_COLORS[s.district], 0.3))}` }, `D${s.district + 1} `), s.name + (s.isBot ? ' (bot)' : '')),
          h('td', {}, String(s.kills)),
          h('td', {}, String(Math.round(s.damage))),
          h('td', {}, String(s.items)),
          h('td', {}, fmtTime(s.survived)),
        ),
      ),
    );
    const body = h(
      'div',
      {},
      head,
      gain ? rewardSummary(gain) : null,
      table,
      h(
        'div',
        { class: 'row', style: 'margin-top:12px;justify-content:center;gap:10px;display:flex' },
        btn(fr.end.replay, () => {
          this.exit(false);
          this.cb.onReplay();
        }),
        btn(fr.end.menu, () => this.exit()),
      ),
    );
    openModal(fr.end.recap, body, { wide: true, closable: false });
  }

  private exit(toMenu = true) {
    if (this.destroyed) return;
    this.destroyed = true;
    this.t.onBinary = () => {};
    this.t.onJson = () => {};
    this.t.onClose = () => {};
    if (toMenu) this.cb.onExit();
    // salon pair à pair : la connexion à l'hôte (ou le salon hébergé) est gardée pour rejouer
    else if (this.t.kind !== 'p2p') this.t.close();
  }

  // ---------------------------------------------------------------------------
  //  Boucle
  // ---------------------------------------------------------------------------
  update(dt: number) {
    if (this.destroyed) return;
    const st = this.st;
    // entrées à 20 Hz (même pas que le serveur) + prédiction
    this.acc += dt;
    let steps = 0;
    while (this.acc >= DT && steps < 4) {
      this.acc -= DT;
      steps++;
      this.sendInput();
    }
    if (this.acc > DT * 4) this.acc = 0;
    this.alpha = this.acc / DT;
    st.decayCorrection(dt);
    if (this.touch && st.spectating !== this.wasSpect) {
      this.wasSpect = st.spectating;
      this.touch.setSpectating(this.wasSpect);
    }
    const local = st.canPredict() ? st.localPos(this.alpha) : null;
    this.world.render(dt, local, this.input.aim);
    let prompt = this.prompt(local);
    if (this.touch) {
      // sur écran tactile : le bouton Action affiche ce qui est à portée, sans la touche E
      prompt = prompt ? prompt.replace(/^E : /, '') : null;
      this.touch.setAction(prompt ? prompt.split(' ')[0].toLowerCase().replace(/^./, (c) => c.toUpperCase()) : null);
      this.touch.layout(pixelApp.scale);
    }
    this.hud.update(dt, { prompt, sponsor: this.sponsorHint() });
    this.ambient(dt, local);
  }

  private aimFrom(local: { x: number; y: number } | null): number {
    const s = this.st.snap;
    if (!s) return 0;
    const [mx, my] = pixelApp.toInternal(this.input.mouseX, this.input.mouseY);
    const px = local?.x ?? s.me.x;
    const py = local?.y ?? s.me.y;
    const [sx, sy] = this.world.toScreen(px, py - 4);
    return Math.atan2(my - sy, mx - sx);
  }

  /** Visée tactile : à la main si on glisse depuis Attaque, sinon l'ennemi visible le plus proche, sinon la
   *  direction du déplacement, sinon la dernière visée. */
  private touchAim(local: { x: number; y: number } | null): number {
    const st = this.st;
    const s = st.snap;
    if (this.touch?.manualAim != null) return this.touch.manualAim;
    if (s) {
      const px = local?.x ?? s.me.x;
      const py = local?.y ?? s.me.y;
      let best = (9 * TILE) ** 2;
      let aim: number | null = null;
      const rt = st.renderTime();
      for (const [id, tr] of st.tributes) {
        if (id === st.you || st.dead.has(id) || !st.visible(tr)) continue;
        const sm = sampleAt(tr.hist, rt);
        if (!sm) continue;
        const d = (sm.x - px) ** 2 + (sm.y - py) ** 2;
        if (d < best) {
          best = d;
          aim = Math.atan2(sm.y - py, sm.x - px);
        }
      }
      if (aim !== null) return aim;
    }
    const m = this.input.touchMove;
    if (m) return Math.atan2(m.y, m.x);
    return this.input.aim;
  }

  private sendInput() {
    const st = this.st;
    if (!st.snap) return;
    const local = st.canPredict() ? st.localPos(1) : null;
    if (this.touch) this.input.touchAim = this.touchAim(local);
    const inp = this.input.build(this.aimFrom(local));
    if (st.spectating) return;
    this.t.sendBinary(encodeInput(inp));
    if (st.canPredict()) st.predict(inp);
  }

  private prompt(local: { x: number; y: number } | null): string | null {
    const st = this.st;
    const s = st.snap;
    if (!s || st.spectating || s.phase !== 1) return null;
    const x = local?.x ?? s.me.x;
    const y = local?.y ?? s.me.y;
    const pr = CONFIG.tribute.pickupRange;
    for (const it of st.items.values()) if (Math.hypot(it.x - x, it.y - y) < pr) return `${fr.hud.pickup} ${ITEMS[it.item].name.toUpperCase()}`;
    const ir = CONFIG.tribute.interactRange;
    for (const ch of st.map.chests) if (!st.chestOpen[ch.id] && Math.hypot(ch.x - x, ch.y - y) < ir) return fr.hud.open;
    if (!st.arcade && nearFreshWater(st.map, x, y) && (s.me.hydration < 99 || s.me.inv.some((i) => i.id === I.GOURD && i.n < ITEMS[I.GOURD].stack))) return fr.hud.drink;
    return null;
  }

  private stepTimer = 0;
  private ambient(dt: number, local: { x: number; y: number } | null) {
    const st = this.st;
    const s = st.snap;
    if (!s) return;
    const x = local?.x ?? s.me.x;
    const y = local?.y ?? s.me.y;
    const ti = Math.floor(y / TILE) * MAP_TILES + Math.floor(x / TILE);
    music.setBiome(st.map.biome[ti] ?? Biome.PLAIN);
    const n = nightAt(Math.max(0, s.time - CONFIG.match.pedestalTime)).night;
    music.setNight(n);
    if (n !== this.lastNight) this.lastNight = n;
    // compte à rebours sonore
    if (s.phase === 0) {
      const left = Math.ceil(CONFIG.match.pedestalTime - s.time);
      if (left !== this.lastCountdown && left <= 5 && left > 0) sfx('countdown');
      this.lastCountdown = left;
    }
    // pas
    if (local && st.pred) {
      const sp = Math.hypot(st.pred.vx, st.pred.vy);
      if (sp > 20) {
        this.stepTimer -= dt * (sp / 66);
        if (this.stepTimer <= 0) {
          this.stepTimer = 0.32;
          const g = st.map.ground[ti];
          const surf = GROUND[g]?.surface ?? 'grass';
          sfx(('step_' + surf) as SfxName, 0, 0.35);
        }
      }
    }
    void prefs;
  }

  resize(w: number, h: number) {
    this.world.resize(w, h);
    this.hud.resize(w, h);
  }

  destroy() {
    this.destroyed = true;
    this.input.detach();
    this.touch?.destroy();
    this.world.destroy();
    this.hud.destroy();
    this.dom.remove();
    music.play('title');
  }
}
