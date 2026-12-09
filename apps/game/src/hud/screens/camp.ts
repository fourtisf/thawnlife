/**
 * War Camp (prototype openCamp): troops overview, the animated yard (the selected troops drilling,
 * recruits marching in while a batch trains, cheering when it is done), type tabs, tier cards with
 * the soldier in that tier's armour, amount slider with live cost and time, TRAIN, the training
 * bar with speed-ups, and the infirmary.
 */
import { GAME_DATA, dataText, t } from '@thawline/content';
import {
  TIERS,
  TROOP_TYPES,
  queueRemainMs,
  troopPow,
  woundCap,
  type HealQueue,
  type TrainQueue,
  type TroopType,
} from '@thawline/shared';
import { freeMs, gemCostFor } from '../../sim/actions';
import { campLv, infirmaryLv, recruitMarch, type QueueSlot, type QueueSpeedKind } from '../../sim/army';
import {
  campCaps,
  healView,
  promoteView,
  tierName,
  trainView,
  troopName,
  typeTotals,
  type PromoteView,
} from '../army-model';
import { CampYard } from '../camp-yard';
import { costHtml, esc, fmtN, fmtT, ic, icI } from '../format';
import { guideCard, wireGuide } from './guide';
import type { ScreenHost } from './host';

const ui = {
  k: 'shield' as TroopType,
  tier: null as number | null,
  n: null as number | null,
  /** Promotion: the tier to promote from and how many (null: the default). */
  pf: null as number | null,
  pn: null as number | null,
  /** The batch that just finished (the yard cheers for a moment). */
  done: null as { k: TroopType; tier: number; at: number } | null,
};

/** A soldier of type `k` in tier `tier`'s armour (painted by `fillIcons`). */
const tPort = (k: string, tier: number, sz: number): string =>
  `<canvas class="tport" data-troop="${esc(k)}:${tier}" width="${sz * 2}" height="${sz * 2}"></canvas>`;

/** Attack and health, with their icons. */
const atkHp = (a: number, hp: number): string =>
  `<span class="st-a">⚔ ${fmtN(a)}</span><span class="st-h">❤ ${fmtN(hp)}</span>`;

/** The best tier of `k` owned (0 when none). */
const bestTier = (n: readonly number[]): number => n.reduce((b, v, i) => (v > 0 ? i : b), 0);

function speedBtns(h: ScreenHost, q: TrainQueue | HealQueue, slot: QueueSlot): string {
  const c = h.city;
  const r = queueRemainMs(q, c.now());
  const out: string[] = [];
  if (r <= freeMs(c))
    out.push(`<button class="btn ember" data-qsp="${slot}:free">${esc(t('city.speed.finishFree'))}</button>`);
  else {
    if (c.sp5 > 0)
      out.push(
        `<button class="btn ghost sm" data-qsp="${slot}:s5">${icI('speed')} ${esc(t('city.speed.s5', { n: c.sp5 }))}</button>`,
      );
    if (c.sp60 > 0)
      out.push(
        `<button class="btn ghost sm" data-qsp="${slot}:s60">${icI('speed')} ${esc(t('city.speed.s60', { n: c.sp60 }))}</button>`,
      );
    out.push(
      `<button class="btn ice sm" data-qsp="${slot}:gem">${esc(t('city.speed.finish'))} · ${icI('gem')} ${gemCostFor(r)}</button>`,
    );
  }
  return `<div class="row" style="margin-top:8px">${out.join('')}</div>`;
}

const have = (h: ScreenHost) => ({ wood: h.city.wood, coal: h.city.coal, meat: h.city.meat });

/**
 * Promotion: a step picker (T1→T2 …, how many are ready or the camp level it needs), then the
 * chosen step's troops before and after, what each gains, an amount slider, cost, time, PROMOTE.
 */
function promoteHtml(h: ScreenHost, k: TroopType, v: PromoteView, busy: boolean): string {
  const name = troopName(k);
  const head = `<div class="sec" id="cProm">${esc(t('army.camp.promoteTitle'))}</div><p class="wc-sm promo-sub">${esc(t('army.camp.promoteText'))}</p>`;
  if (busy) return head + `<p class="wc-sm promo-why">${esc(t('army.camp.promoteBusy'))}</p>`;
  const steps = v.steps
    .map((s) => {
      const lock = s.needCamp !== null;
      const cls = `pstep${s.from === v.from ? ' sel' : ''}${lock ? ' lock' : ''}${!s.own ? ' none' : ''}`;
      const note = lock
        ? t('army.camp.promoteLocked', { lvl: s.needCamp ?? 0 })
        : t('army.camp.promoteOwn', { n: fmtN(s.own) });
      return `<button class="${cls}" data-pf="${s.from}"${lock || !s.own ? ' aria-disabled="true"' : ''}>${tPort(k, s.from, 30)}<i>›</i>${tPort(k, s.from + 1, 30)}<b>${esc(t('army.camp.tier', { n: s.from + 1 }))}→${esc(t('army.camp.tier', { n: s.from + 2 }))}</b><small>${esc(note)}</small></button>`;
    })
    .join('');
  if (v.from === null) {
    const why =
      v.why === 'top'
        ? t('army.camp.promoteTop', { name, lvl: v.nextCamp })
        : v.why === 'max'
          ? t('army.camp.promoteMax', { name })
          : t('army.camp.promoteNone', { name });
    return head + `<div class="psteps">${steps}</div><p class="wc-sm promo-why">${esc(why)}</p>`;
  }
  const f = v.from;
  const box = `<div class="trainbox promobox"><div class="tb-l"><div class="promo-pair">${tPort(k, f, 56)}<span class="promo-arrow">➜</span>${tPort(k, f + 1, 56)}</div><div class="m-kicker promo-names">${esc(tierName(f))} → ${esc(tierName(f + 1))}</div><div class="tb-each">${esc(t('army.camp.promoteGain'))}</div><div class="promo-gain"><span class="st-a">⚔ +${fmtN(v.gain.atk)}</span><span class="st-h">❤ +${fmtN(v.gain.hp)}</span></div></div>
      <div class="tb-r"><label class="rng"><span>${esc(t('army.camp.amount'))}</span><b><span id="pN">${v.n}</span><em> / ${fmtN(v.max)}</em></b></label><input type="range" id="pR" min="1" max="${v.max}" value="${v.n}" aria-label="${esc(t('army.camp.amount'))}"><div class="costs" id="pCost">${costHtml(v.cost, have(h))}</div>
      <div class="row"><button class="btn ember" id="pGo">${esc(t('army.camp.promote'))} · <span id="pT">${fmtT(v.seconds)}</span></button></div></div></div>`;
  return head + `<div class="psteps">${steps}</div>` + box;
}

export function openCamp(h: ScreenHost, focus?: 'heal'): void {
  const c = h.city;
  const A = c.army;
  const now = c.now();
  const L = campLv(c);
  const tq = A.trainQ;
  const hq = A.healQ;
  const k = ui.k;
  const tv = trainView(L, c.law('drills'), c.pacing, ui.tier, ui.n, c.kindLvl('yard'));
  const T = GAME_DATA.troops.types[k];
  const tabs = `<div class="tabs">${TROOP_TYPES.map((x) => `<button class="tab ${x === k ? 'on' : ''}" data-ct="${x}">${esc(troopName(x).toUpperCase())}</button>`).join('')}</div>`;
  const tiers = TIERS.map((d, i) => {
    const lock = i >= tv.unlocked;
    return `<button class="tcard ${i === tv.tier ? 'sel' : ''} ${lock ? 'lock' : ''}" data-tt="${i}">${tPort(k, i, 64)}<b>${esc(t('army.camp.tier', { n: i + 1 }))}</b><span>${esc(dataText.troopTier(i))}</span><div class="tstat">${atkHp(d.atk, d.hp)}</div><small>${esc(lock ? t('army.camp.needsCamp', { lvl: d.unlockCampLvl }) : t('army.camp.own', { n: fmtN(A.troops[k][i] ?? 0) }))}</small></button>`;
  }).join('');
  const sel = TIERS[tv.tier]!;
  const kv = (a: string, b: string | number) => `<div><span>${esc(a)}</span><b>${esc(b)}</b></div>`;
  const trainBox = !L
    ? `<div class="feat"><h3>${esc(t('army.camp.buildTitle'))}</h3><div style="color:#ffe6d2;font:500 12.5px Inter,system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif">${esc(t('army.camp.buildText'))}</div><div class="row" style="margin-top:10px"><button class="btn ghost sm" id="cLoc">${esc(t('army.camp.showMe'))}</button></div></div>`
    : tq
      ? `<div class="li" style="margin-top:12px">${tPort(tq.k, tq.t, 48)}<div class="grow"><h4>${esc(t(tq.from === undefined ? 'army.camp.training' : 'army.camp.promoting', { n: fmtN(tq.n), tier: tierName(tq.t), name: troopName(tq.k) }))}</h4><div class="tbar"><i id="cBar" style="width:${(1 - queueRemainMs(tq, now) / tq.totalMs) * 100}%"></i></div><p id="cTime">${esc(t('army.camp.left', { t: fmtT(queueRemainMs(tq, now) / 1000) }))}</p></div></div>${speedBtns(h, tq, 'train')}`
      : `<div class="trainbox"><div class="tb-l"><div class="m-kicker" style="color:${T.col}">${esc(dataText.troopRole(k))} · ${esc(dataText.troopTier(tv.tier))}</div><p class="sub" style="margin:4px 0 8px">${esc(dataText.troopDesc(k))}</p>
      <div class="tb-each">${esc(t('army.camp.perTroop'))}</div><div class="kv" style="margin:4px 0 6px">${kv(t('army.camp.attack'), sel.atk)}${kv(t('army.camp.health'), sel.hp)}${kv(t('army.camp.power'), sel.power)}${kv(t('army.camp.load'), sel.load)}</div></div>
      <div class="tb-r"><label class="rng"><span>${esc(t('army.camp.amount'))}</span><b><span id="cN">${tv.n}</span><em> / ${fmtN(tv.max)}</em></b></label><input type="range" id="cR" min="1" max="${tv.max}" value="${tv.n}" aria-label="${esc(t('army.camp.amount'))}"><div class="tb-add"><span>${esc(t('army.camp.batchAdds'))}</span><b id="cAdd">${atkHp(sel.atk * tv.n, sel.hp * tv.n)}</b></div><div class="costs" id="cCost">${costHtml(tv.cost, have(h))}</div>
      <div class="row"><button class="btn ember" id="cGo">${esc(t('army.camp.train'))} · <span id="cT">${fmtT(tv.seconds)}</span></button></div></div></div>`;
  const pv = promoteView(A.troops, k, L, c.law('drills'), c.pacing, ui.pf, ui.pn, c.kindLvl('yard'));
  const promoBox = L ? promoteHtml(h, k, pv, !!tq) : '';
  const hc = healView(A, c.kindLvl('medtent'));
  const healBox = hq
    ? `<div class="li">${ic('person')}<div class="grow"><h4>${esc(t('army.camp.healing', { n: fmtN(hq.n) }))}</h4><div class="tbar"><i id="hBar" style="width:${(1 - queueRemainMs(hq, now) / hq.totalMs) * 100}%"></i></div><p id="hTime">${esc(t('army.camp.left', { t: fmtT(queueRemainMs(hq, now) / 1000) }))}</p></div></div>${speedBtns(h, hq, 'heal')}`
    : `<div class="li wrapm">${ic('person')}<div class="grow"><h4>${esc(t('army.camp.wounded', { n: fmtN(hc.n), cap: fmtN(woundCap(infirmaryLv(c))) }))}</h4><p>${esc(t(hc.n ? 'army.camp.woundedHint' : 'army.camp.noWounded'))}</p></div>${hc.n ? `<div class="costs" style="margin:0">${costHtml(hc.cost, have(h))}</div><button class="btn ice sm" id="hGo">${esc(t('army.camp.heal'))} · ${fmtT(hc.seconds)}</button>` : ''}</div>`;
  const tot = typeTotals(A.troops);
  const ov = TROOP_TYPES.map(
    (x) =>
      `<div class="ov">${tPort(x, bestTier(A.troops[x]), 44)}<div><b>${fmtN(tot[x].n)}</b><span>${esc(troopName(x))}</span><div class="ov-st">${atkHp(tot[x].atk, tot[x].hp)}</div></div></div>`,
  ).join('');
  const cap = campCaps(A, L, c.kindLvl('barracks'));
  const html = `<div class="m-kicker">${esc(L ? t('army.camp.kicker', { lvl: L }) : t('army.camp.kickerNone'))}</div><h2>${esc(t('army.camp.title'))}</h2>${guideCard(
    'camp',
    t('army.guide.camp.title'),
    [
      { ic: ic('wood'), text: t('army.guide.camp.1'), go: 'camp', done: L > 0 },
      { ic: '⚔️', text: t('army.guide.camp.2') },
      { ic: '🗺️', text: t('army.guide.camp.3'), go: 'map' },
      { ic: ic('person'), text: t('army.guide.camp.4') },
    ],
  )}
    <div class="ovgrid">${ov}</div><div class="kv capkv" style="margin-top:8px">${kv(t('army.camp.troopPower'), fmtN(troopPow(A.troops)))}${kv(t('army.camp.inCamp'), t('army.camp.troops', { n: fmtN(cap.inCamp) }))}<div id="cArmyCap"><span>${esc(t('army.camp.armyCap'))}</span><b>${esc(t('army.camp.troops', { n: fmtN(cap.army) }))}</b></div>${L ? `<div id="cBatchCap"><span>${esc(t('army.camp.batchCap'))}</span><b>${esc(t('army.camp.troops', { n: fmtN(cap.batch) }))}</b></div>` : ''}</div>
    <p class="wc-sm capnote">${esc(t('army.camp.capGrow', { a: cap.armyPerCamp, b: cap.batchPerCamp, c: cap.armyPerChief }))}</p>
    ${L ? '<canvas class="yard" id="cYard" aria-hidden="true"></canvas>' : ''}${L && !tq ? tabs + `<div class="tiers">${tiers}</div>` : ''}${trainBox}${promoBox}<div class="sec" id="cHeal">${esc(t('army.camp.infirmary'))}</div>${healBox}`;
  const reopen = () => h.modal.reopen(() => openCamp(h));
  const guideGo = () =>
    wireGuide(
      h.modal,
      {
        camp: () => {
          const b = c.B.camp;
          if (!b) return;
          h.sfx('ui');
          h.locateAt(b.x, b.y - 20, 30);
          h.modal.close();
          h.toast(t('city.toast.arrowTo', { name: esc(b.name) }), 'good');
        },
        map: () => {
          h.sfx('ui');
          h.openMap();
        },
      },
      reopen,
    );
  h.modal.open(
    html,
    null,
    tq || hq
      ? () => {
          const A2 = c.army;
          if ((tq && !A2.trainQ) || (hq && !A2.healQ) || (!tq && A2.trainQ) || (!hq && A2.healQ)) {
            if (tq && !A2.trainQ) ui.done = { k: tq.k, tier: tq.t, at: Date.now() };
            reopen();
            return;
          }
          const n2 = c.now();
          for (const [q, bar, time] of [
            [A2.trainQ, 'cBar', 'cTime'],
            [A2.healQ, 'hBar', 'hTime'],
          ] as const) {
            if (!q) continue;
            const r = queueRemainMs(q, n2);
            const e = h.modal.$(time);
            if (e) e.textContent = t('army.camp.left', { t: fmtT(r / 1000) });
            const b = h.modal.$(bar);
            if (b) b.style.width = (1 - r / q.totalMs) * 100 + '%';
          }
        }
      : null,
  );
  guideGo();
  // from the Medic Tent: straight to the wounded
  if (focus === 'heal') h.modal.$('cHeal')?.scrollIntoView?.({ block: 'start' });
  // the yard: the batch in training marches in; the one just done cheers; otherwise the selection drills
  const yard = h.modal.$('cYard') as HTMLCanvasElement | null;
  if (yard) {
    const done = ui.done && Date.now() - ui.done.at < 4000 ? ui.done : null;
    const show = tq ? { k: tq.k, tier: tq.t } : (done ?? { k, tier: tv.tier });
    new CampYard(yard, {
      k: show.k,
      tier: show.tier,
      march: tq ? { k: tq.k, tier: tq.t } : null,
      cheer: done && !tq ? Math.max(0.5, 3.5 - (Date.now() - done.at) / 1000) : 0,
    });
  }
  for (const b of h.modal.all('[data-ct]'))
    b.onclick = () => {
      ui.k = b.dataset.ct as TroopType;
      ui.pf = null;
      ui.pn = null;
      reopen();
    };
  for (const b of h.modal.all('[data-tt]'))
    b.onclick = () => {
      const i = Number(b.dataset.tt);
      if (i >= tv.unlocked) {
        h.toast(t('army.camp.needsCampToast', { lvl: TIERS[i]!.unlockCampLvl }), 'bad');
        return;
      }
      ui.tier = i;
      reopen();
    };
  const R = h.modal.$('cR') as HTMLInputElement | null;
  if (R)
    R.oninput = () => {
      ui.n = Number(R.value);
      const v = trainView(L, c.law('drills'), c.pacing, ui.tier, ui.n, c.kindLvl('yard'));
      h.modal.$('cN')!.textContent = String(v.n);
      const d = TIERS[v.tier]!;
      h.modal.$('cAdd')!.innerHTML = atkHp(d.atk * v.n, d.hp * v.n);
      const cc = h.modal.$('cCost')!;
      cc.innerHTML = costHtml(v.cost, have(h));
      h.fillIcons(cc);
      h.modal.$('cT')!.textContent = fmtT(v.seconds);
    };
  const go = h.modal.$('cGo');
  if (go)
    go.onclick = () => {
      const v = trainView(L, c.law('drills'), c.pacing, ui.tier, ui.n, c.kindLvl('yard'));
      if (h.army.act({ t: 'troops.train', k, tier: v.tier, n: v.n })) {
        h.sfx('build');
        recruitMarch(c, k, v.tier, v.n, 'in');
        reopen();
      }
    };
  for (const b of h.modal.all('[data-pf]'))
    b.onclick = () => {
      const f = Number(b.dataset.pf);
      const s = pv.steps[f];
      if (!s) return;
      if (s.needCamp !== null) {
        h.toast(t('army.camp.needsCampToast', { lvl: s.needCamp }), 'bad');
        return;
      }
      if (!s.own) {
        h.toast(t('army.camp.promoteNone', { name: troopName(k) }), 'bad');
        return;
      }
      ui.pf = f;
      ui.pn = null;
      reopen();
    };
  const pvNow = () =>
    promoteView(c.army.troops, k, L, c.law('drills'), c.pacing, ui.pf, ui.pn, c.kindLvl('yard'));
  const PR = h.modal.$('pR') as HTMLInputElement | null;
  if (PR)
    PR.oninput = () => {
      ui.pn = Number(PR.value);
      const v = pvNow();
      h.modal.$('pN')!.textContent = String(v.n);
      const cc = h.modal.$('pCost')!;
      cc.innerHTML = costHtml(v.cost, have(h));
      h.fillIcons(cc);
      h.modal.$('pT')!.textContent = fmtT(v.seconds);
    };
  const pg = h.modal.$('pGo');
  if (pg)
    pg.onclick = () => {
      const v = pvNow();
      if (v.from === null) return;
      if (h.army.act({ t: 'troops.promote', k, tier: v.from, n: v.n })) {
        h.sfx('build');
        recruitMarch(c, k, v.from + 1, v.n, 'in');
        ui.pn = null;
        reopen();
      }
    };
  const hg = h.modal.$('hGo');
  if (hg)
    hg.onclick = () => {
      if (h.army.act({ t: 'troops.heal' })) {
        h.sfx('build');
        reopen();
      }
    };
  const loc = h.modal.$('cLoc');
  if (loc)
    loc.onclick = () => {
      const b = c.B.camp;
      if (b) h.locateAt(b.x, b.y - 20, 14);
      h.modal.close();
      h.toast(t('army.camp.arrow'), 'good');
    };
  for (const b of h.modal.all('[data-qsp]'))
    b.onclick = () => {
      const [slot, kind] = (b.dataset.qsp ?? '').split(':') as [QueueSlot, QueueSpeedKind];
      h.army.speedup(slot, kind);
      reopen();
    };
}
