/**
 * The purchase receipt: after a purchase made in the shop, one card says exactly what arrived (the
 * items, the outfit, the perk, the VIP points and a VIP level reached) and, after the first
 * purchase, leads to the First Top-Up Gift. It sits above the open screen, so the shop stays where
 * it was underneath; OK, Esc, Enter or a tap beside the card closes it.
 */
import { dataText, productOf, t } from '@thawline/content';
import type { PurchaseResultBody } from '@thawline/shared';
import { esc, fmtN } from '../format';
import { boostItems, productName } from '../shop-model';
import { lootHtml, tk } from '../world-model';
import type { ScreenHost } from './host';
import { packChips } from './topup';

export interface ReceiptOptions {
  /** This purchase unlocked the First Top-Up Gift. */
  firstNew: boolean;
  /** The VIP level reached by this purchase (null when it stayed). */
  vipUp: number | null;
}

let current: { el: HTMLElement; off: () => void } | null = null;

export function closeReceipt(): void {
  if (!current) return;
  current.off();
  current.el.remove();
  current = null;
}

/** The lines below the item chips: the outfit, the perk, gems for a duplicate. */
function perkLines(r: PurchaseResultBody): string[] {
  const out: string[] = [];
  if (r.skin) out.push(t('shop.receipt.skin', { name: dataText.skinName(r.skin) }));
  const perk = productOf(r.product)?.perk;
  if (perk === 'starter') out.push(`${t('shop.perk.speed')} · ${t('shop.perk.carry')}`);
  else if (perk === 'builder2') out.push(t('offer.builder'));
  else if (perk === 'monthly') out.push(t('shop.receipt.monthly'));
  else if (perk === 'passPrem') out.push(t('shop.receipt.pass'));
  else if (perk === 'fund') out.push(t('shop.receipt.fund'));
  if (r.boosts && Object.keys(r.boosts).length) out.push(t('shop.receipt.boosts'));
  if (r.duplicateGems) out.push(t('shop.duplicate', { g: fmtN(r.duplicateGems) }));
  return out;
}

export function receiptHtml(r: PurchaseResultBody, o: ReceiptOptions): string {
  const chips = lootHtml(r.reward) + packChips(boostItems(r.boosts));
  const lines = perkLines(r)
    .map((l) => `<li>${esc(l)}</li>`)
    .join('');
  const up = o.vipUp
    ? `<small>${esc(t('shop.receipt.vipUp', { lv: o.vipUp, perk: tk(`vip.perk.${o.vipUp}`) }))}</small>`
    : '';
  const first = o.firstNew
    ? `<div class="rcpt-first"><b>🎁 ${esc(t('shop.receipt.first'))}</b><small>${esc(t('shop.receipt.firstSub'))}</small><button class="btn ember" id="rcptFirst">${esc(t('shop.firstTopUp.go'))}</button></div>`
    : '';
  return `<div class="rcpt-card glass" role="dialog" aria-modal="true" aria-labelledby="rcptT">
    <div class="rcpt-check" aria-hidden="true">✓</div>
    <div class="m-kicker">${esc(t('shop.receipt.kicker'))}</div>
    <h3 id="rcptT">${esc(t('shop.receipt.title'))}</h3>
    <div class="rcpt-name">${esc(productName(r.product))}</div>
    ${chips || lines ? `<div class="rcpt-sec">${esc(t('shop.receipt.got'))}</div>` : ''}
    ${chips ? `<div class="items rcpt-items">${chips}</div>` : ''}
    ${lines ? `<ul class="rcpt-lines">${lines}</ul>` : ''}
    <div class="rcpt-vip"><span class="vipb">VIP</span><b>${esc(t('shop.receipt.vip', { n: fmtN(r.vipPts) }))}</b>${up}</div>
    ${first}
    <button class="btn ${o.firstNew ? 'ghost' : 'ember'}" id="rcptOk">${esc(t('shop.receipt.ok'))}</button>
  </div>`;
}

/** Show the receipt for a purchase the server granted (not for a replay). */
export function showReceipt(h: ScreenHost, r: PurchaseResultBody, o: ReceiptOptions): void {
  closeReceipt();
  const el = document.createElement('div');
  el.className = 'rcpt';
  el.id = 'rcpt';
  el.innerHTML = receiptHtml(r, o);
  (document.getElementById('app') ?? document.body).appendChild(el);
  h.modal.paint(el);
  const done = () => {
    h.sfx('ui');
    closeReceipt();
  };
  // Esc and Enter close the receipt, not the screen under it
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' && e.key !== 'Enter') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    done();
  };
  window.addEventListener('keydown', key, true);
  current = { el, off: () => window.removeEventListener('keydown', key, true) };
  el.addEventListener('click', (e) => {
    if (e.target === el) done();
  });
  const ok = el.querySelector<HTMLButtonElement>('#rcptOk');
  if (ok) {
    ok.onclick = done;
    ok.focus({ preventScroll: true });
  }
  const gift = el.querySelector<HTMLButtonElement>('#rcptFirst');
  if (gift)
    gift.onclick = () => {
      done();
      h.openFirstBuy();
    };
}
