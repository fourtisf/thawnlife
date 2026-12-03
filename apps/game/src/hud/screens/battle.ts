/**
 * Battle screen (prototype openBattle / runBattle / afkBox): the expedition with its AFK camp,
 * stage, energy, team power against the frost beasts, tap-to-swap team slots and the battle
 * animation. The Arena tab waits for real PvP (M6).
 */
import { GAME_DATA, t } from '@thawline/content';
import type { ExpeditionResult, HeroId } from '@thawline/shared';
import {
  BATTLE_TICK_MS,
  afkView,
  battleScript,
  battleView,
  stageBeasts,
  swapSlot,
  teamSlots,
  type BeastKind,
} from '../army-model';
import { esc, fmtN, fmtT, itemsHtml } from '../format';
import type { ScreenHost } from './host';

type Tab = 'exp' | 'arena';
const ui = { tab: 'exp' as Tab, busy: false };

const BEAST_KEY: Record<BeastKind, 'army.beast.wolf' | 'army.beast.wraith' | 'army.beast.titan'> = {
  wolf: 'army.beast.wolf',
  wraith: 'army.beast.wraith',
  titan: 'army.beast.titan',
};

const heroName = (id: string): string => GAME_DATA.heroes[id as HeroId]?.name ?? id;
const shardName = (id: string): string => heroName(id).split(' ')[0] ?? id;

function afkBox(h: ScreenHost): string {
  const c = h.city;
  const v = afkView(c.army, c.now(), c.pacing.afkMaxHours);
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

export function openBattle(h: ScreenHost): void {
  const c = h.city;
  const tab = ui.tab;
  const energy = c.army.energy;
  const tabs = `<div class="tabs"><button class="tab ${tab === 'exp' ? 'on' : ''}" data-btab="exp">${esc(t('army.battle.tabExp'))}</button><button class="tab ${tab === 'arena' ? 'on' : ''}" data-btab="arena">${esc(t('army.battle.tabArena'))}</button></div>`;
  let body: string;
  if (tab === 'exp') {
    const v = battleView(c.army, c.vipLv(), c.pacing);
    const kv = (a: string, b: string | number, st = '') =>
      `<div><span>${esc(a)}</span><b${st ? ` style="${st}"` : ''}>${esc(b)}</b></div>`;
    body = `${afkBox(h)}<div class="kv">${kv(t('army.battle.stage'), v.stage + (v.boss ? ' · ' + t('army.battle.boss') : ''))}${kv(t('army.battle.energy'), `${v.energy} / ${v.cap}`)}${kv(t('army.battle.teamPower'), fmtN(v.teamPow))}${kv(t('army.battle.beasts'), fmtN(v.enemyPow), `color:${v.teamPow >= v.enemyPow ? '#b8ffe0' : '#ff9cad'}`)}</div>
    <div class="sec">${esc(t('army.battle.team'))}</div><div class="team">${teamHtml(h)}</div><div class="row" style="margin-top:14px"><button class="btn ember" id="goExp" ${!v.canBattle || ui.busy ? 'disabled' : ''}>${esc(t('army.battle.go'))}</button></div>
    <div class="note">${esc(t(v.boss ? 'army.battle.rewardsBoss' : 'army.battle.rewards', { t: fmtT(v.regenSec) }))}</div>`;
  } else {
    body = `<div class="feat"><h3>${esc(t('army.arena.title'))}</h3><div style="color:#ffe6d2;font:500 12.5px Inter,system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif">${esc(t('army.arena.text'))}</div></div>`;
  }
  const html = `<div class="m-kicker">${esc(t('army.battle.kicker'))}</div><h2>${esc(t(tab === 'exp' ? 'army.battle.expTitle' : 'army.battle.arenaTitle'))}</h2>${tabs}${body}`;
  h.modal.open(html, null, () => {
    // energy regenerates in the paused tick (updArmy); show it as it arrives
    if (ui.tab === 'exp' && h.modal.$('goExp') && c.army.energy !== energy)
      h.modal.reopen(() => openBattle(h));
  });
  const reopen = () => h.modal.reopen(() => openBattle(h));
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
  for (const el of h.modal.all('[data-slot]'))
    el.onclick = () => {
      const ids = swapSlot(c.army, Number(el.dataset.slot));
      if (ids && h.army.act({ t: 'heroes.team', ids })) reopen();
    };
  const g = h.modal.$('goExp');
  if (g) g.onclick = () => goExpedition(h);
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
      runBattle(h, r, team.length ? team : r.team, stage);
    },
    () => {
      ui.busy = false;
      if (h.modal.isOpen && h.modal.$('goExp')) h.modal.reopen(() => openBattle(h));
    },
  );
}

/** The battle animation (prototype `runBattle`), replayed from the result's seed. */
export function runBattle(h: ScreenHost, r: ExpeditionResult, ids: HeroId[], stage: number): void {
  const A = h.city.army;
  const beasts = stageBeasts(stage);
  const unit = (cv: string, name: string, sub: string, i: number, side: string) =>
    `<div class="unit ${side}" id="u${side}${i}">${cv}<div class="grow"><b>${esc(name)}</b><small>${esc(sub)}</small><div class="hpb"><i id="hp${side}${i}"></i></div></div></div>`;
  const left = ids
    .map((id, i) =>
      unit(
        `<canvas data-hero="${id}" width="92" height="92"></canvas>`,
        heroName(id),
        t('city.lv', { lvl: A.heroes[id]?.lvl ?? 1 }),
        i,
        'ally',
      ),
    )
    .join('');
  const right = beasts
    .map((b, i) =>
      unit(`<canvas data-beast="${b}" width="92" height="92"></canvas>`, t(BEAST_KEY[b]), '', i, 'enemy'),
    )
    .join('');
  const name = t(r.boss ? 'army.battle.stageBoss' : 'army.battle.stageN', { n: stage });
  const html = `<div class="center"><div class="m-kicker">${esc(name)}</div><h2>${esc(t('army.battle.title'))}</h2><p class="sub">${esc(t('army.battle.vs', { a: fmtN(r.teamPow), b: fmtN(r.enemyPow) }))}</p></div><div class="battle"><div class="team">${left}</div><div class="vs">${esc(t('army.battle.vsLabel'))}</div><div class="team">${right}</div></div><div class="center" id="bRes"><p class="sub">${esc(t('army.battle.fighting'))}</p></div>`;
  h.modal.open(html);
  const script = battleScript(r.anim, r.win, ids.length, beasts.length);
  const loser = r.win ? 'enemy' : 'ally';
  let tick = 0;
  const timer = setInterval(() => {
    if (!h.modal.$('bRes')) {
      clearInterval(timer);
      return;
    }
    const hit = script.hits[tick++];
    if (hit) {
      const el = h.modal.$('hp' + hit.side + hit.idx);
      if (el) el.style.width = hit.hp + '%';
      const u = h.modal.$('u' + hit.side + hit.idx);
      if (u) {
        u.classList.remove('hit');
        void u.offsetWidth;
        u.classList.add('hit');
      }
      h.sfx('hit');
    }
    if (tick < script.hits.length) return;
    clearInterval(timer);
    script.hp[loser].forEach((_, i) => {
      const el = h.modal.$('hp' + loser + i);
      if (el) el.style.width = '0%';
    });
    showResult(h, r);
  }, BATTLE_TICK_MS);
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
