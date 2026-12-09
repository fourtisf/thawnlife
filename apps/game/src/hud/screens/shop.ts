/**
 * The shop, the First Top-Up Gift, VIP and the offer pop-up (prototype `openShop`, `openFirstBuy`,
 * `openVip`, `openOffer`). Purchases go through the device's store and the server
 * (`ShopPort.buy`): this screen only shows what the server granted. Where buying is not possible
 * (the web, local play) the buttons are off and a note says why.
 */
import { SHOP, dataText, productOf, t, type I18nKey, type ProductId } from '@thawline/content';
import { bannerHero, type PurchaseResultBody } from '@thawline/shared';
import { clientPlatform } from '../../net/native';
import { localShopBody } from '../../net/shop-port';
import { esc, ic } from '../format';
import {
  firstStrip,
  isProduct,
  offerView,
  priceOf,
  productName,
  shopView,
  vipChip,
  vipView,
  type GemCardView,
  type ShopCardView,
} from '../shop-model';
import { lootHtml, tk } from '../world-model';
import { legalLinks } from './account';
import type { ScreenHost } from './host';
import { itemsTab, itemsTick, wireItemsTab } from './items';
import { shopOutfitsHtml, wireOutfits } from './outfits';
import { showReceipt } from './receipt';
import { bundlesHtml, dealHtml, dealNextText, fundHtml, valueRow, vipLine, wireFund } from './topup';

/** The shop's tabs (M10): top-up products, and combat boosts for gems. */
export type ShopTab = 'topup' | 'items';
/** A section of TOP-UP to scroll to as the shop opens (the gem `+` and "not enough gems"). */
export type ShopFocus = 'gems';
const shopUi = { tab: 'topup' as ShopTab };

const heroOf = (h: ScreenHost): string => bannerHero(h.city.now(), h.city.pacing.bannerRotationSec);

/**
 * Buy one product through the store and the server, then tell the player what came in (prototype
 * `buy`: VIP points toast, VIP level banner, the First Top-Up Gift unlocking). Null when nothing
 * was bought (cancelled, refused, pending at the store, or not possible here). With `receipt` (the
 * shop and the offer pop-up) one receipt card lists it all instead of the toasts and banners;
 * screens that show the result themselves (the Builders, the Frost Pass) keep the toasts.
 */
export async function buyProduct(
  h: ScreenHost,
  id: ProductId,
  from: HTMLElement | null,
  o: { receipt?: boolean } = {},
): Promise<PurchaseResultBody | null> {
  if (h.shop.busy) return null;
  const c = h.city;
  const vip0 = c.vipLv();
  const first0 = c.live.firstTopUp;
  const r = await h.shop.buy(id);
  if (!r) return null;
  h.sfx('win');
  if (r.replay) {
    h.toast(esc(t('shop.thanks')), 'good');
    return r;
  }
  h.fly.reward(r.reward, from);
  if (o.receipt) {
    showReceipt(h, r, { firstNew: first0 === 0 && r.firstTopUp >= 1, vipUp: r.vip > vip0 ? r.vip : null });
    h.save();
    return r;
  }
  h.toast(t('shop.vipGain', { name: esc(productName(r.product)), n: r.vipPts }), 'ember');
  if (r.duplicateGems) h.toast(esc(t('shop.duplicate', { g: r.duplicateGems })), '');
  // M10: a legendary outfit is worn at once; boosts wait in ITEMS
  if (r.skin) {
    const name = dataText.skinName(r.skin);
    h.banner(name, t('shop.gotSkin', { name }), ''); // the banner sets text, not HTML
  }
  if (r.boosts && Object.keys(r.boosts).length) h.toast(esc(t('shop.gotBoosts')), 'good');
  if (r.vip > vip0) h.banner(t('vip.title', { lv: r.vip }), tk(`vip.perk.${r.vip}`), '');
  if (first0 === 0 && r.firstTopUp >= 1)
    setTimeout(() => h.toast(t('shop.firstTopUp.unlocked'), 'ember'), 900);
  h.save();
  return r;
}

function cardHtml(v: ShopCardView, busy: boolean): string {
  const title = v.id.startsWith('gems') ? `${ic('gem')} ${esc(v.title)}` : esc(v.title);
  const off = v.disabled || busy;
  return `<div class="card"><h4>${title}</h4><div class="d">${esc(v.desc)}</div>${v.owned ? '' : valueRow(v.id)}<button class="btn ${v.disabled ? 'ghost' : 'ice'}" data-buy="${esc(v.id)}" ${off ? 'disabled' : ''}>${esc(v.btn)}</button>${v.owned ? '' : vipLine(v.id)}</div>`;
}

/** Gem piles, back row first: [x, y, width] in a 120×80 box, one more row per tier. */
const PILES: readonly (readonly [number, number, number])[][] = [
  [[60, 42, 44]],
  [
    [46, 46, 34],
    [74, 40, 40],
  ],
  [
    [60, 30, 32],
    [40, 50, 34],
    [80, 50, 34],
  ],
  [
    [47, 30, 30],
    [73, 30, 30],
    [33, 52, 32],
    [60, 52, 34],
    [87, 52, 32],
  ],
  [
    [60, 18, 28],
    [44, 36, 30],
    [76, 36, 30],
    [28, 56, 30],
    [60, 56, 34],
    [92, 56, 30],
  ],
  [
    [60, 12, 24],
    [44, 28, 26],
    [76, 28, 26],
    [28, 46, 28],
    [60, 46, 30],
    [92, 46, 28],
    [16, 64, 24],
    [44, 64, 28],
    [76, 64, 28],
    [104, 64, 24],
  ],
];

/** One faceted gem (24×20), drawn by the pile art through `<use>`. */
const GEM_DEFS =
  '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="gemFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9f8ff"/><stop offset=".45" stop-color="#58cdf7"/><stop offset="1" stop-color="#1767c4"/></linearGradient><symbol id="gemOne" viewBox="0 0 24 20"><path d="M6 1h12l5 6-11 12L1 7z" fill="url(#gemFill)"/><path d="M6 1h12l-3 6H9z" fill="#fff" opacity=".42"/><path d="M1 7h22M9 7l3 12 3-12M6 1l3 6 3-6 3 6 3-6" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width=".7" stroke-linejoin="round"/></symbol></defs></svg>';

const SPARK = (x: number, y: number, r: number): string =>
  `<path d="M${x} ${y - r}l${r * 0.28} ${r * 0.72} ${r * 0.72} ${r * 0.28}-${r * 0.72} ${r * 0.28}-${r * 0.28} ${r * 0.72}-${r * 0.28}-${r * 0.72}-${r * 0.72}-${r * 0.28} ${r * 0.72}-${r * 0.28}z" fill="#fff"/>`;

function gemArt(tier: number): string {
  const pile = PILES[Math.min(PILES.length, Math.max(1, tier)) - 1]!;
  const gems = pile
    .map(([x, y, w]) => {
      const h = (w * 20) / 24;
      return `<use href="#gemOne" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}"/>`;
    })
    .join('');
  const sparks = tier >= 4 ? SPARK(18, 18, 6) + SPARK(102, 22, 5) + (tier >= 6 ? SPARK(98, 6, 4) : '') : '';
  return `<svg class="gem-art" viewBox="0 0 120 80" aria-hidden="true">${gems}${sparks}</svg>`;
}

/** The gem packs, front and centre: a pile that grows with the pack, the bonus and a ribbon. */
function gemsHtml(cards: GemCardView[], busy: boolean): string {
  const tiles = cards
    .map((g) => {
      const tag = g.tag ? `<span class="gem-tag ${g.tag.kind}">${esc(g.tag.text)}</span>` : '';
      const more = g.more ? `<span class="gem-more">${esc(g.more)}</span>` : '';
      const bonus = g.bonus
        ? `<span class="gem-bonus">${esc(g.bonus)}</span>`
        : '<span class="gem-bonus none"></span>';
      return `<button class="gem-card t${g.tier}${g.tag ? ' ' + g.tag.kind : ''}" data-buy="${esc(g.id)}" ${g.disabled || busy ? 'disabled' : ''}>${tag}${more}${gemArt(g.tier)}<b class="gem-n">${esc(g.gems)}</b><span class="gem-name">${esc(g.title)}</span>${bonus}<span class="gem-price">${esc(g.btn)}</span><span class="gem-vip">${esc(vipChip(g.id))}</span></button>`;
    })
    .join('');
  return `<section class="gem-shop" id="shGems">${GEM_DEFS}<div class="gem-head">${ic('gem')}<div><h3>${esc(t('shop.gems.title'))}</h3><p>${esc(t('shop.gems.sub'))}</p></div></div><div class="gem-grid">${tiles}</div></section>`;
}

const offerItems = (items: [string, string][]): string =>
  items.map(([icon, s]) => `<span class="it">${icon ? ic(icon) + ' ' : ''}${esc(s)}</span>`).join('');

/** The store that takes the payment, by platform (the web build names both). */
const STORE_KEY: Record<ReturnType<typeof clientPlatform>, I18nKey> = {
  android: 'shop.trust.store.android',
  ios: 'shop.trust.store.ios',
  web: 'shop.trust.store.web',
};

/** The foot of TOP-UP: who takes the payment, when items arrive, what to do if one is missing. */
function trustHtml(h: ScreenHost): string {
  const help = t(h.shop.canRestore ? 'shop.trust.help' : 'shop.trust.helpNoRestore');
  const restore = h.shop.canRestore
    ? `<button class="btn ghost sm" id="shopRestore">${esc(t('shop.restore'))}</button>`
    : '';
  const links = restore + legalLinks(h, ['support']);
  return `<div class="shtrust" id="shTrust"><b>🔒 ${esc(t('shop.trust.title', { store: t(STORE_KEY[clientPlatform()]) }))}</b><ul><li>${esc(t('shop.trust.deliver'))}</li><li>${esc(help)}</li></ul>${links ? `<div class="row">${links}</div>` : ''}<p>${esc(t('shop.vipNote'))}</p><p>${esc(t('shop.value.note'))}</p></div>`;
}

/** VIP level, the bar to the next one and the points still needed; opens the VIP screen. */
function vipBarHtml(pts: number): string {
  const v = vipView(pts);
  return `<button class="shvip" id="shVip"><span class="vipb">VIP ${v.lv}</span><span class="shvip-bar"><i style="width:${v.pct.toFixed(1)}%"></i></span><small>${esc(v.note)}</small></button>`;
}

/** Jump chips for the long TOP-UP page; they stay at the top while it scrolls. */
function navHtml(): string {
  const chips: [string, I18nKey][] = [
    ['shOffers', 'shop.nav.offers'],
    ['shGems', 'shop.nav.gems'],
    ['shSkins', 'shop.nav.skins'],
    ['shMore', 'shop.nav.more'],
  ];
  return `<nav class="shnav" aria-label="${esc(t('shop.title'))}">${chips.map(([id, k]) => `<button data-jump="${id}">${esc(t(k))}</button>`).join('')}</nav>`;
}

/** Opens on TOP-UP unless a tab is named (the HUD boost badges open ITEMS). */
export function openShop(h: ScreenHost, tab: ShopTab = 'topup', focus?: ShopFocus): void {
  shopUi.tab = tab;
  const c = h.city;
  let body = localShopBody(c);
  /** The First Top-Up state the screen shows (a purchase's state can land after the redraw). */
  let shownFirst = c.live.firstTopUp;
  const draw = () => {
    shownFirst = c.live.firstTopUp;
    const now = c.now();
    const price = (id: ProductId) => h.shop.price(id);
    const v = shopView(body, {
      now,
      block: h.shop.buyBlock,
      price,
      bannerHero: heroOf(h),
      offer: h.shop.offer(),
    });
    const strip = firstStrip(c.live.firstTopUp, priceOf('gems500', price));
    const fb = strip
      ? `<button class="fbstrip" id="fbOpen"><span class="fbs-t">${esc(t('shop.firstTopUp.strip'))}</span><span class="fbs-d">${esc(strip.desc)}</span><b>${esc(strip.btn)}</b></button>`
      : '';
    const test = h.shop.testStore ? t(h.shop.online ? 'shop.testStore' : 'shop.testLocal') : null;
    const notes = [v.block, test].filter((x): x is string => !!x);
    const note = notes.map((n) => `<div class="note" id="shopNote">${esc(n)}</div>`).join('');
    const busy = h.shop.busy;
    const busyNote = busy ? `<div class="shbusy" id="shopBusy">${esc(t('shop.busy'))}</div>` : '';
    const o = v.offer;
    const offer = o
      ? `<div class="feat"><span class="ftag" id="shOfT">${esc(t('shop.offerTag', { t: o.left }))}</span><h3>${esc(o.title)}</h3><div class="feat-d">${esc(o.desc)}</div><div class="items">${offerItems(o.items)}</div>${valueRow(o.product)}<button class="btn ember" data-buy="${esc(o.product)}" ${o.disabled || busy ? 'disabled' : ''}>${esc(o.price)}</button>${vipLine(o.product)}</div>`
      : '';
    const s = v.starter;
    // once bought, the Welcome Pack leaves the page
    const starter = s.owned
      ? ''
      : `<div class="feat" id="shStarter"><span class="ftag">${esc(t('shop.welcome.tag'))}</span><h3>${esc(s.title)}</h3><div class="feat-d">${esc(t('shop.welcome.sub'))}</div>
      <div class="items"><span class="it">${esc(t('shop.perk.speed'))}</span><span class="it">${esc(t('shop.perk.carry'))}</span>${lootHtml(productOf('starter')?.reward)}</div>
      ${valueRow('starter', t('shop.welcome.plus'))}<button class="btn ember" data-buy="starter" ${s.disabled || busy ? 'disabled' : ''}>${esc(s.btn)}</button>${vipLine('starter')}</div>`;
    const tabs = (['topup', 'items'] as const)
      .map(
        (k) =>
          `<button class="tab ${shopUi.tab === k ? 'on' : ''}" data-shtab="${k}">${esc(t(k === 'topup' ? 'shop.tab.topup' : 'shop.tab.items'))}</button>`,
      )
      .join('');
    const head = `<div id="shopScreen"><div class="m-kicker">${esc(v.kicker)}</div><h2>${esc(t('shop.title'))}</h2><div class="tabs">${tabs}</div>`;
    if (shopUi.tab === 'items') return `${head}${itemsTab(h)}</div>`;
    const offers = `<section class="shsec" id="shOffers"><div class="shsec-h"><h3>${esc(t('shop.offers.title'))}</h3><p>${esc(t('shop.offers.sub'))}</p></div>${offer}${starter}${dealHtml(h, body, busy)}</section>`;
    const more = `<section class="shsec" id="shMore"><div class="shsec-h"><h3>${esc(t('shop.more.title'))}</h3></div><div class="grid3">${v.grid.map((g) => cardHtml(g, busy)).join('')}</div></section>`;
    return `${head}${note}${busyNote}${vipBarHtml(c.vipPts)}${navHtml()}${fb}${offers}${gemsHtml(v.gems, busy)}${fundHtml(h, body, busy)}<section class="shsec" id="shSkins">${bundlesHtml(h, body, busy)}${shopOutfitsHtml(h)}</section>${more}${trustHtml(h)}</div>`;
  };
  const boostTick = itemsTick(h, () => h.modal.reopen(open));
  const tick = () => {
    if (!h.modal.$('shopScreen')) return;
    if (shopUi.tab === 'items') {
      boostTick();
      return;
    }
    if (c.live.firstTopUp !== shownFirst) {
      h.modal.reopen(open);
      return;
    }
    const dn = h.modal.$('dealNext');
    const next = dn ? dealNextText(h, body) : null;
    if (dn && next && dn.textContent !== next) dn.textContent = next;
    const o = h.shop.offer();
    const el = h.modal.$('shOfT');
    if (!!o !== !!el) {
      h.modal.reopen(open);
      return;
    }
    if (o && el)
      el.textContent = t('shop.offerTag', { t: offerView(o, c.now(), heroOf(h), () => null, null).left });
  };
  const open = () => {
    h.modal.open(draw(), null, tick);
    for (const b of h.modal.all('[data-shtab]'))
      b.onclick = () => {
        shopUi.tab = b.dataset.shtab as ShopTab;
        h.sfx('ui');
        if (shopUi.tab === 'items') h.track('screen_view', { screen: 'items' });
        h.modal.reopen(open);
      };
    wireItemsTab(h, () => h.modal.reopen(open));
    wireOutfits(h, () => h.modal.reopen(open));
    wireFund(h, (f) => {
      if (f) body = { ...body, fund: f };
      if (h.modal.$('shopScreen')) h.modal.reopen(open);
    });
    for (const b of h.modal.all('[data-buy]'))
      b.onclick = () => {
        const id = b.dataset.buy ?? '';
        if (!isProduct(id) || h.shop.busy) return;
        if (id.startsWith('offer.')) h.track('offer_click', { id: id.slice(6), from: 'shop' });
        const p = buyProduct(h, id, b, { receipt: true });
        h.modal.reopen(open);
        void p.then((r) => {
          if (r) void refresh();
          else if (h.modal.$('shopScreen')) h.modal.reopen(open);
        });
      };
    for (const b of h.modal.all('[data-jump]'))
      b.onclick = () => {
        h.sfx('ui');
        h.modal.$(b.dataset.jump ?? '')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    const fb = h.modal.$('fbOpen');
    if (fb) fb.onclick = () => h.openFirstBuy();
    const vb = h.modal.$('shVip');
    if (vb) vb.onclick = () => h.openVip();
    const rs = h.modal.$('shopRestore');
    if (rs) rs.onclick = () => void h.shop.restore();
  };
  const refresh = async () => {
    const b = await h.shop.shop();
    if (!b || !h.modal.$('shopScreen')) return;
    body = b;
    h.modal.reopen(open);
  };
  open();
  if (focus === 'gems' && shopUi.tab === 'topup') h.modal.$('shGems')?.scrollIntoView({ block: 'start' });
  h.track('shop_open', { first: c.live.firstTopUp });
  void refresh();
}

export function openFirstBuy(h: ScreenHost): void {
  const c = h.city;
  const st = c.live.firstTopUp;
  const g = SHOP.firstTopUp;
  const action =
    st === 2
      ? `<span class="pill2 good">${esc(t('shop.firstTopUp.claimed'))}</span>`
      : st === 1
        ? `<button class="btn ember" id="fbGo">${esc(t('shop.firstTopUp.go'))}</button>`
        : `<button class="btn ember" id="fbShop">${esc(t('shop.firstTopUp.shop'))}</button>`;
  const html = `<div id="fbScreen"><div class="center"><div class="m-kicker">${esc(t('shop.firstTopUp.kicker'))}</div><h2>${esc(t('shop.firstTopUp.title'))}</h2><p class="sub">${esc(t('shop.firstTopUp.sub'))}</p></div>
    <div class="fbgrid"><div class="fbc big"><canvas data-skin="${esc(g.skin)}" width="200" height="200"></canvas><b>${esc(t('shop.firstTopUp.skin'))}</b><small>${esc(t('shop.firstTopUp.skinSub'))}</small></div><div class="fbc big"><canvas data-pet="${esc(g.pet)}" width="200" height="200"></canvas><b>${esc(t('shop.firstTopUp.pet'))}</b><small>${esc(t('shop.firstTopUp.petSub'))}</small></div></div>
    <div class="items center" style="justify-content:center">${lootHtml(g.reward)}</div>
    <div class="row" style="margin-top:8px">${action}</div>${h.shop.buyBlock && st === 0 ? `<div class="note">${esc(t(h.shop.buyBlock === 'app' ? 'shop.needApp' : 'shop.needOnline'))}</div>` : ''}</div>`;
  h.modal.open(html);
  const s = h.modal.$('fbShop');
  if (s) s.onclick = () => h.openShop();
  const go = h.modal.$('fbGo');
  if (go)
    go.onclick = () => {
      go.setAttribute('disabled', '');
      void h.shop.claimFirstTopUp().then((r) => {
        if (!r) {
          if (h.modal.$('fbScreen')) h.modal.reopen(() => openFirstBuy(h));
          return;
        }
        c.live = { ...c.live, firstTopUp: 2 };
        // the prototype puts the outfit on straight away
        if (c.army.skin !== r.skin && c.army.skins.includes(r.skin as never))
          h.army.act({ t: 'skins.wear', id: r.skin as never });
        h.fly.reward(r.reward, go);
        h.banner(t('shop.firstTopUp.banner'), t('shop.firstTopUp.bannerSub'), '');
        h.sfx('win');
        h.save();
        if (h.modal.$('fbScreen')) h.modal.reopen(() => openFirstBuy(h));
      });
    };
}

export function openVip(h: ScreenHost): void {
  const v = vipView(h.city.vipPts);
  const rows = v.rows
    .map((r) => `<div class="${r.on ? 'on' : ''}"><b>${esc(r.title)}</b>${esc(r.perk)}</div>`)
    .join('');
  const html = `<div id="vipScreen"><div class="m-kicker">${esc(t('vip.kicker'))}</div><h2>${esc(t('vip.title', { lv: v.lv }))}</h2><p class="sub">${esc(t('vip.sub'))}</p>
    <div class="tbar"><i style="width:${v.pct}%"></i></div><div class="note" style="margin-top:0;text-align:left">${esc(v.note)}</div>
    <div class="vipl">${rows}</div><div class="row" style="margin-top:14px"><button class="btn ember" id="vShop">${esc(t('vip.shop'))}</button></div></div>`;
  h.modal.open(html);
  const b = h.modal.$('vShop');
  if (b) b.onclick = () => h.openShop();
}

/** The offer on screen (its timer chip): items, countdown and the store button. */
export function openOffer(h: ScreenHost): void {
  const c = h.city;
  const o = h.shop.offer();
  if (!o) return;
  const v = offerView(o, c.now(), heroOf(h), (id) => h.shop.price(id), h.shop.buyBlock);
  h.track('offer_click', { id: o.id, from: 'chip' });
  const block = h.shop.buyBlock
    ? t(h.shop.buyBlock === 'app' ? 'shop.needApp' : 'shop.needOnline')
    : h.shop.testStore
      ? t('shop.testStore')
      : null;
  const html = `<div id="offerScreen"><div class="center"><div class="m-kicker">${esc(t('offer.kicker'))} · <span id="ofT">${esc(v.left)}</span></div><h2>${esc(v.title)}</h2><p class="sub">${esc(v.desc)}</p></div>
    <div class="feat"><div class="items" style="justify-content:center">${offerItems(v.items)}</div>${valueRow(v.product)}<div class="center"><button class="btn ember" id="ofBuy" ${v.disabled ? 'disabled' : ''}>${esc(v.price)}</button>${vipLine(v.product)}</div></div>${block ? `<div class="note">${esc(block)}</div>` : ''}</div>`;
  h.modal.open(html, null, () => {
    const now = h.shop.offer();
    if (!now || now.id !== o.id) {
      if (h.modal.$('offerScreen')) h.modal.close();
      return;
    }
    const e = h.modal.$('ofT');
    if (e) e.textContent = offerView(now, c.now(), heroOf(h), () => null, null).left;
  });
  const b = h.modal.$('ofBuy');
  if (b)
    b.onclick = () => {
      b.setAttribute('disabled', '');
      void buyProduct(h, v.product, b, { receipt: true }).then((r) => {
        if (r) {
          if (h.modal.$('offerScreen')) h.modal.close();
        } else if (h.modal.$('offerScreen')) b.removeAttribute('disabled');
      });
    };
}
