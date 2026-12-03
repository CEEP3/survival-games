// Menu principal (en bas d'écran) et modales Arsenal, Options, Partie Rapide, Salon Privé.
import { h, pixText, openModal, btn, slider, closeModal, toast } from './dom';
import { fr } from '../i18n/fr';
import { prefs, savePrefs, playerName } from '../settings';
import { ARENA_SIZES, DIFFICULTIES, DISTRICT_COLORS, TILE, arenaForCount, type ArenaSize, type Difficulty } from '@shared/config';
import { I, ITEMS } from '@shared/items';
import { portraitCanvas } from '../gfx/character';
import { itemAtlas } from '../gfx/items';
import { css } from '../gfx/pixel';
import type { LobbySettings, ServerMsg } from '@shared/protocol';
import { sfx } from '../audio/synth';
import { openLeaderboard, trophyIcon } from './leaderboard';
import { openProgress, openArmory } from './rewards';
import { level } from '../progress';

export interface MenuActions {
  solo(): void;
  quick(): void;
  privateRoom(): void;
  dressing(): void;
}

const hex = (c: number) => css(c);

export function buildMenu(actions: MenuActions, offline: boolean, p2p = false): HTMLElement {
  const click = (fn: () => void) => () => {
    sfx('ui');
    fn();
  };
  const grid = h(
    'div',
    { class: 'menu-grid' },
    btn(fr.menu.solo, click(actions.solo)),
    btn(fr.menu.quick, click(actions.quick)),
    btn(fr.menu.private, click(actions.privateRoom)),
    btn(fr.menu.dressing, click(actions.dressing)),
  );
  grid.children[0].setAttribute('title', fr.menu.soloHint);
  if (offline) {
    (grid.children[1] as HTMLButtonElement).disabled = true;
    if (!p2p) (grid.children[2] as HTMLButtonElement).disabled = true;
  }

  const portrait = portraitCanvas(prefs.appearance, prefs.district, 3);
  portrait.className = 'portrait pix inset';
  portrait.style.padding = '0';
  portrait.title = fr.menu.dressing;
  portrait.onclick = click(actions.dressing);

  const name = h('input', { type: 'text', maxlength: 14, placeholder: fr.menu.namePlaceholder, value: playerName(), 'aria-label': fr.menu.namePlaceholder }) as HTMLInputElement;
  name.addEventListener('change', () => savePrefs({ name: name.value.trim().slice(0, 14) || playerName() }));
  name.addEventListener('keydown', (e) => e.stopPropagation());

  const dot = h('span', { class: 'district-dot', style: `background:${hex(DISTRICT_COLORS[prefs.district])}` });
  const dlabel = h('span', {}, `D${prefs.district + 1}`);
  const pill = h('div', { class: 'district-pill inset', title: fr.dressing.district }, dot, dlabel);
  pill.onclick = () => {
    sfx('ui');
    openDistrictPicker((d) => {
      savePrefs({ district: d });
      dot.style.background = hex(DISTRICT_COLORS[d]);
      dlabel.textContent = `D${d + 1}`;
      refreshPortrait();
    });
  };

  const arsenal = h('button', { class: 'btn icon', title: fr.menu.arsenal, onclick: click(openArsenal) });
  const ai = h('img', { src: itemAtlas().dataUrls[I.SPEAR], class: 'pix', style: 'width:32px;height:32px' });
  arsenal.append(ai);
  const options = h('button', { class: 'btn icon', title: fr.menu.options, onclick: click(openOptions) });
  options.append(gearIcon());

  const board = h('button', { class: 'btn icon', title: fr.board.button, onclick: click(() => openLeaderboard(!offline)) });
  board.append(trophyIcon());

  const lvl = h('button', { class: 'btn icon lvl-btn', title: fr.rewards.title, onclick: click(openProgress) }, h('small', {}, fr.rewards.levelBadge), h('b', {}, String(level())));
  const bar = h('div', { class: 'tribute-bar' }, portrait, h('div', { class: 'name-box inset' }, name), pill, lvl, arsenal, board, options);
  const menu = h('div', { class: 'menu' }, grid, bar);
  if (offline) menu.append(h('div', { class: 'offline-note' }, import.meta.env.VITE_STATIC ? fr.menu.staticNote : fr.menu.offline));

  function refreshPortrait() {
    const c = portraitCanvas(prefs.appearance, prefs.district, 3);
    portrait.getContext('2d')!.clearRect(0, 0, 48, 48);
    portrait.getContext('2d')!.drawImage(c, 0, 0);
  }
  (menu as any).refresh = () => {
    refreshPortrait();
    name.value = playerName();
    dot.style.background = hex(DISTRICT_COLORS[prefs.district]);
    dlabel.textContent = `D${prefs.district + 1}`;
  };
  return menu;
}

function gearIcon(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  c.className = 'pix';
  c.style.width = '32px';
  c.style.height = '32px';
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      const d = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      const tooth = Math.cos(a * 8) > 0.3 ? 7.2 : 5.6;
      if (d < tooth && d > 2.2) {
        ctx.fillStyle = d > 4.5 ? '#b07d1f' : '#f2c14e';
        if (dx + dy < -4) ctx.fillStyle = '#fff0b0';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  return c;
}

export function openDistrictPicker(onPick: (d: number) => void) {
  const grid = h('div', { class: 'swatches', style: 'justify-content:center;gap:8px' });
  const m = openModal(fr.dressing.district, grid);
  DISTRICT_COLORS.forEach((c, i) => {
    const b = h(
      'button',
      { class: `btn small${i === prefs.district ? ' on' : ''}`, style: 'min-width:92px', onclick: () => (onPick(i), m.close()) },
      h('span', { class: 'district-dot', style: `background:${hex(c)}` }),
      h('span', {}, fr.menu.district(i + 1)),
    );
    grid.append(b);
  });
}

// --- Arsenal ---------------------------------------------------------------------------
const WEAPONS = [I.FISTS, I.DAGGER, I.MACHETE, I.SPEAR, I.AXE, I.TRIDENT, I.BOW, I.SLING, I.SNARE];
const OBJECTS = [I.FOGHORN, I.MEDKIT, I.VEST, I.RATIONS, I.GOURD, I.BERRIES_RED, I.BERRIES_BLACK, I.BANDAGE, I.ARROWS];

export function openArsenal() {
  const at = itemAtlas();
  const A = fr.arsenal;
  const t = (px: number) => A.tiles(px / TILE);
  const card = (id: I, weapon: boolean) => {
    const d = ITEMS[id];
    const stats: Node[] = [];
    const line = (k: string, v: string) => stats.push(h('div', {}, `${k} : `, h('b', {}, v)));
    if (d.kind === 'melee') {
      line(A.damage, d.throwDamage ? `${d.damage} / ${d.throwDamage} (lancer)` : `${d.damage}`);
      line(A.range, d.throwRange ? `${t(d.range!)} / ${t(d.throwRange)}` : t(d.range!));
      line(A.rate, d.cadence ?? '—');
    } else if (id === I.BOW) {
      line(A.damage, `${d.minDamage} à ${d.maxDamage} selon la charge`);
      line(A.range, t(d.range!));
      line(A.rate, d.cadence ?? '—');
    } else if (id === I.SLING) {
      line(A.damage, `${d.damage}`);
      line(A.range, t(d.range!));
      line(A.rate, d.cadence ?? '—');
    } else if (id === I.SNARE) {
      line(A.damage, '15 + immobilise 2 s');
      line(A.range, 'posé au sol');
    }
    const icon = h('img', { src: at.dataUrls[id], class: 'icon pix', alt: d.name });
    const body = h(
      'div',
      {},
      h('div', { class: 'name' }, d.name),
      h('div', { class: 'rar', style: `color:${['#a89cc0', '#6fcf5a', '#5ab0ff', '#f2c14e'][d.rarity]}` }, A.rarity[d.rarity]),
      h('div', { class: 'stats' }, ...stats),
      h('div', { class: 'desc' }, d.desc),
    );
    if (weapon && id !== I.SNARE) {
      const b = h('button', { class: `showcase${prefs.showcase === id ? ' on' : ''}` }, prefs.showcase === id ? A.inShowcase : A.showcase);
      b.onclick = () => {
        savePrefs({ showcase: id });
        sfx('pickup');
        grid.querySelectorAll('button.showcase').forEach((x) => {
          x.classList.remove('on');
          x.textContent = A.showcase;
        });
        b.classList.add('on');
        b.textContent = A.inShowcase;
      };
      body.append(b);
    }
    return h('div', { class: 'card item-card' }, icon, body);
  };
  const grid = h('div', {});
  grid.append(
    h('div', { class: 'section-title' }, pixText(A.weapons, 0xfff0b0, 2)),
    h('div', { class: 'arsenal-grid' }, ...WEAPONS.map((id) => card(id, true))),
    h('div', { class: 'section-title' }, pixText(A.items, 0xfff0b0, 2)),
    h('div', { class: 'arsenal-grid' }, ...OBJECTS.map((id) => card(id, false))),
  );
  openModal(A.title, grid, { wide: true });
}

// --- Options -----------------------------------------------------------------------------
export function openOptions() {
  const O = fr.options;
  const seg = <T,>(values: T[], labels: string[], cur: T, onPick: (v: T) => void) => {
    const s = h('div', { class: 'seg' });
    values.forEach((v, i) => {
      const b = h('button', { class: v === cur ? 'on' : '' }, labels[i]);
      b.onclick = () => {
        s.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        sfx('ui');
        onPick(v);
      };
      s.append(b);
    });
    return s;
  };
  const row = (label: string, ctl: Node) => h('div', { class: 'row' }, h('label', {}, label), ctl);
  const controls = h('div', { class: 'card', style: 'margin-top:8px' });
  const renderControls = () => {
    controls.innerHTML = '';
    const move = prefs.layout === 'azerty' ? 'Z Q S D' : 'W A S D';
    controls.append(
      h('div', { style: 'margin-bottom:4px' }, pixText(O.controls, 0xfff0b0, 2)),
      ...fr.controls.map(([k, v]) =>
        h('div', { class: 'row', style: 'margin:2px 0' }, h('span', { style: 'min-width:150px;color:#f2c14e' }, k.replace('{move}', move)), h('span', { class: 'muted' }, v)),
      ),
    );
  };
  renderControls();
  const body = h(
    'div',
    {},
    row(O.master, slider(prefs.master, (v) => savePrefs({ master: v }))),
    row(O.music, slider(prefs.music, (v) => savePrefs({ music: v }))),
    row(O.sfx, slider(prefs.sfx, (v) => {
      savePrefs({ sfx: v });
      sfx('ui');
    })),
    row(O.shake, seg([true, false], [O.on, O.off], prefs.shake, (v) => savePrefs({ shake: v }))),
    row(O.particles, seg([0, 1, 2] as (0 | 1 | 2)[], O.particleLevels, prefs.particles, (v) => savePrefs({ particles: v }))),
    row(O.layout, seg(['azerty', 'qwerty'] as const as unknown as ('azerty' | 'qwerty')[], ['AZERTY (ZQSD)', 'QWERTY (WASD)'], prefs.layout, (v) => {
      savePrefs({ layout: v });
      renderControls();
    })),
    row(O.damage, seg([true, false], [O.on, O.off], prefs.damageNumbers, (v) => savePrefs({ damageNumbers: v }))),
    controls,
  );
  return openModal(O.title, body);
}

// --- Partie Rapide -----------------------------------------------------------------------
export function openQuick(onCancel: () => void) {
  const Q = fr.quick;
  const status = h('div', { class: 'center big' }, Q.connecting);
  const sub = h('div', { class: 'center muted' }, '');
  const dots = h('div', { class: 'center', style: 'font-size:28px;letter-spacing:6px;color:#f2c14e;margin:10px 0' }, '');
  const body = h('div', {}, status, dots, sub, h('div', { class: 'end-actions' }, btn(Q.cancel, () => m.close())));
  const m = openModal(Q.title, body, { onClose: onCancel });
  return {
    close: () => closeModal(m.el),
    update(msg: Extract<ServerMsg, { t: 'queue' }>) {
      status.textContent = Q.queue(msg.count, msg.max);
      dots.textContent = '●'.repeat(msg.count) + '○'.repeat(Math.max(0, msg.max - msg.count));
      sub.textContent = Q.startsIn(msg.startsIn);
    },
    error(text: string) {
      status.textContent = text;
    },
  };
}

// --- Choix de la difficulté (Solo) ----------------------------------------------------------
export interface SoloSetup {
  difficulty: Difficulty;
  bots: number;
  arena: ArenaSize;
}

/** Boutons à choix unique (`.seg`). */
function segPick<T extends string>(keys: readonly T[], labels: Record<string, string>, value: T, onPick: (k: T) => void) {
  const seg = h('div', { class: 'seg', style: 'justify-content:center;display:flex' });
  const buttons = keys.map((k) => {
    const b = h('button', {}, labels[k]);
    b.onclick = () => {
      set(k);
      onPick(k);
    };
    seg.append(b);
    return b;
  });
  const set = (v: T) => buttons.forEach((b, i) => b.classList.toggle('on', keys[i] === v));
  set(value);
  return { el: seg, set };
}

export function openSoloSetup(onStart: (s: SoloSetup) => void) {
  const S = fr.solo;
  let pick: Difficulty = prefs.soloDifficulty;
  let bots = prefs.soloBots;
  let arena: ArenaSize | 'auto' = prefs.soloArena;
  const desc = h('div', { class: 'muted center', style: 'min-height:2.6em;margin:6px 0 10px' }, S.desc[pick]);
  const diff = segPick(DIFFICULTIES, fr.lobby.difficulties, pick, (k) => {
    pick = k;
    desc.textContent = S.desc[k];
  });
  const arenaNote = h('div', { class: 'muted center', style: 'min-height:1.3em;margin-top:4px' }, '');
  const refreshArena = () => {
    arenaNote.textContent = arena === 'auto' ? S.autoArena(fr.lobby.arenas[arenaForCount(bots + 1)]) : '';
  };
  const ar = segPick(['auto', ...ARENA_SIZES] as const, fr.lobby.arenas, arena, (k) => {
    arena = k;
    refreshArena();
  });
  const botsVal = h('span', { style: 'min-width:30px;display:inline-block' }, String(bots));
  const bs = slider(bots, (v) => {
    bots = v;
    botsVal.textContent = String(v);
    refreshArena();
  }, 1, 11, 1);
  refreshArena();
  const go = () => {
    savePrefs({ soloDifficulty: pick, soloBots: bots, soloArena: arena });
    closeModal(m.el);
    onStart({ difficulty: pick, bots, arena: arena === 'auto' ? arenaForCount(bots + 1) : arena });
  };
  const body = h(
    'div',
    {},
    h('div', { class: 'center', style: 'margin-bottom:8px' }, S.prompt),
    diff.el,
    desc,
    h('div', { class: 'row', style: 'justify-content:center' }, h('label', {}, S.botCount), bs, botsVal),
    h('div', { class: 'center', style: 'margin:10px 0 6px' }, fr.lobby.arena),
    ar.el,
    arenaNote,
    h('div', { class: 'end-actions' }, btn(fr.rewards.armoryTitle, () => openArmory(), 'small'), btn(S.go, go)),
  );
  const m = openModal(S.title, body);
}

// --- Salon Privé --------------------------------------------------------------------------
export interface LobbyHandlers {
  host(): void;
  join(code: string): void;
  settings(s: LobbySettings): void;
  start(): void;
  chat(text: string): void;
  leave(): void;
  /** renvoyer le profil (skins changés dans le salon) */
  profile?(): void;
}

export function openPrivate(hd: LobbyHandlers, initialCode?: string) {
  const L = fr.lobby;
  const body = h('div', {});
  let open = true;
  const m = openModal(L.title, body, {
    onClose: () => {
      open = false;
      hd.leave();
    },
    wide: false,
  });
  const statusEl = h('div', { class: 'center muted', style: 'min-height:1.4em;margin-top:6px' }, '');
  const chatLog = h('div', { class: 'chat-log inset' });
  let lobbyEl: HTMLElement | null = null;

  const codeInput = h('input', { type: 'text', class: 'code-input', maxlength: 5, placeholder: L.codePlaceholder, value: initialCode ?? '' }) as HTMLInputElement;
  codeInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') hd.join(codeInput.value);
  });
  const choose = h(
    'div',
    {},
    h('div', { class: 'center' }, btn(L.host, () => hd.host())),
    h('div', { class: 'gap' }),
    h('div', { class: 'center muted' }, '— ou —'),
    h('div', { class: 'gap' }),
    h('div', { class: 'row', style: 'justify-content:center' }, h('div', { class: 'inset' }, codeInput), btn(L.join, () => hd.join(codeInput.value))),
    statusEl,
  );
  body.append(choose);

  let currentCode: string | null = null;
  function renderLobby(msg: Extract<ServerMsg, { t: 'lobby' }>) {
    currentCode = msg.code;
    if (!lobbyEl) {
      choose.remove();
      lobbyEl = h('div', {});
      body.append(lobbyEl);
    }
    const link = `${location.origin}${location.pathname}?room=${msg.code}`;
    const players = h(
      'div',
      { class: 'players' },
      ...msg.players.map((p) => {
        const c = portraitCanvas(p.appearance, p.district, 2);
        c.className = 'pix';
        return h(
          'div',
          { class: 'player-chip card' },
          c,
          h('span', { style: `color:${hex(DISTRICT_COLORS[p.district])}` }, p.name),
          p.host ? h('span', { class: 'badge' }, L.hostBadge) : null,
        );
      }),
    );
    const s = msg.settings;
    const settings = h('div', {});
    if (msg.youHost) {
      const botsVal = h('span', { style: 'min-width:30px;display:inline-block' }, String(s.bots));
      const bs = slider(s.bots, (v) => {
        botsVal.textContent = String(v);
      }, 0, 11, 1);
      bs.addEventListener('change', () => hd.settings({ ...s, bots: Number(bs.value) }));
      const diff = h('div', { class: 'seg' });
      for (const k of DIFFICULTIES) {
        const b = h('button', { class: s.difficulty === k ? 'on' : '' }, L.difficulties[k]);
        b.onclick = () => hd.settings({ ...s, difficulty: k });
        diff.append(b);
      }
      const ar = segPick(['auto', ...ARENA_SIZES] as const, L.arenas, s.arena ?? 'auto', (k) => hd.settings({ ...s, arena: k }));
      const arc = h('input', { type: 'checkbox', checked: s.arcade }) as HTMLInputElement;
      arc.onchange = () => hd.settings({ ...s, arcade: arc.checked });
      settings.append(
        h('div', { class: 'row' }, h('label', {}, L.bots), bs, botsVal),
        h('div', { class: 'row' }, h('label', {}, L.difficulty), diff),
        h('div', { class: 'row' }, h('label', {}, L.arena), ar.el),
        h('div', { class: 'row' }, h('label', {}, arc, ' ', L.arcade)),
        h('div', { class: 'center' }, btn(L.start, () => hd.start())),
      );
    } else {
      settings.append(
        h('div', { class: 'muted' }, `${L.bots} : ${s.bots} · ${L.difficulty} : ${L.difficulties[s.difficulty]} · ${L.arena} : ${L.arenas[s.arena ?? 'auto']}${s.arcade ? ' · Arcade' : ''}`),
        h('div', { class: 'center', style: 'margin:8px' }, L.waitHost),
      );
    }
    const chatInput = h('input', { type: 'text', maxlength: 120, placeholder: L.chat, style: 'width:100%' }) as HTMLInputElement;
    chatInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && chatInput.value.trim()) {
        hd.chat(chatInput.value);
        chatInput.value = '';
      }
    });
    const copy = btn(L.copy, async () => {
      try {
        await navigator.clipboard.writeText(link);
        toast(L.copied);
      } catch {
        prompt(L.copy, link);
      }
    }, 'small');
    lobbyEl.innerHTML = '';
    lobbyEl.append(
      h('div', { class: 'muted center' }, L.code),
      h('div', { class: 'code-big' }, msg.code),
      h('div', { class: 'center' }, copy),
      h('div', { class: 'section-title' }, pixText(`${L.players} (${msg.players.length}/12)`, 0xfff0b0, 2)),
      players,
      h('div', { class: 'gap' }),
      settings,
      h('div', { class: 'gap' }),
      chatLog,
      h('div', { class: 'inset', style: 'margin-top:4px' }, chatInput),
      h('div', { class: 'end-actions' }, btn(fr.rewards.armoryTitle, () => openArmory(() => hd.profile?.()), 'small'), btn(L.leave, () => m.close(), 'small')),
    );
    if (history.replaceState) history.replaceState(null, '', `?room=${msg.code}`);
  }

  if (initialCode) setTimeout(() => hd.join(initialCode), 0);

  return {
    close: () => closeModal(m.el),
    lobby: renderLobby,
    code: () => currentCode,
    isOpen: () => open,
    status(text: string) {
      statusEl.textContent = text;
    },
    chat(from: string, text: string, channel: string) {
      const line = h('div', {}, channel === 'system' ? h('span', { class: 'sys' }, text) : h('span', {}, h('span', { class: 'from' }, from + ' : '), text));
      chatLog.append(line);
      chatLog.scrollTop = chatLog.scrollHeight;
    },
    error(text: string) {
      toast(text);
    },
  };
}
