/**
 * The shop's ITEMS tab (M10): combat boosts bought with gems and used for a timed bonus to troop
 * attack, troop health or the Chief's own hits. Buying and using are army intents (`boosts.buy`,
 * `boosts.use`): local play applies them on the shared rules, online the server does too.
 */
import { t, type BoostId, type BoostKind } from '@thawline/content';
import { boostItemViews, runningBoostViews } from '../boost-model';
import { esc, fmtT, icI } from '../format';
import type { ScreenHost } from './host';

const ICONS: Record<BoostKind, string> = {
  atk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h5.5v5.5L9 20.5 3.5 15z"/><path d="M5 13l6 6M3 21l3-3"/></svg>',
  hp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>',
  chief:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.4 1.3-3.6 2.3-5 .3 1.6 1.2 2.6 2.2 2.6C11.5 8 11 5.5 12 3z"/></svg>',
};

export const boostIcon = (k: BoostKind): string => ICONS[k];

function runningHtml(h: ScreenHost): string {
  const run = runningBoostViews(h.city.army, h.city.now());
  if (!run.length) return `<div class="note" id="bstNone">${esc(t('boost.none'))}</div>`;
  return run
    .map(
      (b) =>
        `<div class="bst-run-i b-${b.kind}">${ICONS[b.kind]}<span data-bst="${b.kind}">${esc(b.line)}</span></div>`,
    )
    .join('');
}

export function itemsTab(h: ScreenHost): string {
  const c = h.city;
  const cards = boostItemViews(c.army, c.gems, c.now())
    .map((v) => {
      const use =
        v.held > 0
          ? `<button class="btn ice sm" data-bstuse="${v.id}" ${v.canUse ? '' : 'disabled'}>${esc(t('boost.use'))}</button>`
          : '';
      return `<div class="bst-card b-${v.kind}"><div class="bst-ic">${ICONS[v.kind]}</div><div class="grow"><h4>${esc(v.name)}</h4><p>${esc(v.effect)}</p><small>${esc(t('boost.held', { n: v.held }))}</small></div><div class="bst-btns"><button class="btn ember sm" data-bstbuy="${v.id}" ${v.canBuy ? '' : 'disabled'}>${icI('gem')} ${v.gems}</button>${use}</div></div>`;
    })
    .join('');
  return `<p class="sub">${esc(t('shop.items.sub'))}</p><div class="m-kicker" style="margin-top:12px">${esc(t('boost.active'))}</div><div class="bst-run" id="bstRun">${runningHtml(h)}</div><div class="list bst-list">${cards}</div>`;
}

export function wireItemsTab(h: ScreenHost, reopen: () => void): void {
  for (const b of h.modal.all('[data-bstbuy]'))
    b.onclick = () => {
      const id = b.dataset.bstbuy as BoostId;
      if (!h.army.act({ t: 'boosts.buy', id, n: 1 })) return;
      h.sfx('coin');
      h.toast(esc(t('boost.bought', { name: t(`boost.${id}.name`), n: 1 })), 'ember');
      reopen();
    };
  for (const b of h.modal.all('[data-bstuse]'))
    b.onclick = () => {
      const id = b.dataset.bstuse as BoostId;
      const r = h.army.act<{ until: number }>({ t: 'boosts.use', id });
      if (!r) return;
      h.sfx('win');
      h.toast(
        esc(t('boost.used', { name: t(`boost.${id}.name`), time: fmtT((r.until - h.city.now()) / 1000) })),
        'ember',
      );
      reopen();
    };
}

/** The running timers tick in place; the tab redraws when a boost ends. */
export function itemsTick(h: ScreenHost, reopen: () => void): () => void {
  const shape = () =>
    runningBoostViews(h.city.army, h.city.now())
      .map((b) => b.kind)
      .join(',');
  let last = shape();
  return () => {
    if (!h.modal.$('bstRun')) return;
    const now = shape();
    if (now !== last) {
      last = now;
      reopen();
      return;
    }
    for (const b of runningBoostViews(h.city.army, h.city.now())) {
      const el = h.modal.root.querySelector<HTMLElement>(`[data-bst="${b.kind}"]`);
      if (el && el.textContent !== b.line) el.textContent = b.line;
    }
  };
}
