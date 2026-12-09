/**
 * The M10 top-up sections of the shop: the Daily Deal, the Growth Fund (bought once, then claimed
 * milestone by milestone as the furnace grows) and the legendary outfit bundles. Buying goes
 * through the store like every product (`data-buy`, wired by the shop); claiming a fund milestone
 * goes to the server (`ShopPort.claimFund`).
 */
import { t, type ProductId } from '@thawline/content';
import type { FundBody, ShopBody } from '@thawline/shared';
import { esc, fmtN, ic } from '../format';
import {
  bundleViews,
  dealView,
  fundView,
  valueView,
  vipChip,
  type PackItem,
  type ShopViewOptions,
} from '../shop-model';
import type { ScreenHost } from './host';
import { boostIcon } from './items';

type Opts = Pick<ShopViewOptions, 'now' | 'block' | 'price'>;

const optsOf = (h: ScreenHost): Opts => ({
  now: h.city.now(),
  block: h.shop.buyBlock,
  price: (id: ProductId) => h.shop.price(id),
});

/** A pack's contents as chips (resources with their icon, boosts with theirs). */
export const packChips = (xs: PackItem[]): string =>
  xs
    .map((x) => {
      const icon = x.ic ? ic(x.ic) : x.boost ? boostIcon(x.boost) : '';
      return `<span class="it${x.boost ? ` bstchip b-${x.boost}` : ''}">${icon} ${esc(x.label)}</span>`;
    })
    .join('');

const off = (disabled: boolean, busy: boolean): string => (disabled || busy ? 'disabled' : '');

/** "+399 VIP" under a buy button. */
export const vipLine = (id: ProductId): string => `<small class="vipc">${esc(vipChip(id))}</small>`;

/** The value ribbon and "Worth 950 Gems" (the game's own gem prices, `valueView`), if it has one. */
export function valueRow(id: ProductId, extra = ''): string {
  const v = valueView(id);
  if (!v) return '';
  return `<div class="valrow"><span class="valx">${esc(v.x)}</span><span class="worth">${ic('gem')} ${esc(v.worth)}</span>${extra ? `<small>${esc(extra)}</small>` : ''}</div>`;
}

export function dealHtml(h: ScreenHost, b: ShopBody, busy: boolean): string {
  const v = dealView(b, optsOf(h));
  const next = v.next ? `<small id="dealNext">${esc(t('shop.deal.next', { t: v.next }))}</small>` : '';
  return `<div class="deal" id="shDeal"><div class="deal-h"><span class="ftag">${esc(t('shop.deal.kicker'))}</span>${next}</div><h3>${esc(v.title)}</h3><div class="d">${esc(v.desc)}</div><div class="items">${packChips(v.items)}</div>${v.next ? '' : valueRow('daily')}<button class="btn ${v.next ? 'ghost' : 'ember'}" data-buy="daily" ${off(v.disabled, busy)}>${esc(v.btn)}</button>${v.next ? '' : vipLine('daily')}</div>`;
}

/** The "new deal in" line, refreshed by the shop's tick. */
export function dealNextText(h: ScreenHost, b: ShopBody): string | null {
  const v = dealView(b, optsOf(h));
  return v.next ? t('shop.deal.next', { t: v.next }) : null;
}

export function fundHtml(h: ScreenHost, b: ShopBody, busy: boolean): string {
  const v = fundView(b, optsOf(h));
  const steps = v.steps
    .map((s) => {
      const body = `<span>${esc(s.lv)}</span><b>${ic('gem')} ${esc(s.g)}</b>`;
      if (s.state === 'ready')
        return `<button class="fst ready" data-fund="${s.i}">${body}<em>${esc(t('shop.fund.claim'))}</em></button>`;
      return `<div class="fst ${s.state}">${body}${s.state === 'got' ? '<em>✓</em>' : ''}</div>`;
    })
    .join('');
  const action = v.btn
    ? `${valueRow('fund')}<button class="btn ember" data-buy="fund" ${off(v.disabled, busy)}>${esc(v.btn)}</button>${vipLine('fund')}`
    : `<div class="fund-prog" id="fundProg">${esc(v.progress ?? '')}</div>`;
  return `<div class="fund ${v.on ? 'on' : ''}" id="shFund"><h3>${esc(v.title)}</h3><div class="d">${esc(v.desc)}</div><div class="fund-steps">${steps}</div>${action}</div>`;
}

export function bundlesHtml(h: ScreenHost, b: ShopBody, busy: boolean): string {
  const cards = bundleViews(b, optsOf(h))
    .map(
      (v) =>
        `<div class="lgb ${v.owned ? 'own' : ''}" style="--aura:${esc(v.aura)}"><canvas data-skin="${esc(v.skin)}" width="160" height="160"></canvas><b>${esc(v.name)}</b><small>${esc(v.bonus)}</small><div class="items">${packChips(v.items)}</div>${v.owned ? '' : valueRow(v.id)}<button class="btn ${v.owned ? 'ghost' : 'ember'}" data-buy="${esc(v.id)}" ${off(v.disabled, busy)}>${esc(v.btn)}</button>${v.owned ? '' : vipLine(v.id)}</div>`,
    )
    .join('');
  return `<div class="m-kicker" style="margin-top:16px">${esc(t('shop.legend.kicker'))}</div><p class="sub">${esc(t('shop.legend.sub'))}</p><div class="lgb-row" id="shBundles">${cards}</div>`;
}

/** Fund claim buttons: the server pays, the screen shows the new fund state. */
export function wireFund(h: ScreenHost, onView: (f: FundBody | null) => void): void {
  for (const b of h.modal.all('[data-fund]'))
    b.onclick = () => {
      const i = Number(b.dataset.fund);
      b.setAttribute('disabled', '');
      void h.shop.claimFund(i).then((r) => {
        if (!r) {
          onView(null);
          return;
        }
        h.sfx('coin');
        h.fly.reward(r.reward, b);
        h.toast(esc(t('shop.fund.claimed', { g: fmtN(r.reward.g ?? 0) })), 'ember');
        h.save();
        onView(r.view);
      });
    };
}
