/**
 * City screens (prototype openBuilding, openBuildMenu, openResearch, openSurvivors, openLaws,
 * speedBtns / wireSpeed, cityTabs, hopeBox). All text via i18n; names come from `dataText`.
 */
import { CITY, GAME_DATA, dataText, en, t, type I18nKey, type ResearchId } from '@thawline/content';
import { researchSeconds, researchStep } from '@thawline/shared';
import {
  bLvlMax,
  buildPlot,
  busyBuilders,
  freeMs,
  freePylCount,
  freePylLimit,
  gemCostFor,
  lawCooldownMs,
  maxBuilders,
  nextPylonCost,
  placePylon,
  remainMs,
  setRole,
  signLaw,
  speedUp,
  startResearch,
  startUpgrade,
  upCost,
  upTime,
  type SpeedKind,
} from '../../sim/actions';
import { survivorKey } from '../../render/painters';
import { builderJobs, builderSlots, canBuyBuilder } from '../builders-model';
import {
  SHOP_TABS,
  readyCount,
  shopCards,
  shopSections,
  type ShopCard,
  type ShopSection,
  type ShopTabId,
} from '../build-shop-model';
import { builderFace } from '../builder-face';
import type { City } from '../../sim/city';
import type { BuildTimer, Building, Item, ResearchQueue } from '../../sim/types';
import { MAX_LOOK_LV, ascendCount, buildingTier, lookStep, pieceKeyAt } from '../../sim/tier';
import { canAffordHave, costHtml, esc, fmtDec, fmtN, fmtT, icI } from '../format';
import { buildingActNow, buildingEffect, cityHopeMul, cityHopeTarget, type BuildingAct } from '../model';
import type { ScreenHost } from './host';

type Tab = 'build' | 'surv' | 'laws';

function cityTabs(a: Tab): string {
  const tab = (id: Tab, key: 'city.tab.buildings' | 'city.tab.survivors' | 'city.tab.laws') =>
    `<button class="tab ${a === id ? 'on' : ''}" data-ct2="${id}">${esc(t(key))}</button>`;
  return `<div class="tabs">${tab('build', 'city.tab.buildings')}${tab('surv', 'city.tab.survivors')}${tab('laws', 'city.tab.laws')}</div>`;
}

function wireCityTabs(h: ScreenHost): void {
  for (const b of h.modal.all('[data-ct2]'))
    b.onclick = () => {
      const k = b.dataset.ct2;
      if (k === 'build') h.openBuildMenu();
      else if (k === 'surv') h.openSurvivors();
      else h.openLaws();
    };
}

function hopeBox(h: ScreenHost): string {
  const c = h.city;
  const v = Math.round(c.hope);
  const tg = Math.round(cityHopeTarget(c));
  const trend = tg > v ? t('city.hope.rising') : tg < v ? t('city.hope.falling') : t('city.hope.steady');
  return `<div class="hopebox"><div class="hb-l"><span class="m-kicker">${esc(t('city.hope.title'))}</span><b class="${v < 30 ? 'low' : v > 70 ? 'high' : ''}">${v}</b><small>${esc(trend)} → ${tg}</small></div><div class="grow"><div class="tbar hope"><i style="width:${v}%"></i></div><p class="wc-sm">${esc(t('city.hope.note', { m: fmtDec(cityHopeMul(c), 2) }))}</p></div></div>`;
}

const have = (h: ScreenHost) => ({ wood: h.city.wood, coal: h.city.coal, meat: h.city.meat });

function speedBtns(h: ScreenHost, bd: BuildTimer | ResearchQueue): string {
  const c = h.city;
  const r = remainMs(c, bd);
  const out: string[] = [];
  if (r <= freeMs(c))
    out.push(`<button class="btn ember" data-sp="free">${esc(t('city.speed.finishFree'))}</button>`);
  else {
    if (c.sp5 > 0)
      out.push(
        `<button class="btn ghost sm" data-sp="s5">${icI('speed')} ${esc(t('city.speed.s5', { n: c.sp5 }))}</button>`,
      );
    if (c.sp60 > 0)
      out.push(
        `<button class="btn ghost sm" data-sp="s60">${icI('speed')} ${esc(t('city.speed.s60', { n: c.sp60 }))}</button>`,
      );
    out.push(
      `<button class="btn ice sm" data-sp="gem">${esc(t('city.speed.finish'))} · ${icI('gem')} ${gemCostFor(r)}</button>`,
    );
  }
  const note =
    t('city.speed.freeNote', { t: fmtT(freeMs(c) / 1000) }) +
    (c.vipLv() >= 2
      ? t('city.speed.vip2')
      : t('city.speed.vip2Hint', { t: fmtT(CITY.speedups.vip2FreeSec) }));
  return `<div class="row" style="margin-top:6px">${out.join('')}</div><div class="note">${esc(note)}</div>`;
}

/** `slot`: the building id, or `'research'`. */
function wireSpeed(h: ScreenHost, slot: string, after: () => void): void {
  for (const b of h.modal.all('[data-sp]'))
    b.onclick = () => {
      speedUp(h.city, slot, b.dataset.sp as SpeedKind);
      after();
    };
}

// ------------------------------------------------------------------ building

/** Every builder is busy: what they are building, how long is left, and how to get going. */
function busyBox(c: City): string {
  const jobs = builderJobs(c)
    .map((j) => {
      const bd = j.build!;
      const what = bd.first
        ? t('city.building.busyNew', { name: j.name })
        : t('city.building.busyJob', { name: j.name, lvl: bd.toLvl });
      return `<div class="bb-job"><canvas data-spr="${esc(j.spr)}" width="64" height="64"></canvas><div class="grow"><b>${esc(what)}</b><small id="bbT-${esc(j.id)}">${esc(t('city.building.busyLeft', { time: fmtT(remainMs(c, bd) / 1000) }))}</small></div><button class="btn ice sm" data-job="${esc(j.id)}">${esc(t('city.building.speedUp'))}</button></div>`;
    })
    .join('');
  const more = canBuyBuilder(c)
    ? `<button class="btn ember sm" id="bAddB">${esc(t('city.building.addBuilder'))}</button>`
    : '';
  return `<div class="busy-box"><div class="bb-h">🔨 ${esc(t('city.building.busyTitle'))}</div>${jobs}<div class="bb-foot"><p>${esc(t('city.building.busyHint'))}</p>${more}</div></div>`;
}

/** The next Furnace level that opens later buildings, as a key/value row ("Lv.6 opens · Storehouse"). */
function furnaceOpens(c: City): string {
  const F = c.furnace.lvl;
  const lv = c.plots.map((p) => p.unlockF ?? 0).filter((n) => n > F);
  if (!lv.length) return '';
  const next = Math.min(...lv);
  const names = c.plots
    .filter((p) => p.unlockF === next)
    .map((p) => p.name)
    .join(', ');
  return `<div class="f-opens"><span>${esc(t('city.building.opensAt', { lvl: next }))}</span><b>${esc(names)}</b></div>`;
}

/** The building now and at its next level, side by side: every level brings a new look. */
function lookPreview(b: Building, lv: number): string {
  if (lv >= MAX_LOOK_LV) return '';
  const card = (l: number, cls: string): string => {
    const tr = buildingTier(l);
    return `<div class="lk-c ${cls}"><div class="port tier${tr}"><canvas data-spr="${esc(b.spr)}@${tr}@${l}" width="168" height="168"></canvas></div><b>${esc(t('city.lv', { lvl: l }))}</b></div>`;
  };
  return `<div class="lk-prev" id="lkPrev"><div class="lk-h">${esc(t('city.building.lookPreview'))}</div><div class="lk-row">${card(lv, 'now')}<div class="lk-arr" aria-hidden="true"><i></i><i></i><i></i></div>${card(lv + 1, 'nx')}</div></div>`;
}

export function openBuilding(h: ScreenHost, id: string): void {
  const c = h.city;
  const b = c.B[id];
  if (!b) return;
  const lvNow = b.kind === 'furnace' ? c.furnace.lvl : b.lvl;
  const tier = b.built ? buildingTier(lvNow) : 0;
  const sprAt = b.built ? `${esc(b.spr)}@${tier}@${lvNow}` : `${esc(b.spr)}@0`;
  const icon = `<div class="port tier${tier}" style="width:76px;height:76px"><canvas data-spr="${sprAt}" width="152" height="152"></canvas></div>`;
  let body = '';
  const reopen = () => h.modal.reopen(() => openBuilding(h, id));
  if (b.build) {
    const r = remainMs(c, b.build);
    const p = 1 - r / b.build.total;
    body = `<div class="sec">${esc(b.build.first ? t('city.building.underConstruction') : t('city.building.upgradingTo', { lvl: b.build.toLvl }))}</div><div style="font:900 26px Inter,system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif" id="bTime">${fmtT(r / 1000)}</div><div class="tbar"><i id="bBar" style="width:${p * 100}%"></i></div>${b.build.first ? '' : lookPreview(b, lvNow)}${speedBtns(h, b.build)}`;
  } else {
    const cost = upCost(b);
    const max = bLvlMax(c, b);
    const at = b.lvl >= max || !cost;
    const kv = (k: string, v: string | number) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
    const extra =
      b.kind === 'furnace'
        ? kv(t('city.building.fuel'), `${c.fuel} / ${c.fuelMax()}`) +
          kv(t('city.building.heatPower'), b.lvl) +
          furnaceOpens(c)
        : b.kind === 'pylon'
          ? kv(t('city.building.coalBuffer'), `${b.buf} / ${CITY.pylon.bufferMax}`) +
            kv(t('city.building.heatPower'), b.lvl + 1)
          : b.kind === 'shelter'
            ? kv(t('city.building.survivors'), `${c.workers.length} / ${c.survCap()}`)
            : b.kind === 'infirmary'
              ? kv(t('city.building.sickNow'), c.workers.filter((w) => w.sick).length)
              : '';
    const act = buildingActNow(b);
    const featureBtns = (): string =>
      act ? `<button class="btn ice" id="${ACT_BTN[act]}">${esc(t(ACT_LABEL[act]))}</button>` : '';
    const next = at
      ? b.kind === 'furnace' || !cost
        ? '—'
        : t('city.building.furnaceFirst')
      : buildingEffect(c, b.kind, b.lvl + 1);
    // every level changes the look: say what the next one adds
    const step = lookStep(lvNow + 1);
    // …and the structure it builds round the building (a shed, a fence, a tower…)
    const piece = pieceKeyAt(lvNow + 1, b.spr);
    const asc = ascendCount(lvNow);
    const look =
      (asc ? t('city.tier.ascended', { n: asc }) : t(`city.tier.${tier}`)) +
      ' · ' +
      (step?.ascend
        ? t('city.building.nextAscend', { lvl: lvNow + 1, name: t(`city.ascend.${step.ascend}`) })
        : step?.deco
          ? t('city.building.nextDeco', { lvl: lvNow + 1, name: t(`city.deco.${step.deco}`) })
          : step
            ? t('city.building.nextLook', { lvl: lvNow + 1, name: t(`city.tier.${step.tier}`) })
            : t('city.building.lookMax')) +
      (step && b.kind !== 'furnace' ? ' · ' + t('city.building.newColour') : '') +
      (piece ? ' · ' + t('city.building.newPiece', { name: t(piece) }) : '');
    body = `<div class="kv">${kv(t('city.building.now', { lvl: b.lvl }), buildingEffect(c, b.kind, b.lvl))}${kv(at ? t('city.building.maxLevel') : t('city.building.next', { lvl: b.lvl + 1 }), next)}${extra}${b.built ? kv(t('city.building.look'), look) : ''}</div>${b.built ? lookPreview(b, lvNow) : ''}`;
    if (!at && cost) {
      const busy = busyBuilders(c) >= maxBuilders(c);
      body += `<div class="sec">${esc(t('city.building.upgradeCost'))}</div><div class="costs">${costHtml(cost, have(h))}<span class="cost">⏱ ${fmtT(upTime(c, b))}</span></div>${busy ? busyBox(c) : ''}
    <div class="row"><button class="btn ember" id="bUp" ${!busy && canAffordHave(cost, have(h)) ? '' : 'disabled'}>${esc(busy ? t('city.building.busyBtn') : t('city.building.upgradeTo', { lvl: b.lvl + 1 }))}</button>${featureBtns()}</div>
    <div class="note">${esc(t('city.building.builders', { busy: busyBuilders(c), max: maxBuilders(c) }))}${b.kind !== 'furnace' ? esc(t('city.building.capNote')) : ''}</div>`;
    } else {
      const fb = featureBtns();
      if (fb) body += `<div class="row">${fb}</div>`;
    }
  }
  const kicker = b.frozen ? t('city.building.frozen') : t('city.building.kicker');
  const title = esc(b.name) + (b.built ? ' · ' + esc(t('city.lv', { lvl: b.lvl })) : '');
  const desc = b.desc || (b.kind === 'furnace' ? t('city.building.furnaceDesc') : '');
  const html = `<div style="display:flex;gap:14px;align-items:center">${icon}<div><div class="m-kicker">${esc(kicker)}</div><h2>${title}</h2><p class="sub">${esc(desc)}</p></div></div>${body}`;
  const bd = b.build;
  // every builder busy: tick the jobs' time left, and come back to UPGRADE once one is free
  const waiting = !bd && builderJobs(c).length > 0 && busyBuilders(c) >= maxBuilders(c);
  h.modal.open(
    html,
    null,
    waiting
      ? () => {
          if (busyBuilders(c) < maxBuilders(c)) {
            reopen();
            return;
          }
          for (const j of builderJobs(c)) {
            const el = h.modal.$(`bbT-${j.id}`);
            if (el && j.build)
              el.textContent = t('city.building.busyLeft', { time: fmtT(remainMs(c, j.build) / 1000) });
          }
        }
      : bd
        ? () => {
            if (!b.build) {
              reopen();
              return;
            }
            const r = remainMs(c, b.build);
            // the free finish unlocks on its own: swap the paid buttons for it
            if (r <= freeMs(c) && !h.modal.all('[data-sp="free"]').length) {
              reopen();
              return;
            }
            const tm = h.modal.$('bTime');
            if (tm) {
              tm.textContent = fmtT(r / 1000);
              h.modal.$('bBar')!.style.width = (1 - r / b.build.total) * 100 + '%';
            }
          }
        : null,
  );
  if (bd) wireSpeed(h, id, reopen);
  const u = h.modal.$('bUp');
  if (u)
    u.onclick = () => {
      if (startUpgrade(c, b)) reopen();
    };
  for (const el of h.modal.all('[data-job]'))
    el.onclick = () => {
      h.sfx('ui');
      h.openBuilding(el.dataset.job ?? '');
    };
  const ab = h.modal.$('bAddB');
  if (ab)
    ab.onclick = () => {
      h.sfx('ui');
      h.openBuilders();
    };
  const act = buildingActNow(b);
  const ab2 = act && h.modal.$(ACT_BTN[act]);
  if (act && ab2)
    ab2.onclick = () => {
      h.sfx('ui');
      runBuildingAct(h, act);
    };
}

/** The panel button of each building action, and its label. */
const ACT_BTN: Record<BuildingAct, string> = {
  recruit: 'bTrain',
  heal: 'bHeal',
  heroes: 'bHeroes',
  research: 'bRes',
  fish: 'bFish',
};
const ACT_LABEL: Record<BuildingAct, I18nKey> = {
  recruit: 'city.building.train',
  heal: 'city.building.heal',
  heroes: 'city.building.heroes',
  research: 'city.building.research',
  fish: 'city.building.fish',
};

/** Runs a building's own action (the panel button, the floating button by its name, or R). */
export function runBuildingAct(h: ScreenHost, a: BuildingAct): void {
  if (a === 'recruit') h.openCamp();
  else if (a === 'heal') h.openCamp('heal');
  else if (a === 'heroes') h.openHeroes();
  else if (a === 'research') h.openResearch();
  else h.openFishing();
}

// ------------------------------------------------------------------ build shop

/** The shop group last looked at (kept while the game runs). */
let shopTab: ShopTabId = 'all';

const SHOP_TAB_KEY: Record<ShopTabId, I18nKey> = {
  all: 'city.shop.cat.all',
  res: 'city.shop.cat.res',
  mil: 'city.shop.cat.mil',
  def: 'city.shop.cat.def',
  town: 'city.shop.cat.town',
};

/** The builders up top: their faces, who is idle and what the busy ones put up, in one slim bar. */
function crewHtml(h: ScreenHost): string {
  const c = h.city;
  const slots = builderSlots(c).filter((s) => s.k === 'busy' || s.k === 'free');
  // four faces at most (a long crew would push the buttons off a phone), then "+N"
  const extra = slots.length > 4 ? slots.length - 3 : 0;
  const faces =
    slots
      .slice(0, extra ? 3 : 4)
      .map((s) => `<span class="bsc-f ${s.k}">${builderFace(s.n)}<i aria-hidden="true"></i></span>`)
      .join('') + (extra ? `<span class="bsc-f bsc-more">+${extra}</span>` : '');
  const jobs = slots.flatMap((s) => (s.k === 'busy' ? [t('city.shop.crewJob', { name: s.name })] : []));
  const line = jobs.length ? jobs.join(' · ') : t('city.shop.crewRest');
  const free = Math.max(0, maxBuilders(c) - busyBuilders(c));
  const more = canBuyBuilder(c)
    ? `<button class="bs-pill gold" id="bmBld">${esc(t('city.shop.addBuilder'))}</button>`
    : '';
  return `<div class="bsc"><div class="bsc-fs">${faces}</div><div class="grow"><small>${esc(t('city.shop.crew'))} <em class="${free ? 'ok' : ''}">${esc(t('city.shop.crewIdle', { free, max: maxBuilders(c) }))}</em></small><b>${esc(line)}</b></div>${more}<button class="bs-pill" id="bsCrew">${esc(t('city.shop.crewMore'))}</button></div>`;
}

/** A small map pin (the card's "show on the map"). */
const PIN =
  '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.6A2.6 2.6 0 1 1 12 6.4a2.6 2.6 0 0 1 0 5.2z"/></svg>';

const actBtn = (
  id: string,
  kind: 'gold' | 'ice' | 'ghost',
  act: string,
  label: string,
  off = false,
): string =>
  `<button class="bs-act ${kind}" data-act="${act}" data-id="${id}" ${off ? 'disabled' : ''}>${esc(label)}</button>`;

/** The Heat Pylon: placed where the Chief stands, so it gets a card of its own. */
function pylonCardHtml(h: ScreenHost): string {
  const c = h.city;
  const n = freePylCount(c);
  const lim = freePylLimit(c);
  const full = n >= lim;
  const cost = nextPylonCost(c);
  const next = (n + 1) * 2;
  const btn = full
    ? `<button class="bs-act ghost" disabled title="${esc(t('city.shop.furnaceTip', { n: next }))}">${esc(t('city.shop.furnace', { n: next }))}</button>`
    : `<button class="bs-act gold" id="placeP" ${canAffordHave(cost, have(h)) ? '' : 'disabled'}>${esc(t('city.build.placeHere'))}</button>`;
  return `<div class="bs-card st-pylon cat-def"><div class="bs-art"><canvas data-spr="pylon@1@1" width="220" height="220"></canvas><span class="bs-badge heat">${esc(t('city.shop.pylonCount', { n, lim }))}</span></div><div class="bs-body"><span class="bs-cat">${esc(t('city.shop.cat.def'))}</span><h4>${esc(t('city.build.pylonTitle'))}</h4><p class="bs-desc">${esc(t('city.shop.pylonDesc'))}</p><div class="bs-foot"><div class="bs-meta">${costHtml(cost, have(h))}</div>${btn}</div></div></div>`;
}

/** Heat Pylons before the Furnace allows the first one: a locked row like the other buildings. */
function pylonLockedHtml(): string {
  const n = 2;
  return `<button class="bs-card bs-mini st-furnace cat-def" data-card="pylon" data-act="furn" data-id="furnace" title="${esc(t('city.shop.furnaceTip', { n }))}"><span class="bs-thumb"><canvas data-spr="pylon@1@1" width="96" height="96"></canvas></span><span class="bs-mi"><b>${esc(t('city.build.pylonTitle'))}</b><span class="bs-desc">${esc(t('city.shop.pylonDesc'))}</span></span><span class="bs-badge lock">${esc(t('city.shop.furnace', { n }))}</span></button>`;
}

/** A building not open yet: a slim row with what it does and what opens it. */
function lockedTileHtml(k: ShopCard): string {
  const b = k.b;
  const id = esc(b.id);
  const furn = k.state === 'furnace';
  const req = furn ? t('city.shop.furnace', { n: k.need }) : t('city.shop.quest', { n: k.need });
  const tip = furn ? t('city.shop.furnaceTip', { n: k.need }) : t('city.shop.questTip', { n: k.need });
  return `<button class="bs-card bs-mini st-${k.state} cat-${k.cat}" data-card="${id}" data-act="${furn ? 'furn' : 'loc'}" data-id="${id}" title="${esc(tip)}"><span class="bs-thumb"><canvas data-spr="${esc(b.spr)}@1@1" width="96" height="96"></canvas></span><span class="bs-mi"><b>${esc(b.name)}</b><span class="bs-desc">${esc(b.desc)}</span></span><span class="bs-badge lock">${esc(req)}</span></button>`;
}

/** A job in progress: a full-width row with the building, what it becomes, the timer and SPEED UP. */
function jobRowHtml(h: ScreenHost, k: ShopCard): string {
  const c = h.city;
  const b = k.b;
  const id = esc(b.id);
  const bd = k.build!;
  const lv = Math.max(1, k.lvl);
  const r = remainMs(c, bd);
  const p = Math.min(1, Math.max(0, 1 - r / Math.max(1, bd.total)));
  const what = bd.first
    ? t('city.building.underConstruction')
    : t('city.building.upgradingTo', { lvl: bd.toLvl });
  return `<div class="bs-card bs-job st-building cat-${k.cat}" data-card="${id}"><span class="bs-thumb" data-act="open" data-id="${id}"><canvas data-spr="${esc(b.spr)}@${buildingTier(lv)}@${lv}" width="120" height="120"></canvas></span><span class="bs-mi"><span class="bs-cat">${esc(t(SHOP_TAB_KEY[k.cat]))}</span><b>${esc(b.name)}</b><span class="bs-tip">${esc(what)}</span></span><div class="bs-prog"><div class="bs-bar"><i id="bsB-${id}" style="width:${(p * 100).toFixed(1)}%"></i></div><b id="bsT-${id}">${esc(fmtT(r / 1000))}</b></div>${actBtn(id, 'ice', 'open', t('city.shop.speed'))}</div>`;
}

function shopCardHtml(h: ScreenHost, k: ShopCard): string {
  if (k.state === 'quest' || k.state === 'furnace') return lockedTileHtml(k);
  if (k.state === 'building') return jobRowHtml(h, k);
  const c = h.city;
  const b = k.b;
  const id = esc(b.id);
  const lv = Math.max(1, k.lvl);
  const tier = buildingTier(lv);
  const costs = k.cost ? costHtml(k.cost, have(h)) : '';
  const time = k.secs ? `<span class="cost bs-time">⏱ ${esc(fmtT(k.secs))}</span>` : '';
  const lvTag = k.lvl ? `<span class="bs-lv">${esc(t('city.lv', { lvl: k.lvl }))}</span>` : '';
  let badge = '';
  let tip = '';
  let meta = costs + time;
  let act = '';
  switch (k.state) {
    case 'ready':
      act = actBtn(id, 'gold', 'build', t('city.shop.build'));
      break;
    case 'short':
      act = actBtn(id, 'ghost', 'none', t('city.shop.short'), true);
      break;
    case 'frozen':
      badge = `<span class="bs-badge ice">${esc(t('city.shop.frozen'))}</span>`;
      tip = t('city.shop.frozenTip');
      act = actBtn(id, 'ghost', 'loc', t('city.build.show'));
      break;
    case 'upgrade':
      tip = t('city.shop.next', { eff: buildingEffect(c, b.kind, lv + 1) });
      act = k.crewBusy
        ? actBtn(id, 'ghost', 'crew', t('city.building.busyBtn'))
        : canAffordHave(k.cost!, have(h))
          ? actBtn(id, 'ice', 'up', t('city.shop.upgrade', { lvl: lv + 1 }))
          : actBtn(id, 'ghost', 'none', t('city.shop.short'), true);
      break;
    case 'max':
      tip = b.kind === 'furnace' ? t('sim.toast.furnaceMax') : t('city.shop.maxTip');
      meta = '';
      act = actBtn(id, 'ghost', 'none', t('city.shop.max'), true);
      break;
  }
  const desc = b.desc || (b.kind === 'furnace' ? t('city.building.furnaceDesc') : '');
  return `<div class="bs-card st-${k.state} cat-${k.cat}" data-card="${id}"><div class="bs-art" data-act="${k.lvl ? 'open' : 'loc'}" data-id="${id}"><canvas data-spr="${esc(b.spr)}@${tier}@${lv}" width="220" height="220"></canvas>${badge}${lvTag}<button class="bs-loc" data-act="loc" data-id="${id}" title="${esc(t('city.shop.locate'))}" aria-label="${esc(t('city.shop.locate'))}">${PIN}</button></div><div class="bs-body"><span class="bs-cat">${esc(t(SHOP_TAB_KEY[k.cat]))}</span><h4>${esc(b.name)}</h4><p class="bs-desc">${esc(desc)}</p>${tip ? `<p class="bs-tip">${esc(tip)}</p>` : ''}<div class="bs-foot"><div class="bs-meta">${meta}</div>${act}</div></div></div>`;
}

const SECTION_KEY: Record<ShopSection, I18nKey> = {
  building: 'city.shop.sec.building',
  new: 'city.shop.sec.new',
  upgrade: 'city.shop.sec.upgrade',
  locked: 'city.shop.sec.locked',
};

/** The shop's shelves for the open tab: a heading each, then its cards (the locked ones as rows). */
function shopGridHtml(h: ScreenHost, cards: readonly ShopCard[]): string {
  const pylonTab = shopTab === 'all' || shopTab === 'def';
  // the Heat Pylon card sits with the new buildings once the Furnace allows one, else with the locked
  const pylonIn: ShopSection | null = !pylonTab ? null : freePylLimit(h.city) > 0 ? 'new' : 'locked';
  const secs = shopSections(cards, shopTab);
  if (pylonIn === 'new' && !secs.some((s) => s.id === 'new'))
    secs.splice(secs[0]?.id === 'building' ? 1 : 0, 0, { id: 'new', cards: [] });
  if (pylonIn === 'locked' && !secs.some((s) => s.id === 'locked')) secs.push({ id: 'locked', cards: [] });
  if (!secs.length) return `<p class="sub bs-empty">${esc(t('city.shop.empty'))}</p>`;
  return secs
    .map((s) => {
      const withPylon = s.id === pylonIn;
      const n = s.cards.length + (withPylon ? 1 : 0);
      const hint =
        s.id === 'locked' ? `<span class="bs-hint">${esc(t('city.shop.sec.lockedHint'))}</span>` : '';
      const pyl = !withPylon ? '' : s.id === 'new' ? pylonCardHtml(h) : pylonLockedHtml();
      const body = pyl + s.cards.map((k) => shopCardHtml(h, k)).join('');
      return `<section class="bs-shelf sec-${s.id}"><header class="bs-sec"><h3>${esc(t(SECTION_KEY[s.id]))}</h3><span class="bs-n">${n}</span><i></i>${hint}</header><div class="bs-grid${s.id === 'locked' ? ' bs-rows' : s.id === 'building' ? ' bs-jobs' : ''}">${body}</div></section>`;
    })
    .join('');
}

function shopTabsHtml(cards: readonly ShopCard[]): string {
  return SHOP_TABS.map((id) => {
    const n = readyCount(cards, id);
    return `<button class="bs-tab${id === shopTab ? ' on' : ''}" data-shop="${id}" role="tab" aria-selected="${id === shopTab}">${esc(t(SHOP_TAB_KEY[id]))}${n ? `<i>${n}</i>` : ''}</button>`;
  }).join('');
}

/** What would change a card: its state, and the timers' buildings. */
const shopSig = (cards: readonly ShopCard[]): string => cards.map((k) => k.b.id + k.state + k.lvl).join('|');

export function openBuildMenu(h: ScreenHost): void {
  const c = h.city;
  let cards = shopCards(c);
  const html = `<div class="m-kicker">${esc(t('city.kicker'))} · ${esc(t('city.shop.kicker'))}</div><h2>${esc(t('city.build.title'))}</h2>${cityTabs('build')}${crewHtml(h)}<div class="bs-tabs" role="tablist">${shopTabsHtml(cards)}</div><div class="bs-shop" id="bsGrid">${shopGridHtml(h, cards)}</div>`;
  const reopen = () => h.modal.reopen(() => openBuildMenu(h));
  const sig = shopSig(cards);
  h.modal.open(html, null, () => {
    cards = shopCards(c);
    if (shopSig(cards) !== sig) {
      reopen();
      return;
    }
    for (const k of cards) {
      if (!k.build) continue;
      const r = remainMs(c, k.build);
      const tm = h.modal.$(`bsT-${k.b.id}`);
      if (tm) tm.textContent = fmtT(r / 1000);
      const bar = h.modal.$(`bsB-${k.b.id}`);
      if (bar)
        bar.style.width =
          (Math.min(1, Math.max(0, 1 - r / Math.max(1, k.build.total))) * 100).toFixed(1) + '%';
    }
  });
  wireCityTabs(h);
  const crew = h.modal.$('bsCrew');
  if (crew)
    crew.onclick = () => {
      h.sfx('ui');
      h.openBuilders();
    };
  const bm = h.modal.$('bmBld');
  if (bm) bm.onclick = () => h.openBuilders();
  const wireGrid = (): void => {
    const pl = h.modal.$('placeP');
    if (pl)
      pl.onclick = () => {
        const b = placePylon(c);
        if (!b) return;
        h.modal.close();
        h.locateAt(b.x, b.y - 20, 8);
        h.toast(t('city.toast.pylonPlaced'), 'good');
      };
    for (const el of h.modal.all('#bsGrid [data-act]'))
      el.onclick = (e) => {
        e.stopPropagation();
        const b = c.B[el.dataset.id ?? ''];
        const a = el.dataset.act;
        if (!b || a === 'none') return;
        h.sfx('ui');
        if (a === 'build') {
          if (buildPlot(c, b)) {
            h.modal.close();
            h.locateAt(b.x, b.y - 20, 8);
          } else reopen();
        } else if (a === 'up') {
          if (startUpgrade(c, b)) {
            h.modal.close();
            h.locateAt(b.x, b.y - 20, 8);
          } else reopen();
        } else if (a === 'open') h.openBuilding(b.id);
        else if (a === 'furn') openBuilding(h, 'furnace');
        else if (a === 'crew') h.openBuilders();
        else {
          h.locateAt(b.x, b.y - 20, 14);
          h.modal.close();
          h.toast(t('city.toast.arrowTo', { name: esc(b.name) }), 'good');
        }
      };
  };
  wireGrid();
  for (const tb of h.modal.all('[data-shop]'))
    tb.onclick = () => {
      const id = tb.dataset.shop as ShopTabId;
      if (id === shopTab) return;
      shopTab = id;
      h.sfx('ui');
      cards = shopCards(c);
      for (const o of h.modal.all('[data-shop]')) {
        o.classList.toggle('on', o === tb);
        o.setAttribute('aria-selected', String(o === tb));
      }
      const grid = h.modal.$('bsGrid')!;
      grid.innerHTML = shopGridHtml(h, cards);
      h.fillIcons(grid);
      wireGrid();
    };
}

// ------------------------------------------------------------------ research

const RESEARCH = GAME_DATA.research;
const RES_IDS = Object.keys(RESEARCH) as ResearchId[];

export function openResearch(h: ScreenHost): void {
  const c = h.city;
  const lab = c.B.lab;
  if (!lab?.built) {
    h.toast(t('city.toast.needLab'), 'bad');
    return;
  }
  const branches = new Map<string, ResearchId[]>();
  for (const id of RES_IDS) {
    const br = RESEARCH[id].branch;
    if (!branches.has(br)) branches.set(br, []);
    branches.get(br)!.push(id);
  }
  const dax = { dax: c.hero === 'dax' };
  const node = (id: ResearchId): string => {
    const R = RESEARCH[id];
    const L = c.res[id];
    const nx = L + 1;
    const maxed = L >= R.max;
    const act = c.resQ?.id === id;
    const step = researchStep(id, L);
    const lock = nx > lab.lvl;
    const desc = dataText.researchEffect(id, Math.max(0, (maxed ? L : nx) - 1));
    const head = `<h4>${esc(dataText.researchName(id))}</h4><div class="lv">${esc(t('city.research.lv', { lvl: L, max: R.max }))}</div><p>${esc(desc)}</p>`;
    if (maxed || !step)
      return `<div class="rnode">${head}<button class="btn ghost" disabled>${esc(t('city.research.maxed'))}</button></div>`;
    if (act)
      return `<div class="rnode on">${head}<button class="btn ghost" disabled>${esc(t('city.research.active'))}</button></div>`;
    const k = step.cost;
    const own = { w: c.wood, c: c.coal, m: c.meat };
    const mc =
      (['w', 'c', 'm'] as const)
        .map(
          (key) =>
            `<span class="${own[key] >= k[key] ? '' : 'no'}">${icI({ w: 'wood', c: 'coal', m: 'meat' }[key])}${fmtN(k[key])}</span>`,
        )
        .join('') + `<span>⏱${fmtT(researchSeconds(id, L, lab.lvl, dax))}</span>`;
    const dis = lock || !!c.resQ || !canAffordHave(k, have(h));
    return `<div class="rnode">${head}<div class="mc">${mc}</div><button class="btn ${lock ? 'ghost' : 'ember'}" data-rs="${id}" ${dis ? 'disabled' : ''}>${esc(lock ? t('city.research.needLab', { lvl: nx }) : t('city.research.start'))}</button></div>`;
  };
  const q = c.resQ;
  const qName = q ? dataText.researchName(q.id) || q.id : '';
  const top = q
    ? `<div class="li" style="margin-top:12px"><div class="grow"><h4>${esc(t('city.research.researching', { name: qName, lvl: q.toLvl }))}</h4><div class="tbar"><i id="rBar" style="width:${(1 - remainMs(c, q) / q.total) * 100}%"></i></div><p id="rTime">${esc(t('city.research.left', { t: fmtT(remainMs(c, q) / 1000) }))}</p></div></div>${speedBtns(h, q)}`
    : '';
  const cols = [...branches.entries()]
    .map(
      ([br, ids]) =>
        `<div class="rcolm"><h5>${esc(dataText.researchBranch(br))}</h5>${ids.map(node).join('')}</div>`,
    )
    .join('');
  const html = `<div class="m-kicker">${esc(t('city.research.kicker', { lvl: lab.lvl }))}</div><h2>${esc(t('city.research.title'))}</h2><p class="sub">${esc(t('city.research.sub'))}</p>${top}
  <div class="rgrid" style="margin-top:14px">${cols}</div>`;
  const reopen = () => h.modal.reopen(() => openResearch(h));
  h.modal.open(
    html,
    null,
    q
      ? () => {
          if (!c.resQ) {
            reopen();
            return;
          }
          const r = remainMs(c, c.resQ);
          if (r <= freeMs(c) && !h.modal.all('[data-sp="free"]').length) {
            reopen();
            return;
          }
          const tm = h.modal.$('rTime');
          if (tm) {
            tm.textContent = t('city.research.left', { t: fmtT(r / 1000) });
            h.modal.$('rBar')!.style.width = (1 - r / c.resQ.total) * 100 + '%';
          }
        }
      : null,
  );
  if (q) wireSpeed(h, 'research', reopen);
  for (const b of h.modal.all('[data-rs]'))
    b.onclick = () => {
      startResearch(c, b.dataset.rs as ResearchId);
      reopen();
    };
}

// ------------------------------------------------------------------ survivors

/** Survivor traits: the save keeps the English trait id, the text comes from `city.surv.trait.*`. */
const traitText = (key: string, fallback: string): string => (key in en ? t(key as I18nKey) : fallback);
const traitName = (id: string): string => traitText(`city.surv.trait.${id}`, id);
const traitDesc = (id: string): string => traitText(`city.surv.trait.${id}.desc`, '');

export function openSurvivors(h: ScreenHost): void {
  const c = h.city;
  const cap = c.survCap();
  const rows = c.workers
    .map((w, k) => {
      const st = w.sick
        ? t('city.surv.sick')
        : k >= cap
          ? t('city.surv.noBed')
          : w.state === 'work'
            ? t('city.surv.working')
            : w.state === 'back'
              ? t('city.surv.hauling')
              : t('city.surv.walking');
      const job = (r: Item, key: 'city.surv.wood' | 'city.surv.coal') =>
        `<button class="${w.role === r ? 'on' : ''}" data-job="${k}:${r}">${icI(r)} ${esc(t(key))}</button>`;
      return `<div class="li sv"><canvas class="sv-av" data-surv="${esc(survivorKey(w))}" width="96" height="96" aria-hidden="true"></canvas><div class="grow"><h4>${esc(w.name)} <span class="trait">${esc(traitName(w.trait))}</span></h4><p>${esc(traitDesc(w.trait))} · <b class="${w.sick || k >= cap ? 'bad' : ''}">${esc(st)}</b></p></div><div class="seg">${job('wood', 'city.surv.wood')}${job('coal', 'city.surv.coal')}</div></div>`;
    })
    .join('');
  const sick = c.workers.filter((w) => w.sick).length;
  const html = `<div class="m-kicker">${esc(t('city.kicker'))}</div><h2>${esc(t('city.surv.title'))}</h2>${cityTabs('surv')}${hopeBox(h)}<div class="kv"><div><span>${esc(t('city.surv.count'))}</span><b>${esc(t('city.surv.beds', { n: c.workers.length, cap }))}</b></div><div><span>${esc(t('city.surv.sickLabel'))}</span><b>${sick}</b></div></div>
    <div class="list">${rows || `<p class="sub center">${esc(t('city.surv.none'))}</p>`}</div>`;
  h.modal.open(html);
  wireCityTabs(h);
  for (const b of h.modal.all('[data-job]'))
    b.onclick = () => {
      const [k, r] = (b.dataset.job ?? '').split(':');
      setRole(c, Number(k), r as Item);
      h.modal.reopen(() => openSurvivors(h));
    };
}

// ------------------------------------------------------------------ laws

type LawDef = (typeof GAME_DATA.laws)[number] & { x?: string };
const LAWS = GAME_DATA.laws as readonly LawDef[];

export function openLaws(h: ScreenHost): void {
  const c = h.city;
  const cd = lawCooldownMs(c);
  const mins = Math.round(c.pacing.lawCooldownSec / 60);
  const sub =
    esc(t('city.laws.sub', { n: mins })) + (cd ? ' ' + t('city.laws.next', { t: esc(fmtT(cd / 1000)) }) : '');
  const cards = LAWS.map((l, i) => {
    const on = c.laws.has(l.id);
    const blockedBy = l.x && c.laws.has(l.x) ? LAWS.findIndex((x) => x.id === l.x) : -1;
    const tail = on
      ? `<span class="pill2 good">${esc(t('city.laws.inForce'))}</span>`
      : blockedBy >= 0
        ? `<span class="pill2 bad">${esc(t('city.laws.blockedBy', { name: dataText.lawName(blockedBy) }))}</span>`
        : `<button class="btn ${cd ? 'ghost' : 'ember'} sm" data-law="${esc(l.id)}" ${cd ? 'disabled' : ''}>${esc(t('city.laws.sign'))}</button>`;
    return `<div class="lawc ${on ? 'on' : ''} ${blockedBy >= 0 ? 'blocked' : ''}"><span class="law-ic">${esc(l.ic)}</span><b>${esc(dataText.lawName(i))}</b><small>${esc(dataText.lawDesc(i))}</small>${tail}</div>`;
  }).join('');
  const html = `<div class="m-kicker">${esc(t('city.kicker'))}</div><h2>${esc(t('city.laws.title'))}</h2>${cityTabs('laws')}${hopeBox(h)}<p class="sub">${sub}</p>
  <div class="laws">${cards}</div>`;
  const reopen = () => h.modal.reopen(() => openLaws(h));
  h.modal.open(
    html,
    null,
    cd
      ? () => {
          if (c.lawCD <= c.now()) reopen();
        }
      : null,
  );
  wireCityTabs(h);
  for (const b of h.modal.all('[data-law]'))
    b.onclick = () => {
      if (signLaw(c, b.dataset.law!)) reopen();
    };
}
