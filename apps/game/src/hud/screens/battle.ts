/**
 * Battle screen (prototype openBattle / runBattle / afkBox): the Expedition with its stage card
 * (your lead squad against the stage's beasts, Win Rate, power, Victory Rewards, Stamina), the
 * lineup and the Idle Rewards chest. BATTLE opens the
 * prep sheet first (which heroes go and which troops each leads, against the stage's beasts),
 * then the fight, where heroes and their troops use skills by a tap or on AUTO. The Cross-State
 * Arena tab (M6) fights other states' teams on the server; local play shows it greyed out under a
 * "needs a connection" note. The same prep sheet and battle stage fight the Ice Wyrm, the weekly
 * alliance boss (`openLineup` with a boss target, `runBossFight`): a fixed-length fight nobody falls
 * in, whose damage the rules decided before it starts.
 */
import { ARMY, GAME_DATA, t, type I18nKey } from '@thawline/content';
import {
  BOSS_PHASES,
  TROOP_TYPES,
  bossPhaseLeft,
  bossWeak,
  bossWeakBonus,
  energyCap,
  heroTroop,
  mulberry32,
  type ArenaBattleResultBody,
  type ArmyData,
  type BossAttackResultBody,
  type BossSummary,
  type ExpeditionResult,
  type HeroId,
  type TroopType,
} from '@thawline/shared';
import {
  BATTLE_TICK_MS,
  SQUAD_HP,
  AFK_ROWS,
  afkView,
  type AfkKey,
  battleScript,
  battleView,
  beastShares,
  beastSquad,
  bestTroops,
  heroShares,
  heroSquad,
  lineupView,
  pickCards,
  rivalSquad,
  squadKey,
  stageBeasts,
  stageRewards,
  staminaNextSec,
  strongestTeam,
  teamSlots,
  togglePick,
  troopName,
  troopTier,
  withLineup,
  type BattleHit,
  type BeastKind,
  type SquadNums,
  type SquadSpec,
} from '../army-model';
import {
  bossBestTroops,
  bossCounters,
  bossEstimate,
  bossFightPlan,
  bossScript,
  bossWire,
  wyrmSquad,
} from '../boss-model';
import { bossBonus } from '../../sim/boss';
import { ARMY_SKILLS, BattleReplay, HERO_SKILLS, other, type SkillDef } from '../battle-replay';
import { BattleStage, type Side } from '../battle-stage';
import { esc, fmtN, fmtT, ic, itemsHtml } from '../format';
import { lootHtml } from '../world-model';
import { arenaView } from '../pvp-model';
import { guideCard, wireGuide } from './guide';
import type { ScreenHost } from './host';

type Tab = 'exp' | 'arena';
/** Where the prep sheet goes next: back to the battle screen (Save) or into the fight (FIGHT). */
type PrepMode = 'save' | 'fight';

const AUTO_KEY = 'thawline.battle.auto';
const loadAuto = (): boolean => {
  try {
    return localStorage.getItem(AUTO_KEY) === '1';
  } catch {
    return false;
  }
};
const saveAuto = (on: boolean): void => {
  try {
    localStorage.setItem(AUTO_KEY, on ? '1' : '0');
  } catch {
    /* private window: AUTO is not remembered */
  }
};

/** Fight speeds the player can pick; 1× plays at `BATTLE_PACE` of the old pace (easier to follow). */
export const BATTLE_SPEEDS = [1, 2, 3, 4] as const;
export type BattleSpeed = (typeof BATTLE_SPEEDS)[number];
/** Real-time rate of 1×: the fight's clock (blows, skills, the stage) runs at this × the speed. */
export const BATTLE_PACE = 0.6;
const SPEED_KEY = 'thawline.battle.speed';
const loadSpeed = (): BattleSpeed => {
  try {
    const v = Number(localStorage.getItem(SPEED_KEY));
    return (BATTLE_SPEEDS as readonly number[]).includes(v) ? (v as BattleSpeed) : 1;
  } catch {
    return 1;
  }
};
const saveSpeed = (v: BattleSpeed): void => {
  try {
    localStorage.setItem(SPEED_KEY, String(v));
  } catch {
    /* private window: the speed is not remembered */
  }
};
/** Pure: the next speed of the cycling button (1× → 2× → 3× → 4× → 1×). */
export const nextSpeed = (v: number): BattleSpeed =>
  BATTLE_SPEEDS[(BATTLE_SPEEDS.indexOf(v as BattleSpeed) + 1) % BATTLE_SPEEDS.length]!;

const ui = {
  tab: 'exp' as Tab,
  busy: false,
  /** The prep sheet's picks before they are saved. */
  draft: null as HeroId[] | null,
  troops: null as Partial<Record<HeroId, TroopType>> | null,
  /** Skills cast on their own in a fight (remembered on this device). */
  auto: loadAuto(),
  /** The fight's speed (remembered on this device). */
  speed: loadSpeed(),
};

const BEAST_KEY: Record<BeastKind, 'army.beast.wolf' | 'army.beast.wraith' | 'army.beast.titan'> = {
  wolf: 'army.beast.wolf',
  wraith: 'army.beast.wraith',
  titan: 'army.beast.titan',
};

const heroName = (id: string): string => GAME_DATA.heroes[id as HeroId]?.name ?? id;
const shardName = (id: string): string => heroName(id).split(' ')[0] ?? id;

/** Idle Rewards: the chest that fills while the Chief is away, its loot and COLLECT. */
function afkBox(h: ScreenHost): string {
  const c = h.city;
  const max = c.pacing.afkMaxHours;
  const v = afkView(c.army, c.now(), max, c.kindLvl('outpost'));
  const tiles = AFK_ROWS.map(
    ({ k, ic: icon }) =>
      `<div class="xi-r${v.loot[k] ? '' : ' zero'}">${ic(icon)}<b data-afk="${k}">${fmtN(v.loot[k] ?? 0)}</b><small>${esc(t('army.afk.rate', { n: fmtN(Math.round(v.rate[k])) }))}</small></div>`,
  ).join('');
  const sparks = [1, 2, 3].map((k) => `<i class="xi-sp s${k}"></i>`).join('');
  const bonus =
    v.bonus > 0 ? `<span class="xi-bonus">${esc(t('army.afk.bonus', { p: v.bonus }))}</span>` : '';
  const tip = v.full ? t('army.afk.fullTip') : t('army.afk.tip');
  return `<div class="xi${v.any ? ' on' : ''}${v.full ? ' full' : ''}" id="afkBox"><div class="xi-ch" aria-hidden="true"><i class="xi-rays"></i><i class="xi-glow"></i><canvas data-spr="${v.any ? 'chestOpen' : 'chest'}" width="96" height="96"></canvas>${sparks}</div><div class="xi-m"><div class="xi-k"><span class="m-kicker">${esc(t('army.afk.kicker'))}</span>${bonus}</div><div class="xi-t"><b id="afkT">${esc(fmtT(v.hours * 3600))}</b><em>${esc(t('army.afk.of', { t: fmtT(max * 3600) }))}</em>${v.full ? `<span class="xi-full">${esc(t('army.afk.full'))}</span>` : ''}</div><div class="xi-bar"><i id="afkBar" style="width:${v.pct.toFixed(2)}%"></i></div><small>${esc(t('army.afk.sub', { stage: c.army.stage, h: max }))}</small></div><button class="btn ember sm xi-go" id="afkGo" ${v.any ? '' : 'disabled'}>${esc(t('army.afk.collect'))}</button><div class="xi-loot">${tiles}</div><p class="xi-tip">${v.full ? '' : '💡 '}${esc(tip)}</p></div>`;
}

/** Every half second: the Idle Rewards timer, bar and amounts count up (a redraw when it fills). */
function afkTick(h: ScreenHost): void {
  const box = h.modal.$('afkBox');
  if (!box) return;
  const c = h.city;
  const v = afkView(c.army, c.now(), c.pacing.afkMaxHours, c.kindLvl('outpost'));
  if (v.any !== box.classList.contains('on') || v.full !== box.classList.contains('full')) {
    h.modal.reopen(() => openBattle(h, false));
    return;
  }
  const tm = h.modal.$('afkT');
  const txt = fmtT(v.hours * 3600);
  if (tm && tm.textContent !== txt) tm.textContent = txt;
  const bar = h.modal.$('afkBar');
  if (bar) bar.style.width = `${v.pct.toFixed(2)}%`;
  for (const el of box.querySelectorAll<HTMLElement>('[data-afk]')) {
    const n = v.loot[el.dataset.afk as AfkKey] ?? 0;
    const s = fmtN(n);
    if (el.textContent !== s) {
      el.textContent = s;
      el.parentElement?.classList.toggle('zero', n === 0);
    }
  }
}

/** The lineup on the Expedition screen: each hero with stars, level and the troops they lead. */
function teamHtml(h: ScreenHost): string {
  const A = h.city.army;
  const owned = Object.values(A.heroes).filter((x) => x && x.stars > 0).length;
  const team = teamSlots(A).filter((x): x is HeroId => !!x);
  const lv = lineupView(A, team, {});
  return teamSlots(A)
    .map((id, i) => {
      const s = id ? A.heroes[id] : undefined;
      const sl = id ? lv.slots.find((x) => x.id === id) : undefined;
      // a free slot with a hero left to put in opens the lineup; with none left, the recruit page
      if (!id || !s || !sl)
        return owned > i
          ? `<button class="xl-c empty" data-slot="${i}"><span class="xl-plus">+</span><small>${esc(t('army.battle.tapToAdd'))}</small></button>`
          : `<button class="xl-c empty rec" data-recruit><span class="xl-plus">+</span><small>${esc(t('army.battle.recruitMore'))}</small></button>`;
      const troop = sl.has
        ? `<span class="xl-tr"><canvas data-troop="${sl.troop}:${troopTier(A, sl.troop)}" width="40" height="40" aria-hidden="true"></canvas>${esc(troopName(sl.troop))} <em>${esc(fmtN(sl.nums.troops))}</em></span>`
        : `<span class="xl-tr none">${esc(t('army.prep.none', { troop: troopName(sl.troop) }))}</span>`;
      return `<button class="xl-c${sl.counter ? ' ctr' : ''}" data-slot="${i}"><span class="xl-p"><canvas data-hero="${id}" width="112" height="112" aria-hidden="true"></canvas><span class="xl-n">${i + 1}</span></span><span class="xl-i"><b>${esc(shardName(id))}</b><span class="xl-st"><i>${'★'.repeat(s.stars)}</i> ${esc(t('city.lv', { lvl: s.lvl }))}</span>${troop}</span>${sl.counter ? `<span class="xl-ctr">${esc(t('army.prep.counter'))}</span>` : ''}</button>`;
    })
    .join('');
}

/**
 * The stage card: your lead squad against the stage's strongest beast (both animated), the stage
 * number and Boss tag, the Win Rate, a power bar, the Victory Rewards and BATTLE with Stamina.
 */
function stageCard(h: ScreenHost): string {
  const c = h.city;
  const A = c.army;
  const v = battleView(A, c.vipLv(), c.pacing);
  const lv = lineupView(A, v.team, {});
  const lead = lv.slots[0];
  const foe = lv.beasts.reduce<(typeof lv.beasts)[number] | undefined>(
    (m, b) => (!m || b.nums.hp > m.nums.hp ? b : m),
    undefined,
  );
  const foes = lv.beasts
    .map((b) => `${t(BEAST_KEY[b.kind])}${b.nums.troops > 1 ? ` ×${b.nums.troops}` : ''}`)
    .join(' · ');
  const share = v.teamPow + v.enemyPow > 0 ? Math.round((v.teamPow / (v.teamPow + v.enemyPow)) * 100) : 0;
  const rw = stageRewards(v.stage);
  const chips = `<span class="it">${ic('tome')} ${fmtN(rw.t)}</span><span class="it">${ic('gem')} ${fmtN(rw.g)}</span>${rw.sh ? `<span class="it">${ic('shard')} ${fmtN(rw.sh)}</span>` : ''}`;
  const next = staminaNextSec(A, v.cap, v.regenSec, c.now());
  const ally = lead
    ? `<canvas class="xb-sc" data-squad="${esc(lead.scene)}" width="400" height="240" aria-hidden="true"></canvas><span class="xb-cap">${esc(shardName(lead.id))}${lv.slots.length > 1 ? ` +${lv.slots.length - 1}` : ''}</span>`
    : `<div class="xb-sc xb-none"><span>?</span></div><span class="xb-cap">${esc(t('army.battle.lineupEmpty'))}</span>`;
  const enemy = foe
    ? `<canvas class="xb-sc" data-squad="${esc(foe.scene)}" width="400" height="240" aria-hidden="true"></canvas>`
    : '';
  return `<div class="xb${v.boss ? ' boss' : ''}">
    <div class="xb-arena"><div class="xb-side ally">${ally}</div><div class="xb-side foe">${enemy}<span class="xb-cap">${esc(foes)}</span><span class="xb-vs">${esc(t('army.battle.vsLabel'))}</span></div>
      <div class="xb-top"><div class="xb-stage"><small>${esc(t('army.battle.stageLbl'))}</small><b>${v.stage}</b>${v.boss ? `<span class="xb-boss">${esc(t('army.battle.boss'))}</span>` : ''}</div><div class="xb-wr" style="--wr:${chanceCol(v.chance)}"><small>${esc(t('army.battle.chance'))}</small><b>${v.team.length ? pctOf(v.chance) : '—'}</b></div></div></div>
    <div class="xb-pow"><span class="xb-pa"><small>${esc(t('army.battle.teamPower'))}</small><b>⚔ ${esc(fmtN(v.teamPow))}</b></span><span class="xb-bar"><i style="width:${share}%"></i></span><span class="xb-pe"><small>${esc(t('army.battle.beasts'))}</small><b>${esc(fmtN(v.enemyPow))} ☠</b></span></div>
    <div class="xb-act"><div class="xb-rw"><small>${esc(t('army.battle.rewardsLbl'))}</small><div class="items">${chips}</div></div><div class="xb-go"><button class="btn ember" id="goExp" ${!v.canBattle || ui.busy ? 'disabled' : ''}>${esc(t('army.battle.go'))}</button><small class="xb-st"><b>⚡ ${esc(t('army.battle.energy'))} ${v.energy}/${v.cap}</b> · <span id="xbNext">${esc(next ? t('army.battle.staminaNext', { t: fmtT(next) }) : t('army.battle.staminaFull'))}</span></small></div></div>
  </div>`;
}

/** `load`: fetch the arena when its tab opens (a redraw after the answer does not fetch again). */
export function openBattle(h: ScreenHost, load = true): void {
  const c = h.city;
  const tab = ui.tab;
  const energy = c.army.energy;
  const tabs = `<div class="tabs"><button class="tab ${tab === 'exp' ? 'on' : ''}" data-btab="exp">${esc(t('army.battle.tabExp'))}</button><button class="tab ${tab === 'arena' ? 'on' : ''}" data-btab="arena">${esc(t('army.battle.tabArena'))}</button></div>`;
  let body: string;
  if (tab === 'exp') {
    const v = battleView(c.army, c.vipLv(), c.pacing);
    const guide = guideCard('battle', t('army.guide.battle.title'), [
      { ic: '👥', text: t('army.guide.battle.1', { n: ARMY.heroes.teamSize }), go: 'team' },
      { ic: '⚡', text: t('army.guide.battle.2') },
      { ic: '🎁', text: t('army.guide.battle.3', { k: ARMY.expedition.bossEvery }) },
      { ic: '⬆️', text: t('army.guide.battle.4'), go: 'heroes' },
    ]);
    body = `${guide}${stageCard(h)}${v.team.length && v.chance < 1 ? weakTip(c.tomes) : ''}
    <div class="sec sec-row"><span>${esc(t('army.battle.team'))}</span><button class="btn ghost sm" id="teamEdit">${esc(t('army.team.edit'))}</button></div><div class="xl">${teamHtml(h)}</div>${afkBox(h)}`;
  } else body = arenaHtml(h);
  const html = `<div class="m-kicker">${esc(t('army.battle.kicker'))}</div><h2>${esc(t(tab === 'exp' ? 'army.battle.expTitle' : 'army.battle.arenaTitle'))}</h2>${tabs}${body}`;
  h.modal.open(html, null, () => {
    // energy regenerates in the paused tick (updArmy); show it as it arrives
    if (ui.tab === 'exp' && h.modal.$('goExp') && c.army.energy !== energy)
      h.modal.reopen(() => openBattle(h));
    if (ui.tab === 'exp') afkTick(h);
    const nx = ui.tab === 'exp' ? h.modal.$('xbNext') : null;
    if (nx) {
      const s = staminaNextSec(c.army, energyCap(c.vipLv()), c.pacing.energyRegenSec, c.now());
      const txt = s ? t('army.battle.staminaNext', { t: fmtT(s) }) : t('army.battle.staminaFull');
      if (nx.textContent !== txt) nx.textContent = txt;
    }
    if (ui.tab === 'arena') arenaTick(h);
  });
  const reopen = () => h.modal.reopen(() => openBattle(h));
  wireGuide(
    h.modal,
    {
      team: () => openLineup(h, 'save'),
      heroes: () => {
        h.sfx('ui');
        h.openHeroes(null, 'team');
      },
    },
    reopen,
  );
  for (const b of h.modal.all('[data-btab]'))
    b.onclick = () => {
      ui.tab = b.dataset.btab as Tab;
      openBattle(h);
    };
  const ak = h.modal.$('afkGo');
  if (ak)
    ak.onclick = () => {
      const r = h.army.act<{ loot: Record<string, number> }>({ t: 'afk.collect' });
      if (!r) return;
      h.fly.reward(r.loot, ak);
      h.sfx('coin');
      h.toast(t('army.toast.afk', { r: itemsHtml(r.loot) }), 'ember');
      reopen();
    };
  // the team is the player's pick: a slot or the button opens the prep sheet; so does BATTLE,
  // which goes on into the fight from there
  for (const el of [...h.modal.all('[data-slot]'), h.modal.$('teamEdit')])
    if (el) el.onclick = () => openLineup(h, 'save');
  for (const el of h.modal.all('[data-recruit]'))
    el.onclick = () => {
      h.sfx('ui');
      h.openHeroes(null, 'rec');
    };
  const g = h.modal.$('goExp');
  if (g)
    g.onclick = () => {
      h.sfx('ui');
      openLineup(h, 'fight');
    };
  const wk = h.modal.$('weakGo');
  if (wk)
    wk.onclick = () => {
      h.sfx('ui');
      // tomes to spend and a full lineup: level up on the team tab; otherwise recruit more
      const owned = Object.values(c.army.heroes).filter((x) => x && x.stars > 0).length;
      h.openHeroes(null, c.tomes > 0 && owned >= ARMY.heroes.teamSize ? 'team' : 'rec');
    };
  if (tab === 'arena') wireArena(h, load);
}

/**
 * The Heroes screen's Battle tab: the next stage with your lead squad against its beasts, BATTLE,
 * and the lineup to edit, so heroes go from recruit to fight on one screen. `wireBattlePane` hooks
 * it up; the full Battle screen (idle rewards, the arena) is one tap away.
 */
export function battlePane(h: ScreenHost): string {
  const c = h.city;
  const v = battleView(c.army, c.vipLv(), c.pacing);
  return `${stageCard(h)}${v.team.length && v.chance < 1 ? weakTip(c.tomes) : ''}
    <div class="sec sec-row"><span>${esc(t('army.battle.team'))}</span><button class="btn ghost sm" id="teamEdit">${esc(t('army.team.edit'))}</button></div><div class="xl">${teamHtml(h)}</div>
    <button class="hb-more" id="hbMore"><span>⚔</span><b>${esc(t('army.heroes.battleMore'))}</b><small>${esc(t('army.heroes.battleMoreSub'))}</small><i>›</i></button>`;
}

/** Wire the Battle tab: `back` reopens the Heroes screen there; `tab` switches its tabs. */
export function wireBattlePane(h: ScreenHost, back: () => void, tab: (to: 'rec' | 'team') => void): void {
  const c = h.city;
  for (const el of [...h.modal.all('[data-hpane="battle"] [data-slot]'), h.modal.$('teamEdit')])
    if (el) el.onclick = () => openLineup(h, 'save', back);
  for (const el of h.modal.all('[data-hpane="battle"] [data-recruit]'))
    el.onclick = () => {
      h.sfx('ui');
      tab('rec');
    };
  const g = h.modal.$('goExp');
  if (g)
    g.onclick = () => {
      h.sfx('ui');
      openLineup(h, 'fight', back);
    };
  const wk = h.modal.$('weakGo');
  if (wk)
    wk.onclick = () => {
      h.sfx('ui');
      const owned = Object.values(c.army.heroes).filter((x) => x && x.stars > 0).length;
      tab(c.tomes > 0 && owned >= ARMY.heroes.teamSize ? 'team' : 'rec');
    };
  const more = h.modal.$('hbMore');
  if (more)
    more.onclick = () => {
      h.sfx('ui');
      ui.tab = 'exp';
      h.openBattle();
    };
}

/** The Battle tab's stamina countdown, from the screen's refresh. */
export function battlePaneTick(h: ScreenHost): void {
  const c = h.city;
  const nx = h.modal.$('xbNext');
  if (!nx) return;
  const s = staminaNextSec(c.army, energyCap(c.vipLv()), c.pacing.energyRegenSec, c.now());
  const txt = s ? t('army.battle.staminaNext', { t: fmtT(s) }) : t('army.battle.staminaFull');
  if (nx.textContent !== txt) nx.textContent = txt;
}

/** A win chance as a whole percent. */
const pctOf = (p: number): string => `${Math.round(p * 100)}%`;
/** Green when the team is the favourite, amber for a fair fight, red when it will likely lose. */
const chanceCol = (p: number): string => (p >= 1 ? '#b8ffe0' : p >= 0.6 ? '#ffd98a' : '#ff9cad');

/** Under a team weaker than the stage (victory not guaranteed): how to make it stronger. */
const weakTip = (tomes: number): string =>
  `<div class="weak-tip"><p>${esc(t('army.battle.weak', { n: fmtN(tomes) }))}</p><button class="btn ember sm" id="weakGo">${esc(t('army.battle.strengthen'))}</button></div>`;

// ------------------------------------------------------------------ prep sheet

/**
 * The prep sheet, before a trip and from "Choose team": the stage's beasts and the troops that
 * beat each, the chosen heroes with the troops each leads (Shield / Lance / Bow, tap to change; a
 * COUNTER badge when they beat a beast here), power, win chance and the counter bonus, a one-tap
 * best pick, then Save or FIGHT, and every owned hero below to tap in or out. The lineup is saved
 * for trips and the arena either way.
 */
export function openLineup(
  h: ScreenHost,
  mode: PrepMode,
  back: (() => void) | null = null,
  boss: BossPrep | null = null,
): void {
  const A: ArmyData = h.city.army;
  // Back and Save return where the sheet was opened from: the Battle screen, or the Heroes screen
  const leave = back ?? (() => openBattle(h, false));
  const size = ARMY.heroes.teamSize;
  const draft = (ui.draft ??= teamSlots(A).filter((x): x is HeroId => !!x));
  const troops = (ui.troops ??= {});
  const T = withLineup(A, troops);
  const v = lineupView(A, draft, troops);
  const cards = pickCards(T, draft);
  const phase = boss?.summary.phase ?? 1;
  const bossCtr = boss ? new Set(bossCounters(T, draft, phase)) : null;
  const beats = boss ? new Set([bossWeakOf(phase)]) : new Set(v.beasts.map((b) => b.weak));
  // a hero joins (or AUTO picks) leading the troops that suit this fight best
  const suggest = (team: readonly HeroId[]) =>
    boss ? bossBestTroops(A, team, phase) : bestTroops(A, team, A.stage);
  // a squad's numbers: damage per hit, HP, and the soldiers (or the pack) with it
  const stat = (cls: string, label: string, val: string) =>
    `<span class="lps ${cls}"><small>${esc(label)}</small><b>${esc(val)}</b></span>`;
  const nums = (n: SquadNums, last: string) =>
    `<div class="lp-stats">${stat('is-dmg', t('army.prep.dmg'), fmtN(n.atk))}${stat('is-hp', t('army.prep.hp'), fmtN(n.hp))}${last}</div>`;
  const foes = boss
    ? bossFoe(boss.summary)
    : v.beasts
        .map(
          (b) =>
            `<div class="lp-foe${b.covered ? ' ok' : ''}"><canvas class="lp-scene" data-squad="${esc(b.scene)}" width="400" height="240" aria-hidden="true"></canvas><div class="lp-fi"><b>${esc(t(BEAST_KEY[b.kind]))}</b><span class="lp-weak">${b.covered ? '✓ ' : ''}${esc(t('army.prep.weak', { troop: troopName(b.weak) }))}</span>${nums(b.nums, stat('is-pack', t('army.prep.pack'), `×${b.nums.troops}`))}</div></div>`,
        )
        .join('');
  const slots = Array.from({ length: size }, (_, i) => {
    const sl = v.slots[i];
    if (!sl)
      return cards.length > draft.length
        ? `<button class="lp-slot empty" data-add="${i}"><span class="tp-plus">+</span><b>${esc(t('army.prep.add'))}</b></button>`
        : `<button class="lp-slot empty rec" data-recruit><span class="tp-plus">+</span><b>${esc(t('army.battle.recruitMore'))}</b></button>`;
    const pills = TROOP_TYPES.map(
      (k) =>
        `<button class="lp-tr${k === sl.troop ? ' on' : ''}${v.counts[k] > 0 ? '' : ' none'}${beats.has(k) ? ' beats' : ''}" data-tr="${sl.id}:${k}" aria-pressed="${k === sl.troop}"><canvas data-troop="${k}:${troopTier(A, k)}" width="52" height="52"></canvas><span>${esc(troopName(k))}</span><em>${esc(fmtN(v.counts[k]))}</em></button>`,
    ).join('');
    const army = stat(`is-army${sl.nums.troops ? '' : ' zero'}`, t('army.prep.army'), fmtN(sl.nums.troops));
    const counter = bossCtr ? bossCtr.has(sl.id) : sl.counter;
    return `<div class="lp-slot${counter ? ' ctr' : ''}"><button class="lp-hero lp-sc" data-unpick="${sl.id}" aria-label="${esc(sl.name)}"><canvas class="lp-scene" data-squad="${esc(sl.scene)}" width="400" height="240" aria-hidden="true"></canvas><span class="tp-n">${i + 1}</span></button><div class="lp-info"><div class="lp-name"><b>${esc(sl.name.split(' ')[0] ?? sl.name)}</b>${counter ? `<span class="lp-ctr">${esc(t('army.prep.counter'))}</span>` : ''}</div>${nums(sl.nums, army)}<div class="lp-troops">${pills}</div>${sl.has ? '' : `<small class="lp-none">${esc(t('army.prep.none', { troop: troopName(sl.troop) }))}</small>`}<div class="lp-sk"><span>⚡ ${esc(skillName(HERO_SKILLS[sl.id]))}</span>${sl.has ? `<span>🛡 ${esc(skillName(ARMY_SKILLS[sl.troop]))}</span>` : ''}</div></div></div>`;
  }).join('');
  const grid = cards
    .map(
      (k) =>
        `<button class="hcard tp-card${k.pick ? ' sel' : ''}${!k.pick && draft.length >= size ? ' dim' : ''}" data-pick="${k.id}"><div class="hp"><canvas data-hero="${k.id}" width="160" height="160"></canvas></div>${k.pick ? `<span class="tp-n">${k.pick}</span>` : ''}<span class="rar ${k.rar}">${k.rar}</span><h5>${esc(k.name)}</h5><div class="role">${esc(k.role)} · ${esc(t('city.lv', { lvl: k.lvl }))}</div><div class="st">${'★'.repeat(k.stars)}</div><div class="tp-pow">⚔ ${fmtN(k.pow)}</div><div class="tp-lead">${esc(t('army.team.leads', { troop: troopName(k.troop) }))}</div><div class="tp-bon">${esc(t('army.team.bonus', { a: k.bonus.atk, h: k.bonus.hp }))}</div></button>`,
    )
    .join('');
  const note =
    cards.length < size
      ? t('army.team.recruit')
      : draft.length >= size
        ? t('army.team.full')
        : t('army.team.sub', { n: size });
  const maxBonus = Math.round(ARMY.lineup.counterBonus * 100);
  const kv = (k: string, val: string, col = '', id = '') =>
    `<div><span>${esc(k)}</span><b${id ? ` id="${id}"` : ''}${col ? ` style="color:${col}"` : ''}>${esc(val)}</b></div>`;
  const canFight =
    draft.length > 0 &&
    !ui.busy &&
    (boss ? boss.summary.left > 0 && boss.summary.broken < BOSS_PHASES : A.energy >= 1);
  const go =
    mode === 'fight'
      ? `<button class="btn ember" id="lpFight" ${canFight ? '' : 'disabled'}>${esc(boss ? bossFightLabel(boss.summary) : t('army.prep.fight'))}</button>`
      : `<button class="btn ember" id="tpOk" ${draft.length ? '' : 'disabled'}>${esc(t('army.prep.save'))}</button>`;
  // the heroes to pick sit right under the slots; with none yet, a way to get some
  const recruit = cards.length
    ? ''
    : `<button class="btn ice sm" id="lpRecruit">${esc(t('army.prep.recruitGo'))}</button>`;
  const kicker = boss
    ? t('boss.prepKicker', { n: phase })
    : t(v.boss ? 'army.prep.kickerBoss' : 'army.prep.kicker', { n: v.stage });
  const est = boss ? bossEstimate(A, draft, troops, bossBonus(h.city, draft, h.city.now()), phase) : 0;
  const kvRow = boss
    ? `${kv(t('army.battle.teamPower'), fmtN(v.pow), '', 'tpPow')}${kv(t('boss.estDmg'), fmtN(est), '#ffd98a', 'lpEst')}${kv(t('boss.attacks'), t('boss.attacksVal', { n: boss.summary.left, max: boss.summary.max }), boss.summary.left > 0 ? '#b8ffe0' : '#ff9cad')}${kv(t('army.prep.bonus'), bossCtr?.size ? `+${Math.round(bossWeakBonusPct())}%` : '+0%', bossCtr?.size ? '#b8ffe0' : '', 'lpBonus')}`
    : `${kv(t('army.battle.teamPower'), fmtN(v.pow), '', 'tpPow')}${kv(t('army.battle.beasts'), fmtN(v.foe), v.pow >= v.foe ? '#b8ffe0' : '#ff9cad')}${kv(t('army.battle.chance'), pctOf(v.chance), chanceCol(v.chance), 'tpChance')}${kv(t('army.prep.bonus'), `+${v.bonus}%`, v.bonus > 0 ? '#b8ffe0' : '', 'lpBonus')}`;
  const tip = boss
    ? `<p class="wc-sm lp-tip">💡 ${esc(t('boss.note'))}</p>`
    : v.bonus < maxBonus
      ? `<p class="wc-sm lp-tip">💡 ${esc(t('army.prep.tip', { n: maxBonus }))}</p>`
      : '';
  const html = `<div class="m-kicker">${esc(kicker)}</div><h2>${esc(t('army.prep.title'))}</h2>
    <div class="sec">${esc(t('army.prep.enemies'))}</div><div class="lp-foes">${foes}</div><p class="wc-sm lp-hint">${esc(t('army.prep.statsHint'))}</p>
    <div class="sec">${esc(t('army.prep.team'))}</div><div class="lp-slots">${slots}</div>
    <div class="sec" id="lpPick">${esc(t('army.prep.heroes'))}</div><p class="wc-sm tp-note">${esc(note)}</p>${recruit}
    <div class="heroes tp-grid" id="lpGrid">${grid}</div>
    <div class="kv lp-kv">${kvRow}</div>
    ${tip}
    <div class="row lp-act"><button class="btn ghost" id="tpBack">${esc(t('army.team.back'))}</button><button class="btn ghost" id="tpAuto">${esc(t('army.prep.best'))}</button>${go}</div>`;
  h.modal.open(html);
  if (boss) h.modal.root.querySelector('.lp-foes')?.setAttribute('id', 'bossFoe');
  const redraw = () => h.modal.reopen(() => openLineup(h, mode, back, boss));
  for (const el of h.modal.all('[data-pick]'))
    el.onclick = () => {
      const id = el.dataset.pick as HeroId;
      if (!draft.includes(id) && draft.length >= size) {
        h.toast(t('army.team.full'), 'bad');
        return;
      }
      const next = togglePick(draft, id, size);
      ui.draft = next;
      // a hero joins leading the troops that suit this stage best (the player can change them)
      if (next.includes(id) && !troops[id]) {
        const k = suggest(next)[id];
        if (k) ui.troops = { ...troops, [id]: k };
      }
      h.sfx('ui');
      redraw();
    };
  // an empty slot: show the heroes to pick; with every hero already in, recruit more
  for (const el of h.modal.all('[data-add]'))
    el.onclick = () => {
      const gridEl = h.modal.$('lpGrid');
      h.modal.$('lpPick')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (gridEl) {
        gridEl.classList.remove('flash');
        void gridEl.offsetWidth;
        gridEl.classList.add('flash');
      }
    };
  for (const el of [...h.modal.all('[data-recruit]'), h.modal.$('lpRecruit')])
    if (el)
      el.onclick = () => {
        h.sfx('ui');
        h.openHeroes(null, 'rec');
      };
  for (const el of h.modal.all('[data-unpick]'))
    el.onclick = () => {
      ui.draft = draft.filter((x) => x !== el.dataset.unpick);
      redraw();
    };
  for (const el of h.modal.all('[data-tr]'))
    el.onclick = () => {
      const [id, k] = (el.dataset.tr ?? '').split(':') as [HeroId, TroopType];
      h.sfx('ui');
      ui.troops = { ...troops, [id]: k };
      redraw();
    };
  const auto = h.modal.$('tpAuto');
  if (auto)
    auto.onclick = () => {
      h.sfx('ui');
      ui.draft = strongestTeam(A);
      ui.troops = suggest(ui.draft);
      redraw();
    };
  const backBtn = h.modal.$('tpBack');
  if (backBtn)
    backBtn.onclick = () => {
      ui.draft = null;
      ui.troops = null;
      h.modal.reopen(leave);
    };
  // the picks become the saved lineup: the heroes and the troops each of them leads
  const save = (): boolean => {
    if (!draft.length) return false;
    const picks: Partial<Record<HeroId, TroopType>> = {};
    for (const id of draft) picks[id] = heroTroop(T, id);
    if (!h.army.act({ t: 'heroes.team', ids: draft, troops: picks })) return false;
    ui.draft = null;
    ui.troops = null;
    return true;
  };
  const ok = h.modal.$('tpOk');
  if (ok)
    ok.onclick = () => {
      if (!save()) return;
      h.toast(t('army.prep.saved'), 'ember');
      h.modal.reopen(leave);
    };
  const fightBtn = h.modal.$('lpFight');
  if (fightBtn)
    fightBtn.onclick = () => {
      if (ui.busy || !save()) return;
      if (boss) goBoss(h, boss);
      else goExpedition(h);
    };
}

// ------------------------------------------------------------------ the Ice Wyrm (alliance boss)

/** The prep sheet against the weekly alliance boss: its state, and where FIGHT and Back go. */
export interface BossPrep {
  summary: BossSummary;
  /** Back (and the end of the fight) return here: the ALLIANCE screen's Boss tab. */
  back: () => void;
}

const bossWeakOf = (phase: number): TroopType => bossWeak(phase);
const bossWeakBonusPct = (): number => bossWeakBonus() * 100;
/** FIGHT against the boss: free attacks, no Stamina. */
const bossFightLabel = (s: BossSummary): string =>
  s.left > 0 ? t('boss.attackN', { n: s.left }) : t('boss.noAttacks');

/** The boss's card on the prep sheet: the wyrm, its phase, its weakness and the HP left. */
function bossFoe(s: BossSummary): string {
  const weak = bossWeakOf(s.phase);
  const stat = (cls: string, label: string, val: string) =>
    `<span class="lps ${cls}"><small>${esc(label)}</small><b>${esc(val)}</b></span>`;
  return `<div class="lp-foe boss-foe"><canvas class="lp-scene" data-squad="${esc(squadKey('enemy', wyrmSquad()))}" width="400" height="240" aria-hidden="true"></canvas><div class="lp-fi"><b>${esc(t('boss.title', { lv: s.lv }))}</b><span class="lp-weak">${esc(t('boss.weak', { troop: troopName(weak), p: Math.round(bossWeakBonusPct()) }))}</span><div class="lp-stats">${stat('is-hp', t('boss.hp'), fmtN(Math.max(0, s.total - s.dmg)))}${stat('is-pack', t('boss.phase', { n: s.phase, max: BOSS_PHASES }), fmtN(bossPhaseLeft(s.dmg, s.lv)))}</div></div></div>`;
}

/** FIGHT on the boss prep sheet: one attack (the server or the local rules), then the fight. */
function goBoss(h: ScreenHost, boss: BossPrep): void {
  if (ui.busy) return;
  ui.busy = true;
  h.modal.$('lpFight')?.setAttribute('disabled', '');
  const team = teamSlots(h.city.army).filter((x): x is HeroId => !!x);
  h.alliance.attackBoss().then(
    (r) => {
      ui.busy = false;
      if (!r) {
        if (h.modal.isOpen && h.modal.$('lpFight')) h.modal.reopen(boss.back);
        return;
      }
      h.save();
      runBossFight(h, r, team.length ? team : r.team, boss.back);
    },
    () => {
      ui.busy = false;
      if (h.modal.isOpen && h.modal.$('lpFight')) h.modal.reopen(boss.back);
    },
  );
}

/**
 * The boss fight on the battle stage: the lineup against the wyrm for the script's full length.
 * Nobody falls; the wyrm's bar drops by its share of the phase and the damage numbers add up to the
 * damage the rules gave, counted up live over the alliance's HP bar.
 */
export function runBossFight(h: ScreenHost, r: BossAttackResultBody, ids: HeroId[], after: () => void): void {
  const A = h.city.army;
  const plan = bossFightPlan(r);
  const left = ids.map((id, i) =>
    unitHtml(
      `<canvas data-hero="${id}" width="92" height="92"></canvas>`,
      heroName(id),
      t('city.lv', { lvl: A.heroes[id]?.lvl ?? 1 }),
      i,
      'ally',
    ),
  );
  const right = [
    unitHtml(
      `<canvas data-beast="wyrm" width="92" height="92"></canvas>`,
      t('boss.name'),
      t('boss.phase', { n: r.phase, max: BOSS_PHASES }),
      0,
      'enemy',
    ),
  ];
  const pct = (v: number) => Math.max(0, Math.min(100, ((r.total - v) / r.total) * 100));
  const top = `<div class="boss-live" id="bossLive"><div class="boss-bar"><i id="bossBarFill" style="width:${pct(r.before).toFixed(2)}%"></i></div><div class="boss-live-row"><span>${esc(t('boss.hp'))}</span><span>${esc(t('boss.resDmg'))} <b id="bossDmg">0</b></span></div></div>`;
  let landed = 0;
  const show = (n: number) => {
    landed = Math.min(r.dmg, n);
    const el = h.modal.$('bossDmg');
    if (el) el.textContent = fmtN(landed);
    const bar = h.modal.$('bossBarFill');
    if (bar) bar.style.width = `${pct(r.before + landed).toFixed(2)}%`;
  };
  fight(h, {
    kicker: t('boss.fightKicker', { lv: r.lv, n: r.phase }),
    vs: t('boss.vs', { a: fmtN(r.heroPow), troop: troopName(r.weak) }),
    left,
    right,
    allies: ids.map((id) => heroSquad(A, id)),
    enemies: [wyrmSquad()],
    skills: { ally: ids.map((id) => heroSkills(A, id)), enemy: [] },
    pow: { ally: Math.max(1, r.heroPow), enemy: plan.enemyPow },
    share: { ally: heroShares(A, ids), enemy: [1] },
    anim: r.anim,
    win: true,
    endure: plan.end,
    script: bossScript(r.anim, ids.length, plan.end),
    top,
    onHit: (side, n) => {
      if (side === 'enemy') show(landed + n);
    },
    done: () => {
      show(r.dmg);
      showBossResult(h, r, after);
    },
  });
}

function showBossResult(h: ScreenHost, r: BossAttackResultBody, after: () => void): void {
  const box = h.modal.$('bRes');
  if (!box) return;
  const broke = r.defeated
    ? `<p class="boss-broke">${esc(t('boss.down'))}</p><p class="sub">${esc(t('boss.downSub'))}</p>`
    : r.broke.length
      ? `<p class="boss-broke">${esc(t('boss.broke', { n: r.broke[r.broke.length - 1]! }))}</p><p class="sub">${esc(t('boss.brokeSub'))}</p>`
      : '';
  box.innerHTML = `<div id="bossResult"><h2 style="color:#bfe2ff">${esc(t('boss.timeUp'))}</h2><div class="boss-res-dmg"><small>${esc(t('boss.resDmg'))}</small><b id="bossResDmg">${esc(fmtN(r.dmg))}</b></div>${r.newBest ? `<p class="boss-best">${esc(t('boss.newBest'))}</p>` : ''}${broke}<div class="rewards">${lootHtml(bossWire(r.reward))}</div><p class="sub" id="bossResLeft">${esc(t('boss.resLeft', { n: r.left, max: r.boss.max }))}</p><button class="btn ember" id="bBack">${esc(t('army.common.continue'))}</button></div>`;
  h.fillIcons(box);
  const back = h.modal.$('bBack');
  if (back) back.onclick = () => h.modal.reopen(after);
  h.sfx(r.broke.length ? 'win' : 'upgrade');
}

// ------------------------------------------------------------------ arena (M6)

/** The arena tab (prototype `openBattle` arena): rank, points, tickets, team and three opponents. */
function arenaHtml(h: ScreenHost): string {
  if (!h.pvp.online)
    return `<div class="ally-off" aria-disabled="true"><div class="kv"><div><span>${esc(t('arena.rank'))}</span><b>—</b></div><div><span>${esc(t('arena.points'))}</span><b>—</b></div><div><span>${esc(t('arena.tickets'))}</span><b>—</b></div><div><span>${esc(t('army.battle.teamPower'))}</span><b>—</b></div></div><div class="row" style="margin-top:10px"><button class="btn ghost sm" disabled>${esc(t('arena.refresh'))}</button></div></div><div class="ally-note" id="arenaOffline">${esc(t('arena.offline'))}</div>`;
  const a = h.pvp.arenaState;
  if (!a) return `<p class="sub center" id="arenaLoading">${esc(t('arena.loading'))}</p>`;
  const v = arenaView(a, h.city.now());
  const kv = (k: string, val: string, id = '') =>
    `<div><span>${esc(k)}</span><b${id ? ` id="${id}"` : ''}>${esc(val)}</b></div>`;
  const opps = v.opps
    .map(
      (o) =>
        `<div class="li">${o.hero ? `<canvas class="lic" data-hero="${esc(o.hero)}" width="80" height="80"></canvas>` : ''}<div class="grow"><h4>${esc(o.name)}</h4><p>${esc(o.info)}</p></div><button class="btn ${o.cls} sm" data-opp="${o.i}" ${!v.canFight || ui.busy ? 'disabled' : ''}>${esc(t('arena.fight'))}</button></div>`,
    )
    .join('');
  const refresh = v.refreshIn > 0 ? t('arena.refreshIn', { t: fmtT(v.refreshIn) }) : t('arena.refresh');
  return `<div class="kv" id="arenaKv">${kv(t('arena.rank'), v.rank)}${kv(t('arena.points'), v.points)}${kv(t('arena.tickets'), v.tickets + (v.refill ? ' · ' + v.refill : ''), 'arenaTk')}${kv(t('army.battle.teamPower'), v.teamPow)}</div>
    <p class="wc-sm">${esc(v.record)}</p>
    ${v.noTeam ? `<div class="wc-tip">💡 ${esc(t('arena.noTeam'))}</div>` : ''}
    <div class="row" style="margin:8px 0 0"><button class="btn ghost sm" id="teamEdit">${esc(t('army.team.edit'))}</button></div>
    <div class="sec">${esc(t('arena.opps'))}</div><div class="list" id="arenaOpps">${opps}</div>
    <div class="row" style="margin-top:10px"><button class="btn ghost sm" id="refOpp" ${v.refreshIn > 0 ? 'disabled' : ''}>${esc(refresh)}</button></div><div class="note">${esc(t('arena.note'))}</div>`;
}

/** Every half second: the ticket refill and the refresh cooldown count down. */
function arenaTick(h: ScreenHost): void {
  const a = h.pvp.arenaState;
  if (!a) return;
  const v = arenaView(a, h.city.now());
  const tk = h.modal.$('arenaTk');
  const txt = v.tickets + (v.refill ? ' · ' + v.refill : '');
  if (tk && tk.textContent !== txt) tk.textContent = txt;
  const rf = h.modal.$('refOpp') as HTMLButtonElement | null;
  if (rf) {
    const label = v.refreshIn > 0 ? t('arena.refreshIn', { t: fmtT(v.refreshIn) }) : t('arena.refresh');
    if (rf.textContent !== label) rf.textContent = label;
    rf.disabled = v.refreshIn > 0;
  }
}

function wireArena(h: ScreenHost, load: boolean): void {
  if (!h.pvp.online) return;
  const redraw = () => {
    if (h.modal.isOpen && ui.tab === 'arena' && (h.modal.$('arenaKv') ?? h.modal.$('arenaLoading')))
      h.modal.reopen(() => openBattle(h, false));
  };
  if (load) void h.pvp.arena().then((a) => a && redraw());
  const rf = h.modal.$('refOpp') as HTMLButtonElement | null;
  if (rf)
    rf.onclick = () => {
      rf.disabled = true;
      void h.pvp.arenaRefresh().then((a) => {
        if (a) redraw();
        else rf.disabled = false;
      });
    };
  for (const b of h.modal.all('[data-opp]'))
    b.onclick = () => {
      if (ui.busy) return;
      ui.busy = true;
      for (const x of h.modal.all('[data-opp]')) x.setAttribute('disabled', '');
      void h.pvp.arenaBattle(Number(b.dataset.opp)).then((r) => {
        ui.busy = false;
        if (r) runArena(h, r);
        else redraw();
      });
    };
}

/** An arena fight (prototype `runBattle` against heroes), replayed from the server's result. */
export function runArena(h: ScreenHost, r: ArenaBattleResultBody): void {
  const A = h.city.army;
  const ids = r.team;
  const foe = r.opp.heroes;
  const left = ids.map((id, i) =>
    unitHtml(
      `<canvas data-hero="${id}" width="92" height="92"></canvas>`,
      heroName(id),
      t('city.lv', { lvl: A.heroes[id]?.lvl ?? 1 }),
      i,
      'ally',
    ),
  );
  const right = foe.map((x, i) =>
    unitHtml(
      `<canvas data-hero="${x.id}" width="92" height="92"></canvas>`,
      heroName(x.id),
      t('city.lv', { lvl: x.lvl }),
      i,
      'enemy',
    ),
  );
  fight(h, {
    kicker: t('arena.opp', { state: r.opp.state, name: r.opp.name }),
    vs: t('army.battle.vs', { a: fmtN(r.teamPow), b: fmtN(r.opp.pow) }),
    left,
    right,
    allies: ids.map((id) => heroSquad(A, id)),
    enemies: foe.map((x) => rivalSquad(x.id, x.lvl)),
    skills: {
      ally: ids.map((id) => heroSkills(A, id)),
      enemy: foe.map((x) => ({ hero: HERO_SKILLS[x.id] })),
    },
    pow: { ally: r.teamPow, enemy: r.opp.pow },
    anim: r.anim,
    win: r.win,
    done: () => arenaResult(h, r),
  });
}

function arenaResult(h: ScreenHost, r: ArenaBattleResultBody): void {
  const box = h.modal.$('bRes');
  if (!box) return;
  const d = r.delta;
  const items =
    `<span class="it">${esc(t('arena.pts', { d: (d >= 0 ? '+' : '') + d }))}</span>` +
    (r.reward ? itemsHtml({ g: r.reward.g }) : '');
  box.innerHTML = `<h2 style="color:${r.win ? '#ffcf9f' : '#9fdcff'}">${esc(t(r.win ? 'army.battle.victory' : 'army.battle.defeat'))}</h2><div class="rewards" id="arenaRes">${items}</div>${r.win ? '' : `<p class="sub" style="margin:8px 0 14px">${esc(t('army.battle.tryAgain'))}</p>`}<button class="btn ember" id="bBack">${esc(t('army.common.continue'))}</button>`;
  h.fillIcons(box);
  const back = h.modal.$('bBack');
  if (back) back.onclick = () => h.modal.reopen(() => openBattle(h, false));
  h.sfx(r.win ? 'victory' : 'defeat');
  h.save();
}

function goExpedition(h: ScreenHost): void {
  if (ui.busy) return;
  const c = h.city;
  const team = teamSlots(c.army).filter((x): x is HeroId => !!x);
  const stage = c.army.stage;
  ui.busy = true;
  if (h.army.online) {
    const g = h.modal.$('goExp') ?? h.modal.$('lpFight');
    if (g) g.setAttribute('disabled', '');
  }
  h.army.battle().then(
    (r) => {
      ui.busy = false;
      if (!r.win) h.shop.trigger('expedition_loss');
      runBattle(h, r, team.length ? team : r.team, stage);
    },
    () => {
      ui.busy = false;
      if (h.modal.isOpen && (h.modal.$('goExp') ?? h.modal.$('lpFight'))) h.modal.reopen(() => openBattle(h));
    },
  );
}

const unitHtml = (cv: string, name: string, sub: string, i: number, side: string): string =>
  `<div class="unit ${side}" id="u${side}${i}">${cv}<div class="grow"><b>${esc(name)}</b><small>${esc(sub)}</small><div class="hpb"><i id="hp${side}${i}"></i></div></div></div>`;

/** The skills a squad brings to a fight. */
interface SquadSkills {
  hero?: SkillDef;
  army?: SkillDef;
  /** For the skill buttons: the hero's portrait and the troops' picture (`type:tier`). */
  heroId?: HeroId;
  troop?: string;
}

/** A player's hero in a fight: their own skill and their troops' skill. */
function heroSkills(A: ArmyData, id: HeroId): SquadSkills {
  const k = heroTroop(A, id);
  return { hero: HERO_SKILLS[id], army: ARMY_SKILLS[k], heroId: id, troop: `${k}:${troopTier(A, k)}` };
}

const skillName = (sk: SkillDef): string => t(`army.skill.${sk.id}` as I18nKey);
const skillDesc = (sk: SkillDef): string => t(`army.skill.${sk.id}.d` as I18nKey);

interface FightView {
  kicker: string;
  vs: string;
  left: string[];
  right: string[];
  /** The squads on the battle stage (a leader and their troops), and each side's power (for the damage numbers). */
  allies: SquadSpec[];
  enemies: SquadSpec[];
  /** Allies' skills are the player's (a tap or AUTO); the enemy's cast on their own (arena rivals). */
  skills: { ally: SquadSkills[]; enemy: SquadSkills[] };
  pow: { ally: number; enemy: number };
  /** Each squad's share of its side's power (its HP for the damage numbers); even shares when left out. */
  share?: { ally: number[]; enemy: number[] };
  anim: number;
  win: boolean;
  /** A fixed-length fight (the alliance boss): the losers stop at this HP instead of falling. */
  endure?: number;
  /** The blows to play (default: the seeded `battleScript`). */
  script?: BattleHit[];
  /** HTML above the battle stage (the boss's live HP bar and damage counter). */
  top?: string;
  /** Every blow that lands, with the damage number shown for it. */
  onHit?: (side: Side, shown: number) => void;
  done: () => void;
}

/** One blow every this many ms of fight time while the battle stage plays it out (the cards alone go faster). */
const STAGE_TICK_MS = 500;
/** The fight's heartbeat (ms): skills charge, AUTO casts, the next blow comes when its time is up. */
const HEART_MS = 100;
/** Skill charge at the start (share of full): the first skills come a few blows in. */
const START_CHARGE = { hero: 0.3, army: 0.45, rival: 0.15 };
/** Extra charge for a squad that takes a blow (a beaten squad hits back sooner). */
const HIT_CHARGE = 0.06;
/** Arena rivals charge this much slower than the player. */
const RIVAL_SLOW = 1.3;
/** AUTO waits this long between two skills (s), so each one is seen. */
const AUTO_GAP = 0.9;

/** One skill button group under the battle stage: the hero's skill and their troops'. */
function skillGroup(q: SquadSkills, i: number): string {
  const btn = (kind: 'h' | 'a', sk: SkillDef, pic: string) =>
    `<button class="sk sk-${kind}" id="sk-${kind}${i}" data-sk="${kind}${i}" title="${esc(skillName(sk))}: ${esc(skillDesc(sk))}" aria-label="${esc(skillName(sk))}">${pic}<span class="sk-rd">${esc(t('army.skill.ready'))}</span></button>`;
  const parts = [
    q.hero && q.heroId
      ? btn('h', q.hero, `<canvas data-hero="${q.heroId}" width="96" height="96"></canvas>`)
      : '',
    q.army && q.troop
      ? btn('a', q.army, `<canvas data-troop="${esc(q.troop)}" width="72" height="72"></canvas>`)
      : '',
  ].join('');
  const first = q.hero ?? q.army;
  return parts
    ? `<div class="sk-grp">${parts}<small>${first ? esc(skillName(first)) : ''}</small></div>`
    : '';
}

/**
 * The battle sheet (prototype `runBattle`), replayed from a seed: the battle stage plays each blow
 * of the script as an attack between the squads, the unit cards below follow with their HP bars.
 * Each hero and their troops have a skill that charges as the fight goes on: tap its button (or
 * the hero, or their troops, on the stage) when it glows, or turn on AUTO. Skills play out on the
 * stage and land blows from further down the script at once (`BattleReplay`), so the result stays
 * the one the rules decided. Skip jumps to the end.
 */
function fight(h: ScreenHost, f: FightView): void {
  const dock = f.skills.ally.map(skillGroup).join('');
  const spdBtn = `<button class="sk-auto sk-spd${ui.speed > 1 ? ' on' : ''}" id="skSpd" aria-label="${esc(t('army.battle.speed', { n: ui.speed }))}">${ui.speed}×</button>`;
  const dockHtml = dock
    ? `<div class="sk-dock" id="skDock">${dock}<button class="sk-auto${ui.auto ? ' on' : ''}" id="skAuto" aria-pressed="${ui.auto}">${esc(t('army.skill.auto'))}</button>${spdBtn}</div><p class="sk-hint">${esc(t('army.skill.hint'))}</p>`
    : `<div class="sk-dock" id="skDock">${spdBtn}</div>`;
  const html = `<div class="center"><div class="m-kicker">${esc(f.kicker)}</div><h2>${esc(t('army.battle.title'))}</h2><p class="sub">${esc(f.vs)}</p></div>${f.top ?? ''}<canvas class="bstage" id="bStage" aria-hidden="true"></canvas>${dockHtml}<div class="battle staged"><div class="team">${f.left.join('')}</div><div class="vs">${esc(t('army.battle.vsLabel'))}</div><div class="team">${f.right.join('')}</div></div><div class="center" id="bRes"><p class="sub">${esc(t('army.battle.fighting'))}</p><button class="btn ghost sm" id="bSkip">${esc(t('army.battle.skip'))}</button></div>`;
  h.modal.open(html);
  const hits = f.script ?? battleScript(f.anim, f.win, f.left.length, f.right.length).hits;
  const endure = f.endure ?? null;
  const replay = new BattleReplay(hits, f.win, f.left.length, f.right.length, endure);
  const rnd = mulberry32((f.anim ^ 0x2545f491) >>> 0);
  const cv = h.modal.$('bStage') as HTMLCanvasElement | null;
  const stage = cv
    ? new BattleStage(cv, f.allies, f.enemies, {
        victory: t('army.battle.victory'),
        defeat: t('army.battle.defeat'),
        fight: t('army.battle.fightCall'),
        ...(endure !== null ? { end: t('boss.timeUp') } : {}),
      })
    : null;
  const step = stage ? STAGE_TICK_MS : BATTLE_TICK_MS;
  // the fight's clock: everything below (blows, skill charge, AUTO, the stage) runs at this rate
  const rate = () => BATTLE_PACE * ui.speed;
  /** Real ms for `ms` of fight time at the current speed. */
  const real = (ms: number) => ms / rate();
  if (stage) stage.speed = rate();
  // a squad's HP for the damage numbers: its share of its side's power, scaled up (as on the prep sheet)
  const n = { ally: f.left.length, enemy: f.right.length };
  const unitHp = (side: Side, idx: number) =>
    Math.max(10, f.pow[side] * SQUAD_HP * (f.share?.[side][idx] ?? 1 / Math.max(1, n[side])));
  const shown = (side: Side, idx: number, pct: number) =>
    Math.max(1, Math.round((Math.abs(pct) / 100) * unitHp(side, idx)));
  const card = (side: Side, idx: number, hp: number, shake: boolean) => {
    const el = h.modal.$('hp' + side + idx);
    if (el) el.style.width = hp + '%';
    const u = h.modal.$('u' + side + idx);
    if (u && shake) {
      u.classList.remove('hit');
      void u.offsetWidth;
      u.classList.add('hit');
    }
  };

  interface Slot {
    side: Side;
    idx: number;
    kind: 'h' | 'a';
    sk: SkillDef;
    /** Charge 0..1 (ready at 1). */
    p: number;
    slow: number;
    el: HTMLElement | null;
  }
  const slots: Slot[] = [];
  f.skills.ally.forEach((q, i) => {
    if (q.hero)
      slots.push({
        side: 'ally',
        idx: i,
        kind: 'h',
        sk: q.hero,
        p: START_CHARGE.hero,
        slow: 1,
        el: h.modal.$(`sk-h${i}`),
      });
    if (q.army)
      slots.push({
        side: 'ally',
        idx: i,
        kind: 'a',
        sk: q.army,
        p: START_CHARGE.army,
        slow: 1,
        el: h.modal.$(`sk-a${i}`),
      });
  });
  f.skills.enemy.forEach((q, i) => {
    if (q.hero)
      slots.push({
        side: 'enemy',
        idx: i,
        kind: 'h',
        sk: q.hero,
        p: START_CHARGE.rival,
        slow: RIVAL_SLOW,
        el: null,
      });
  });
  const queue: Slot[] = [];
  const alive = (sl: Slot) => (replay.hp[sl.side][sl.idx] ?? 0) > 0;
  const ready = (sl: Slot | undefined) => !!sl && sl.p >= 1 && alive(sl);
  const slotOf = (kind: 'h' | 'a', i: number) =>
    slots.find((x) => x.side === 'ally' && x.kind === kind && x.idx === i);

  let over = false;
  let casting = false;
  let inflight = 0;
  let tick = 0;
  let acc = 0;
  let ft = 0;
  let lastCast = -AUTO_GAP;
  let lastIssue = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let fallback: ReturnType<typeof setTimeout> | undefined;

  const paint = () => {
    for (const sl of slots) {
      if (!sl.el) continue;
      sl.el.style.setProperty('--p', sl.p.toFixed(3));
      sl.el.classList.toggle('ready', !over && ready(sl) && !queue.includes(sl));
      sl.el.classList.toggle('queued', !over && queue.includes(sl));
      sl.el.classList.toggle('dead', !alive(sl));
    }
    if (stage)
      f.skills.ally.forEach((_, i) => {
        const hs = slotOf('h', i);
        const as = slotOf('a', i);
        stage.setReady(
          i,
          !over && ready(hs) && !queue.includes(hs!),
          !over && ready(as) && !queue.includes(as!),
        );
      });
  };

  const end = () => {
    if (over) return;
    over = true;
    clearTimeout(start);
    clearInterval(timer);
    clearTimeout(fallback);
    replay.hp[replay.loser].forEach((_, i) => card(replay.loser, i, endure ?? 0, false));
    stage?.finish(f.win, endure === null);
    paint();
    setTimeout(
      () => {
        if (h.modal.$('bRes')) f.done();
        else stage?.stop();
      },
      stage ? real(900) : 0,
    );
  };

  const blow = () => {
    const b = replay.next();
    tick++;
    if (!b) return;
    const foe = other(b.side);
    const att = replay.alive(foe);
    const a = att.length ? att[(tick * 5 + b.idx) % att.length]! : -1;
    inflight++;
    lastIssue = ft;
    let landed = false;
    const impact = () => {
      if (landed) return;
      landed = true;
      inflight = Math.max(0, inflight - 1);
      if (over) return;
      card(b.side, b.idx, b.hp, true);
      f.onHit?.(b.side, shown(b.side, b.idx, b.dmg));
      // marksmen's blows land as arrows, the rest as blades and blows
      h.sfx(a >= 0 && (foe === 'ally' ? f.allies : f.enemies)[a]?.troop === 'bow' ? 'arrow' : 'hit');
      stage?.setGuard(b.side, replay.guarded(b.side));
      for (const sl of slots)
        if (sl.side === b.side && sl.idx === b.idx) sl.p = Math.min(1, sl.p + HIT_CHARGE);
    };
    if (stage && a >= 0)
      stage.attack(foe, a, b.side, b.idx, b.hp, shown(b.side, b.idx, b.dmg), b.dmg > 22, step / 1000, impact);
    else impact();
  };

  const cast = (sl: Slot) => {
    sl.p = 0;
    casting = true;
    lastCast = ft;
    const res = replay.cast(sl.side, sl.sk, rnd);
    const heals = res.heals.filter((b) => b.dmg < 0);
    const targets = [...res.blows, ...res.heals].map((b) => ({ side: b.side, idx: b.idx }));
    h.sfx(sl.kind === 'h' ? 'ult' : 'whoosh');
    let landed = false;
    const land = () => {
      if (landed) return;
      landed = true;
      clearTimeout(fallback);
      setTimeout(() => (casting = false), real(280));
      if (over) return;
      for (const b of res.blows) {
        stage?.blowAt(b.side, b.idx, b.hp, shown(b.side, b.idx, b.dmg));
        card(b.side, b.idx, b.hp, true);
        f.onHit?.(b.side, shown(b.side, b.idx, b.dmg));
      }
      for (const b of heals) {
        stage?.healAt(b.side, b.idx, b.hp, shown(b.side, b.idx, b.dmg));
        card(b.side, b.idx, b.hp, false);
      }
      if (sl.sk.kind === 'guard') stage?.setGuard(sl.side, replay.guarded(sl.side));
      if (sl.sk.kind === 'stun') stage?.stun(other(sl.side), 1.6);
      if (res.blows.length) h.sfx('hit');
    };
    // the stage lands it when its picture does; this is the backstop (a hidden tab, no canvas)
    fallback = setTimeout(land, stage ? real(1600) : 0);
    stage?.skill(sl.side, sl.idx, sl.sk.fx, skillName(sl.sk), targets, land);
  };

  const beat = () => {
    if (!h.modal.$('bRes')) {
      clearInterval(timer);
      clearTimeout(fallback);
      stage?.stop();
      return;
    }
    if (over) return;
    const dt = (HEART_MS / 1000) * rate();
    ft += dt;
    // a blow whose picture never came (a squad gone mid-swing) does not hold the fight up
    if (inflight > 0 && ft - lastIssue > 2.5) inflight = 0;
    for (const sl of slots)
      if (alive(sl) && sl.p < 1) sl.p = Math.min(1, sl.p + dt / (sl.sk.charge * sl.slow));
    if (!casting && !queue.length && ft - lastCast >= AUTO_GAP) {
      const a = slots.find((sl) => ready(sl) && (sl.side === 'enemy' || ui.auto));
      if (a) queue.push(a);
    }
    if (!casting && inflight === 0 && queue.length && !replay.done) {
      const sl = queue.shift()!;
      if (ready(sl)) cast(sl);
    }
    if (!casting) {
      acc += HEART_MS * rate();
      if (acc >= step && !replay.done) {
        acc -= step;
        blow();
      }
    }
    paint();
    if (replay.done && !casting && inflight === 0) {
      clearInterval(timer);
      setTimeout(end, stage ? real(350) : 0); // let the last blow sink in
    }
  };

  /** A tap on a skill (its button, or the hero / their troops on the stage). */
  const tryCast = (kind: 'h' | 'a', i: number) => {
    const sl = slotOf(kind, i);
    if (!sl || over || !alive(sl)) return;
    if (sl.p < 1) {
      sl.el?.classList.remove('nope');
      void sl.el?.offsetWidth;
      sl.el?.classList.add('nope');
      return;
    }
    if (!queue.includes(sl)) queue.push(sl);
    paint();
  };
  for (const el of h.modal.all('[data-sk]'))
    el.onclick = () => {
      const k = el.dataset.sk ?? '';
      tryCast(k[0] === 'a' ? 'a' : 'h', Number(k.slice(1)));
    };
  if (cv && stage)
    cv.addEventListener('pointerdown', (e) => {
      const r = cv.getBoundingClientRect();
      const p = stage.pick(e.clientX - r.left, e.clientY - r.top);
      if (p && p.side === 'ally') tryCast(p.part === 'lead' ? 'h' : 'a', p.idx);
    });
  const autoBtn = h.modal.$('skAuto');
  if (autoBtn)
    autoBtn.onclick = () => {
      ui.auto = !ui.auto;
      saveAuto(ui.auto);
      autoBtn.classList.toggle('on', ui.auto);
      autoBtn.setAttribute('aria-pressed', String(ui.auto));
      h.sfx('ui');
    };
  const spd = h.modal.$('skSpd');
  if (spd)
    spd.onclick = () => {
      ui.speed = nextSpeed(ui.speed);
      saveSpeed(ui.speed);
      if (stage) stage.speed = rate();
      spd.textContent = `${ui.speed}×`;
      spd.classList.toggle('on', ui.speed > 1);
      spd.setAttribute('aria-label', t('army.battle.speed', { n: ui.speed }));
      h.sfx('ui');
    };
  paint();
  // the armies march in first
  const start = setTimeout(
    () => {
      if (!over) timer = setInterval(beat, HEART_MS);
    },
    real(stage?.introMs ?? 0),
  );
  const skip = h.modal.$('bSkip');
  if (skip)
    skip.onclick = () => {
      if (over) return;
      clearTimeout(start);
      clearInterval(timer);
      clearTimeout(fallback);
      const fin = replay.final();
      stage?.skipTo(fin);
      for (const side of ['ally', 'enemy'] as const) fin[side].forEach((v, i) => card(side, i, v, false));
      end();
    };
}

/** The battle animation (prototype `runBattle`), replayed from the result's seed. */
export function runBattle(h: ScreenHost, r: ExpeditionResult, ids: HeroId[], stage: number): void {
  const A = h.city.army;
  const beasts = stageBeasts(stage);
  const left = ids.map((id, i) =>
    unitHtml(
      `<canvas data-hero="${id}" width="92" height="92"></canvas>`,
      heroName(id),
      t('city.lv', { lvl: A.heroes[id]?.lvl ?? 1 }),
      i,
      'ally',
    ),
  );
  const right = beasts.map((b, i) =>
    unitHtml(`<canvas data-beast="${b}" width="92" height="92"></canvas>`, t(BEAST_KEY[b]), '', i, 'enemy'),
  );
  fight(h, {
    kicker: t(r.boss ? 'army.battle.stageBoss' : 'army.battle.stageN', { n: stage }),
    vs: t('army.battle.vs', { a: fmtN(r.teamPow), b: fmtN(r.enemyPow) }),
    left,
    right,
    allies: ids.map((id) => heroSquad(A, id)),
    enemies: beasts.map((b) => beastSquad(b, stage)),
    skills: { ally: ids.map((id) => heroSkills(A, id)), enemy: [] },
    pow: { ally: r.teamPow, enemy: r.enemyPow },
    share: { ally: heroShares(A, ids), enemy: beastShares(stage) },
    anim: r.anim,
    win: r.win,
    done: () => showResult(h, r),
  });
}

function showResult(h: ScreenHost, r: ExpeditionResult): void {
  const box = h.modal.$('bRes');
  if (!box) return;
  const rw = r.reward;
  const items = rw ? itemsHtml({ t: rw.t, g: rw.g, sh: rw.sh }, shardName) : '';
  box.innerHTML = `<h2 style="color:${r.win ? '#ffcf9f' : '#9fdcff'}">${esc(t(r.win ? 'army.battle.victory' : 'army.battle.defeat'))}</h2>${r.win ? `<div class="rewards">${items}</div>` : `<p class="sub" style="margin:8px 0 14px">${esc(t('army.battle.tryAgain'))}</p>`}<button class="btn ember" id="bBack">${esc(t('army.common.continue'))}</button>`;
  h.fillIcons(box);
  const back = h.modal.$('bBack');
  if (back) back.onclick = () => h.modal.reopen(() => openBattle(h));
  h.sfx(r.win ? 'victory' : 'defeat');
}
