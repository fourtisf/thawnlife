/**
 * The Builders screen (the 🔨 pill on the HUD, +1 BUILDER on a busy building, the Build menu):
 * each builder and what it is building, the Second Builder for sale (the store price, or gems
 * after a second tap), the builders the Furnace adds at Lv.4, 8, 12 and 15, and the one VIP 3 adds. The store purchase goes through the shop
 * (`buyProduct`); the screen redraws once the new builder lands, whenever the server's answer
 * arrives.
 */
import { BUILDER_GEMS, t } from '@thawline/content';
import { fmtN, fmtT, esc, icI } from '../format';
import {
  builderSig,
  builderSlots,
  freeBuilders,
  furnaceBuildersAhead,
  type BuilderSlot,
} from '../builders-model';
import { nextBuild } from '../guide-model';
import { priceOf } from '../shop-model';
import { buyBuilderGems, maxBuilders } from '../../sim/actions';
import { builderFace as face } from '../builder-face';
import { guideCard, wireGuide } from './guide';
import { buyProduct } from './shop';
import type { ScreenHost } from './host';

function slotHtml(h: ScreenHost, s: BuilderSlot): string {
  const name = esc(t('city.builders.name', { n: s.n }));
  if (s.k === 'busy')
    return `<div class="bs-slot busy">${face(s.n)}<div class="grow"><small>${name} · <em>${esc(t('city.builders.working'))}</em></small><b><canvas data-spr="${esc(s.spr)}" width="48" height="48"></canvas>${esc(t('city.building.busyJob', { name: s.name, lvl: s.lvl }))}</b><div class="bar"><i id="bsB-${s.n}" style="width:${Math.round(s.pct * 100)}%"></i></div><small id="bsT-${s.n}">${esc(t('city.building.busyLeft', { time: fmtT(s.left) }))}</small></div><button class="btn ice sm" data-bjob="${esc(s.id)}">${esc(t('city.building.speedUp'))}</button></div>`;
  if (s.k === 'free')
    return `<div class="bs-slot free">${face(s.n)}<div class="grow"><small>${name} · <em>${esc(t('city.builders.free'))}</em></small><b>${esc(t('city.builders.freeText'))}</b></div><button class="btn ember sm" data-bfree="1">${esc(t('city.builders.build'))}</button></div>`;
  const lock = `<div class="bs-av lock" aria-hidden="true"><span>🔒</span></div>`;
  if (s.k === 'buy') {
    const off = h.shop.buyBlock !== null || h.shop.busy;
    const short = h.city.gems < BUILDER_GEMS;
    return `<div class="bs-slot buy" id="bsBuyRow"><span class="bs-tag">${esc(t('city.builders.buyTag'))}</span>${lock}<div class="grow"><small>${name} · <em>${esc(t('city.builders.locked'))}</em></small><b>🔨 ${esc(t('city.builders.buyTitle'))}</b><p>${esc(t('city.builders.buyText'))}</p></div><div class="bs-buys"><button class="btn ember" id="bsBuy" ${off ? 'disabled' : ''}>${esc(priceOf('builder', (id) => h.shop.price(id)))}</button><button class="btn ice bs-gem${short ? ' short' : ''}" id="bsGem">${icI('gem')}<span id="bsGemT">${esc(fmtN(BUILDER_GEMS))}</span></button></div></div>`;
  }
  if (s.k === 'furn')
    return `<div class="bs-slot furn">${lock}<div class="grow"><small>${name} · <em>${esc(t('city.builders.locked'))}</em></small><b>🔥 ${esc(t('city.builders.furnTitle'))}</b><p>${esc(t('city.builders.furnText', { lvl: s.lvl, now: h.city.furnace.lvl }))}</p></div><button class="btn ghost sm" data-bfurn="1">${esc(t('city.builders.furnBtn'))}</button></div>`;
  return `<div class="bs-slot vip">${lock}<div class="grow"><small>${name} · <em>${esc(t('city.builders.locked'))}</em></small><b>👑 ${esc(t('city.builders.vipTitle'))}</b><p>${esc(t('city.builders.vipText', { lv: h.city.vipLv() }))}</p></div><button class="btn ghost sm" id="bsVip">${esc(t('city.builders.vipBtn'))}</button></div>`;
}

export function openBuilders(h: ScreenHost): void {
  const c = h.city;
  let sig = '';
  /** The Second Builder was already here (online, it lands with the next state sync). */
  let had = c.builder2;
  // a toast, not a banner: the banner would sit behind this screen
  const welcome = () => {
    if (had || !c.builder2) return;
    had = true;
    h.toast(`🔨 <b>${esc(t('city.builders.got'))}</b> ${esc(t('city.builders.gotSub'))}`, 'good');
  };
  const stateSig = () => `${builderSig(c)}|${h.shop.busy ? 1 : 0}|${c.gems >= BUILDER_GEMS ? 1 : 0}`;
  const draw = (): string => {
    const slots = builderSlots(c);
    const buy = slots.some((s) => s.k === 'buy');
    // gems work everywhere; only the store price waits for the app
    const block = buy && h.shop.buyBlock ? t('city.builders.appNote') : null;
    const test = buy && h.shop.testStore ? t(h.shop.online ? 'shop.testStore' : 'shop.testLocal') : null;
    const notes = [block, test]
      .filter((x): x is string => !!x)
      .map((n) => `<div class="note">${esc(n)}</div>`)
      .join('');
    const all = !slots.some((s) => s.k === 'buy' || s.k === 'vip' || s.k === 'furn');
    const guide = guideCard('builders', t('city.guide.builders.title'), [
      { ic: '🔨', text: t('city.guide.builders.1') },
      { ic: '⏱', text: t('city.guide.builders.2') },
      { ic: '➕', text: t('city.guide.builders.3'), go: buy ? 'buy' : undefined, done: !buy },
      { ic: '👑', text: t('city.guide.builders.4'), done: c.vipLv() >= 3 },
      { ic: '🔥', text: t('city.guide.builders.5'), done: !furnaceBuildersAhead(c).length },
    ]);
    return `<div id="bldScreen"><div class="m-kicker">${esc(t('city.kicker'))}</div><h2>${esc(t('city.builders.title'))} <span class="bs-count" id="bsCount">${esc(t('city.builders.count', { free: freeBuilders(c), max: maxBuilders(c) }))}</span></h2><p class="sub">${esc(t('city.builders.sub'))}</p>${guide}<div class="bs-list">${slots.map((s) => slotHtml(h, s)).join('')}</div>${notes}${all ? `<div class="note">${esc(t('city.builders.owned'))}</div>` : ''}</div>`;
  };
  const tick = () => {
    if (!h.modal.$('bldScreen')) return;
    if (stateSig() !== sig) {
      welcome();
      h.modal.reopen(open);
      return;
    }
    if (armed && Date.now() > armed) {
      armed = 0;
      h.modal.$('bsGem')?.classList.remove('armed');
      const tx = h.modal.$('bsGemT');
      if (tx) tx.textContent = fmtN(BUILDER_GEMS);
    }
    for (const s of builderSlots(c)) {
      if (s.k !== 'busy') continue;
      const tm = h.modal.$(`bsT-${s.n}`);
      if (tm) tm.textContent = t('city.building.busyLeft', { time: fmtT(s.left) });
      const bar = h.modal.$(`bsB-${s.n}`);
      if (bar) bar.style.width = `${Math.round(s.pct * 100)}%`;
    }
  };
  const buy = () => {
    const b = h.modal.$('bsBuy');
    if (!b || h.shop.busy || h.shop.buyBlock) return;
    b.setAttribute('disabled', '');
    void buyProduct(h, 'builder', b).then(() => {
      welcome();
      if (h.modal.$('bldScreen')) h.modal.reopen(open);
    });
  };
  /** The gem button asks once more before it spends (armed for a few seconds). */
  let armed = 0;
  const gem = () => {
    const b = h.modal.$('bsGem');
    if (!b || c.builder2) return;
    if (c.gems < BUILDER_GEMS) {
      h.toast(esc(t('city.builders.gemShort', { n: fmtN(BUILDER_GEMS - c.gems) })), 'bad');
      h.shop.trigger('not_enough_gems');
      h.openShop('topup', 'gems');
      return;
    }
    if (Date.now() > armed) {
      armed = Date.now() + 6000;
      b.classList.add('armed');
      const tx = h.modal.$('bsGemT');
      if (tx) tx.textContent = t('city.builders.gemConfirm', { n: fmtN(BUILDER_GEMS) });
      return;
    }
    armed = 0;
    if (buyBuilderGems(c)) {
      welcome();
      h.save();
    }
    if (h.modal.$('bldScreen')) h.modal.reopen(open);
  };
  const open = () => {
    sig = stateSig();
    armed = 0;
    h.modal.open(draw(), null, tick);
    for (const el of h.modal.all('[data-bjob]')) el.onclick = () => h.openBuilding(el.dataset.bjob ?? '');
    const free = h.modal.all('[data-bfree]');
    for (const el of free)
      el.onclick = () => {
        // the build the guide suggests, else the Build menu
        const nb = nextBuild(c);
        if (nb && nb.kind !== 'busy' && nb.act.k === 'building') h.openBuilding(nb.id);
        else h.openBuildMenu();
      };
    const bb = h.modal.$('bsBuy');
    if (bb) bb.onclick = buy;
    const gb = h.modal.$('bsGem');
    if (gb) gb.onclick = gem;
    const vip = h.modal.$('bsVip');
    if (vip) vip.onclick = () => h.openVip();
    for (const el of h.modal.all('[data-bfurn]')) el.onclick = () => h.openBuilding('furnace');
    wireGuide(
      h.modal,
      {
        buy: () => {
          const row = h.modal.$('bsBuyRow');
          row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          row?.classList.remove('flash');
          void row?.offsetWidth;
          row?.classList.add('flash');
        },
      },
      () => h.modal.reopen(open),
    );
  };
  open();
  h.track('screen_view', { screen: 'builders' });
}
