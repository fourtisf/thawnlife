/**
 * Battle screen (prototype openBattle / runBattle / afkBox): the expedition with its AFK camp,
 * stage, energy, team power against the frost beasts, tap-to-swap team slots and the battle
 * animation. The Cross-State Arena tab (M6) fights other states' teams on the server; local play
 * shows it greyed out under a "needs a connection" note.
 */
import { ARMY, GAME_DATA, t } from '@thawline/content';
import {
  stagePow,
  teamPow,
  winChance,
  type ArenaBattleResultBody,
  type ArmyData,
  type ExpeditionResult,
  type HeroId,
} from '@thawline/shared';
import {
  BATTLE_TICK_MS,
  afkView,
  battleScript,
  battleView,
  beastSquad,
  heroSquad,
  pickCards,
  rivalSquad,
  stageBeasts,
  strongestTeam,
  teamSlots,
  togglePick,
  troopName,
  type BeastKind,
  type SquadSpec,
} from '../army-model';
import { BattleStage, type Side } from '../battle-stage';
import { esc, fmtN, fmtT, itemsHtml } from '../format';
import { arenaView } from '../pvp-model';
import { guideCard, wireGuide } from './guide';
import type { ScreenHost } from './host';

type Tab = 'exp' | 'arena';
const ui = { tab: 'exp' as Tab, busy: false, draft: null as HeroId[] | null };

const BEAST_KEY: Record<BeastKind, 'army.beast.wolf' | 'army.beast.wraith' | 'army.beast.titan'> = {
  wolf: 'army.beast.wolf',
  wraith: 'army.beast.wraith',
  titan: 'army.beast.titan',
};

const heroName = (id: string): string => GAME_DATA.heroes[id as HeroId]?.name ?? id;
const shardName = (id: string): string => heroName(id).split(' ')[0] ?? id;

function afkBox(h: ScreenHost): string {
  const c = h.city;
  const v = afkView(c.army, c.now(), c.pacing.afkMaxHours, c.kindLvl('outpost'));
  const status = v.full ? t('army.afk.full') : t('army.afk.loot', { t: fmtT(v.hours * 3600) });
  return `<div class="afk"><div class="afk-l"><span class="m-kicker">${esc(t('army.afk.kicker'))}</span><b>${esc(status)}</b><div class="tbar"><i style="width:${v.pct}%"></i></div><small>${esc(t('army.afk.sub', { stage: c.army.stage, h: c.pacing.afkMaxHours }))}</small></div><div class="afk-r"><div class="items" style="margin:0">${itemsHtml(v.loot) || `<span class="wc-sm">${esc(t('army.afk.nothing'))}</span>`}</div><button class="btn ember sm" id="afkGo" ${v.any ? '' : 'disabled'}>${esc(t('army.afk.collect'))}</button></div></div>`;
}

function teamHtml(h: ScreenHost): string {
  const A = h.city.army;
  const owned = Object.values(A.heroes).filter((x) => x && x.stars > 0).length;
  return teamSlots(A)
    .map((id, i) => {
      const s = id ? A.heroes[id] : undefined;
      return id && s
        ? `<div class="unit slot" data-slot="${i}"><canvas data-hero="${id}" width="92" height="92"></canvas><div class="grow"><b>${esc(heroName(id))}</b><small>${'★'.repeat(s.stars)} ${esc(t('city.lv', { lvl: s.lvl }))}</small></div></div>`
        : `<div class="unit empty slot" data-slot="${i}">${esc(t(owned > i ? 'army.battle.tapToAdd' : 'army.battle.recruitMore'))}</div>`;
    })
    .join('');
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
    const kv = (a: string, b: string | number, st = '') =>
      `<div><span>${esc(a)}</span><b${st ? ` style="${st}"` : ''}>${esc(b)}</b></div>`;
    const guide = guideCard('battle', t('army.guide.battle.title'), [
      { ic: '👥', text: t('army.guide.battle.1', { n: ARMY.heroes.teamSize }), go: 'team' },
      { ic: '⚡', text: t('army.guide.battle.2') },
      { ic: '🎁', text: t('army.guide.battle.3', { k: ARMY.expedition.bossEvery }) },
      { ic: '⬆️', text: t('army.guide.battle.4'), go: 'heroes' },
    ]);
    body = `${guide}${afkBox(h)}<div class="kv">${kv(t('army.battle.stage'), v.stage + (v.boss ? ' · ' + t('army.battle.boss') : ''))}${kv(t('army.battle.energy'), `${v.energy} / ${v.cap}`)}${kv(t('army.battle.teamPower'), fmtN(v.teamPow))}${kv(t('army.battle.beasts'), fmtN(v.enemyPow), `color:${v.teamPow >= v.enemyPow ? '#b8ffe0' : '#ff9cad'}`)}${kv(t('army.battle.chance'), pctOf(v.chance), `color:${chanceCol(v.chance)}`)}</div>${v.team.length && v.chance < 0.5 ? weakTip(c.tomes) : ''}
    <div class="sec sec-row"><span>${esc(t('army.battle.team'))}</span><button class="btn ghost sm" id="teamEdit">${esc(t('army.team.edit'))}</button></div><div class="team">${teamHtml(h)}</div><div class="row" style="margin-top:14px"><button class="btn ember" id="goExp" ${!v.canBattle || ui.busy ? 'disabled' : ''}>${esc(t('army.battle.go'))}</button></div>
    <div class="note">${esc(t(v.boss ? 'army.battle.rewardsBoss' : 'army.battle.rewards', { t: fmtT(v.regenSec) }))}</div>`;
  } else body = arenaHtml(h);
  const html = `<div class="m-kicker">${esc(t('army.battle.kicker'))}</div><h2>${esc(t(tab === 'exp' ? 'army.battle.expTitle' : 'army.battle.arenaTitle'))}</h2>${tabs}${body}`;
  h.modal.open(html, null, () => {
    // energy regenerates in the paused tick (updArmy); show it as it arrives
    if (ui.tab === 'exp' && h.modal.$('goExp') && c.army.energy !== energy)
      h.modal.reopen(() => openBattle(h));
    if (ui.tab === 'arena') arenaTick(h);
  });
  const reopen = () => h.modal.reopen(() => openBattle(h));
  wireGuide(
    h.modal,
    {
      team: () => openTeamPicker(h),
      heroes: () => {
        h.sfx('ui');
        h.openHeroes();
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
  // the team is the player's pick: a slot or the button opens the team picker
  for (const el of [...h.modal.all('[data-slot]'), h.modal.$('teamEdit')])
    if (el) el.onclick = () => openTeamPicker(h);
  const g = h.modal.$('goExp');
  if (g) g.onclick = () => goExpedition(h);
  const wk = h.modal.$('weakGo');
  if (wk)
    wk.onclick = () => {
      h.sfx('ui');
      h.openHeroes();
    };
  if (tab === 'arena') wireArena(h, load);
}

/** A win chance as a whole percent. */
const pctOf = (p: number): string => `${Math.round(p * 100)}%`;
/** Green when the team is the favourite, amber for a fair fight, red when it will likely lose. */
const chanceCol = (p: number): string => (p >= 0.6 ? '#b8ffe0' : p >= 0.35 ? '#ffd98a' : '#ff9cad');

/** Under a team that will likely lose: how to make it stronger, with a way there. */
const weakTip = (tomes: number): string =>
  `<div class="weak-tip"><p>${esc(t('army.battle.weak', { n: fmtN(tomes) }))}</p><button class="btn ember sm" id="weakGo">${esc(t('army.battle.strengthen'))}</button></div>`;

// ------------------------------------------------------------------ team picker

/**
 * Choose the battle team: the chosen heroes in their slots on top, every owned hero below
 * (strongest first) to tap in or out, the team's power against the next stage, a one-tap
 * "strongest" suggestion, then confirm (saved as the team for trips and the arena).
 */
export function openTeamPicker(h: ScreenHost): void {
  const A: ArmyData = h.city.army;
  const size = ARMY.heroes.teamSize;
  const draft = (ui.draft ??= teamSlots(A).filter((x): x is HeroId => !!x));
  const cards = pickCards(A, draft);
  const pow = teamPow(A, draft);
  const foe = stagePow(A.stage);
  const chance = draft.length ? winChance(pow, foe) : 0;
  const slots = Array.from({ length: size }, (_, i) => {
    const id = draft[i];
    return id
      ? `<button class="tp-slot on" data-unpick="${id}"><canvas data-hero="${id}" width="112" height="112"></canvas><span class="tp-n">${i + 1}</span><b>${esc(heroName(id).split(' ')[0] ?? id)}</b></button>`
      : `<div class="tp-slot"><span class="tp-plus">+</span><b>${esc(t('army.team.empty'))}</b></div>`;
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
  const html = `<div class="m-kicker">${esc(t('army.team.kicker', { n: A.stage }))}</div><h2>${esc(t('army.team.title'))}</h2>
    <div class="tp-slots">${slots}</div>
    <div class="kv"><div><span>${esc(t('army.battle.teamPower'))}</span><b id="tpPow">${esc(fmtN(pow))}</b></div><div><span>${esc(t('army.battle.beasts'))}</span><b style="color:${pow >= foe ? '#b8ffe0' : '#ff9cad'}">${esc(fmtN(foe))}</b></div><div><span>${esc(t('army.battle.chance'))}</span><b id="tpChance" style="color:${chanceCol(chance)}">${pctOf(chance)}</b></div></div>
    <p class="wc-sm tp-note">${esc(note)}</p>
    <div class="heroes tp-grid">${grid}</div>
    <div class="row"><button class="btn ghost" id="tpBack">${esc(t('army.team.back'))}</button><button class="btn ghost" id="tpAuto">${esc(t('army.team.auto'))}</button><button class="btn ember" id="tpOk" ${draft.length ? '' : 'disabled'}>${esc(t('army.team.ok'))}</button></div>`;
  h.modal.open(html);
  const redraw = () => h.modal.reopen(() => openTeamPicker(h));
  const set = (ids: HeroId[]) => {
    ui.draft = ids;
    redraw();
  };
  for (const el of h.modal.all('[data-pick]'))
    el.onclick = () => {
      const id = el.dataset.pick as HeroId;
      if (!draft.includes(id) && draft.length >= size) {
        h.toast(t('army.team.full'), 'bad');
        return;
      }
      set(togglePick(draft, id, size));
    };
  for (const el of h.modal.all('[data-unpick]'))
    el.onclick = () => set(draft.filter((x) => x !== el.dataset.unpick));
  const auto = h.modal.$('tpAuto');
  if (auto) auto.onclick = () => set(strongestTeam(A));
  const back = h.modal.$('tpBack');
  if (back)
    back.onclick = () => {
      ui.draft = null;
      h.modal.reopen(() => openBattle(h, false));
    };
  const ok = h.modal.$('tpOk');
  if (ok)
    ok.onclick = () => {
      if (!draft.length || !h.army.act({ t: 'heroes.team', ids: draft })) return;
      ui.draft = null;
      h.toast(t('army.team.saved'), 'ember');
      h.modal.reopen(() => openBattle(h, false));
    };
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
  h.sfx(r.win ? 'win' : 'hurt');
  h.save();
}

function goExpedition(h: ScreenHost): void {
  if (ui.busy) return;
  const c = h.city;
  const team = teamSlots(c.army).filter((x): x is HeroId => !!x);
  const stage = c.army.stage;
  ui.busy = true;
  if (h.army.online) {
    const g = h.modal.$('goExp');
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
      if (h.modal.isOpen && h.modal.$('goExp')) h.modal.reopen(() => openBattle(h));
    },
  );
}

const unitHtml = (cv: string, name: string, sub: string, i: number, side: string): string =>
  `<div class="unit ${side}" id="u${side}${i}">${cv}<div class="grow"><b>${esc(name)}</b><small>${esc(sub)}</small><div class="hpb"><i id="hp${side}${i}"></i></div></div></div>`;

interface FightView {
  kicker: string;
  vs: string;
  left: string[];
  right: string[];
  /** The squads on the battle stage (a leader and their troops), and each side's power (for the damage numbers). */
  allies: SquadSpec[];
  enemies: SquadSpec[];
  pow: { ally: number; enemy: number };
  anim: number;
  win: boolean;
  done: () => void;
}

/** One hit every this many ms while the battle stage plays it out (the cards alone go faster). */
const STAGE_TICK_MS = 460;

/**
 * The battle sheet (prototype `runBattle`), replayed from a seed: the battle stage plays each hit
 * as an attack between the fighters, the unit cards below follow with their HP bars. Skip jumps
 * to the end.
 */
function fight(h: ScreenHost, f: FightView): void {
  const html = `<div class="center"><div class="m-kicker">${esc(f.kicker)}</div><h2>${esc(t('army.battle.title'))}</h2><p class="sub">${esc(f.vs)}</p></div><canvas class="bstage" id="bStage" aria-hidden="true"></canvas><div class="battle staged"><div class="team">${f.left.join('')}</div><div class="vs">${esc(t('army.battle.vsLabel'))}</div><div class="team">${f.right.join('')}</div></div><div class="center" id="bRes"><p class="sub">${esc(t('army.battle.fighting'))}</p><button class="btn ghost sm" id="bSkip">${esc(t('army.battle.skip'))}</button></div>`;
  h.modal.open(html);
  const script = battleScript(f.anim, f.win, f.left.length, f.right.length);
  const loser: Side = f.win ? 'enemy' : 'ally';
  const cv = h.modal.$('bStage') as HTMLCanvasElement | null;
  const stage = cv
    ? new BattleStage(cv, f.allies, f.enemies, {
        victory: t('army.battle.victory'),
        defeat: t('army.battle.defeat'),
        fight: t('army.battle.fightCall'),
      })
    : null;
  const step = stage ? STAGE_TICK_MS : BATTLE_TICK_MS;
  const hpNow = { ally: f.left.map(() => 100), enemy: f.right.map(() => 100) };
  // a unit's "HP" for the damage numbers: its share of its side's power, scaled up
  const unitHp = {
    ally: Math.max(10, (f.pow.ally * 4) / Math.max(1, f.left.length)),
    enemy: Math.max(10, (f.pow.enemy * 4) / Math.max(1, f.right.length)),
  };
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
  let tick = 0;
  let over = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  const end = () => {
    if (over) return;
    over = true;
    clearTimeout(start);
    clearInterval(timer);
    script.hp[loser].forEach((_, i) => card(loser, i, 0, false));
    stage?.finish(f.win);
    setTimeout(
      () => {
        if (h.modal.$('bRes')) f.done();
        else stage?.stop();
      },
      stage ? 900 : 0,
    );
  };
  const blow = () => {
    if (!h.modal.$('bRes')) {
      clearInterval(timer);
      stage?.stop();
      return;
    }
    const hit = script.hits[tick++];
    if (hit) {
      const prev = hpNow[hit.side][hit.idx] ?? 100;
      hpNow[hit.side][hit.idx] = hit.hp;
      const other: Side = hit.side === 'ally' ? 'enemy' : 'ally';
      const alive = hpNow[other].map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
      const att = alive.length ? alive[(tick * 5 + hit.idx) % alive.length]! : -1;
      const dmg = Math.max(1, Math.round(((prev - hit.hp) / 100) * unitHp[hit.side]));
      const impact = () => {
        card(hit.side, hit.idx, hit.hp, true);
        h.sfx('hit');
      };
      if (stage && att >= 0)
        stage.attack(other, att, hit.side, hit.idx, hit.hp, dmg, prev - hit.hp > 22, step / 1000, impact);
      else impact();
    }
    if (tick < script.hits.length || over) return;
    clearInterval(timer);
    setTimeout(end, stage ? step : 0); // let the last blow land
  };
  // the armies march in first
  const start = setTimeout(() => {
    if (!over) timer = setInterval(blow, step);
  }, stage?.introMs ?? 0);
  const skip = h.modal.$('bSkip');
  if (skip)
    skip.onclick = () => {
      if (over) return;
      clearTimeout(start);
      clearInterval(timer);
      stage?.skipTo(script.hp);
      for (const side of ['ally', 'enemy'] as const)
        script.hp[side].forEach((v, i) => card(side, i, v, false));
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
    pow: { ally: r.teamPow, enemy: r.enemyPow },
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
  h.sfx(r.win ? 'win' : 'hurt');
}
