// Écrans de progression : Armurerie (skins d'armes), Progression (niveau, statistiques, récompenses, code de
// sauvegarde) et gains de fin de partie.
import { h, openModal, btn, toast, closeModal } from './dom';
import { fr } from '../i18n/fr';
import { ITEMS } from '@shared/items';
import { sfx } from '../audio/synth';
import { skinIcon } from '../gfx/skins';
import { css } from '../gfx/pixel';
import { HAIR, HAIR_NAMES, HAIR_STYLES, OUTFITS, ACCESSORIES } from '../gfx/palette';
import {
  progress, saveProgress, level, xpForLevel, isUnlocked, unlocked, conditionText, exportCode, importCode,
  REWARDS, SKINS, SKINNABLE, REWARD_KIND_NAMES, type MatchReward, type Reward,
} from '../progress';

const R = () => fr.rewards;

/** Armurerie : un skin par arme, parmi les skins débloqués. */
export function openArmory(onDone?: () => void) {
  const grid = h('div', { class: 'armory' });
  const render = () => {
    grid.innerHTML = '';
    for (const id of SKINNABLE) {
      const cur = progress.skins[id] ?? 0;
      const row = h('div', { class: 'swatches' });
      SKINS.forEach((sk, i) => {
        const locked = !isUnlocked('skin', i);
        const r = REWARDS.find((x) => x.kind === 'skin' && x.value === i);
        const b = h(
          'div',
          { class: `swatch skin big${cur === i ? ' on' : ''}${locked ? ' locked' : ''}`, title: locked && r ? `${sk.name} — 🔒 ${conditionText(r)}` : sk.name },
          h('img', { src: skinIcon(id, i).url, class: 'pix', width: 32, height: 32 }),
        );
        b.onclick = () => {
          if (locked) return toast(`${sk.name} : 🔒 ${r ? conditionText(r) : ''}`);
          progress.skins[id] = i;
          saveProgress();
          sfx('pickup');
          render();
        };
        row.append(b);
      });
      const allBtn = h('button', { class: 'linkish', title: R().applyAll }, '⇊');
      allBtn.onclick = () => {
        for (const w of SKINNABLE) progress.skins[w] = cur;
        saveProgress();
        sfx('ui');
        render();
      };
      grid.append(h('div', { class: 'armory-name' }, ITEMS[id].name, ' ', allBtn), row);
    }
  };
  render();
  const legend = h(
    'div',
    { class: 'muted', style: 'margin-top:10px;font-size:12px' },
    SKINS.slice(1)
      .map((sk, k) => {
        const r = REWARDS.find((x) => x.kind === 'skin' && x.value === k + 1);
        return `${sk.name} : ${isUnlocked('skin', k + 1) ? '✔' : r ? conditionText(r) : ''}`;
      })
      .join(' · '),
  );
  const body = h('div', {}, h('p', { class: 'muted', style: 'margin-top:0' }, R().armoryHint), grid, legend);
  const m = openModal(R().armoryTitle, body, { wide: true, onClose: () => onDone?.() });
  body.append(h('div', { class: 'end-actions' }, btn(fr.dressing.done, () => closeModal(m.el))));
}

/** Barre d'XP du niveau en cours. */
function xpBar(): HTMLElement {
  const l = level();
  const a = xpForLevel(l);
  const b = xpForLevel(l + 1);
  const k = Math.max(0, Math.min(1, (progress.xp - a) / (b - a)));
  return h(
    'div',
    {},
    h('div', { class: 'xp-head' }, h('b', {}, `${R().level} ${l}`), h('span', { class: 'muted' }, `${progress.xp - a} / ${b - a} XP`)),
    h('div', { class: 'xp-bar' }, h('div', { style: `width:${Math.round(k * 100)}%` })),
  );
}

export function rewardLabel(r: Reward): string {
  const kind = REWARD_KIND_NAMES[r.kind];
  const name =
    r.kind === 'hair' ? HAIR_STYLES[r.value]
    : r.kind === 'hairColor' ? HAIR_NAMES[r.value]
    : r.kind === 'outfit' ? OUTFITS[r.value]
    : r.kind === 'accessory' ? ACCESSORIES[r.value]
    : SKINS[r.value].name;
  return `${kind} : ${name}`;
}

function rewardChip(r: Reward): HTMLElement {
  const ok = unlocked(r);
  let icon: HTMLElement;
  if (r.kind === 'skin') icon = h('img', { src: skinIcon(SKINNABLE[3], r.value).url, class: 'pix', width: 24, height: 24 });
  else if (r.kind === 'hairColor') icon = h('span', { class: 'chip-dot', style: `background:${css(HAIR[r.value][0])}` });
  else icon = h('span', { class: 'chip-dot txt' }, r.kind === 'hair' ? '✂' : r.kind === 'outfit' ? '👕' : '★');
  return h(
    'div',
    { class: `reward-chip${ok ? ' ok' : ''}` },
    icon,
    h('div', {}, h('div', {}, rewardLabel(r)), h('div', { class: 'muted', style: 'font-size:11px' }, ok ? R().unlocked : `🔒 ${conditionText(r)}`)),
  );
}

/** Écran Progression : niveau, statistiques, récompenses et code de sauvegarde. */
export function openProgress() {
  const p = progress;
  const stats = h(
    'div',
    { class: 'stat-grid' },
    h('div', {}, fr.board.matches, h('b', {}, String(p.matches))),
    h('div', {}, fr.board.wins, h('b', {}, String(p.wins))),
    h('div', {}, fr.board.kills, h('b', {}, String(p.kills))),
    h('div', {}, fr.board.best, h('b', {}, p.best >= 99 ? '—' : p.best === 1 ? '1er' : `${p.best}e`)),
  );
  const sorted = REWARDS.slice().sort((a, b) => Number(unlocked(b)) - Number(unlocked(a)));
  const list = h('div', { class: 'reward-list' }, ...sorted.map(rewardChip));
  const codeBox = h('textarea', { class: 'save-code', rows: 3, readonly: true, placeholder: R().codeHint }) as HTMLTextAreaElement;
  const showCode = btn(R().exportBtn, async () => {
    codeBox.readOnly = true;
    codeBox.value = exportCode();
    codeBox.select();
    try {
      await navigator.clipboard.writeText(codeBox.value);
      toast(R().copied);
    } catch {
      /* le code reste sélectionné dans la zone de texte */
    }
  }, 'small');
  const importBtn = btn(R().importBtn, () => {
    if (codeBox.readOnly || !codeBox.value.startsWith('SG1-')) {
      codeBox.readOnly = false;
      codeBox.value = '';
      codeBox.placeholder = R().pasteHere;
      codeBox.focus();
      return;
    }
    if (!confirm(R().importConfirm)) return;
    if (importCode(codeBox.value)) {
      toast(R().imported);
      closeModal(m.el);
      openProgress();
    } else toast(R().badCode);
  }, 'small');
  codeBox.addEventListener('keydown', (e) => e.stopPropagation());
  const body = h(
    'div',
    {},
    xpBar(),
    h('div', { class: 'gap' }),
    stats,
    h('h3', {}, R().rewards),
    list,
    h('h3', {}, R().save),
    h('p', { class: 'muted', style: 'margin:0 0 6px;font-size:12px' }, R().saveHint),
    codeBox,
    h('div', { class: 'end-actions' }, showCode, importBtn, btn(R().armoryTitle, () => openArmory(), 'small')),
  );
  const m = openModal(R().title, body, { wide: true });
}

/** Encadré des gains, affiché dans le récapitulatif de fin de partie. */
export function rewardSummary(r: MatchReward): HTMLElement {
  const box = h(
    'div',
    { class: 'inset reward-summary' },
    h('div', { class: 'xp-gain' }, `+${r.xp} XP`, r.levelAfter > r.levelBefore ? h('b', {}, ` · ${R().levelUp(r.levelAfter)}`) : null),
    xpBar(),
  );
  if (r.newRewards.length) {
    sfx('victory');
    box.append(h('div', { class: 'new-rewards' }, h('b', {}, R().newRewards), ...r.newRewards.map((x) => h('div', {}, '✨ ', rewardLabel(x)))));
  }
  return box;
}
