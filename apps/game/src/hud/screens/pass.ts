/**
 * The Frost Pass (prototype `openPass`): twenty tiers with a free and a premium track, claims one
 * cell at a time or all at once, and the premium unlock through the store. Online every claim is
 * checked by the server (`/pass/claim`); local play claims on the shared rules.
 */
import { t } from '@thawline/content';
import type { PassBody } from '@thawline/shared';
import { esc } from '../format';
import { passView, priceOf, type PassCellView } from '../shop-model';
import type { ScreenHost } from './host';
import { buyProduct } from './shop';

function cellHtml(c: PassCellView): string {
  const cls = [
    'pcell',
    c.track === 'prem' ? 'prem' : '',
    c.done ? 'done' : '',
    c.claim ? 'claim' : '',
    c.lock ? 'lock' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const icon = c.icon.kind === 'hero' ? `data-hero="${esc(c.icon.v)}"` : `data-ic="${esc(c.icon.v)}"`;
  return `<div class="${cls}" data-pc="${c.track === 'prem' ? 'p' : 'f'}${c.i}"><canvas ${icon} width="56" height="56"></canvas>${esc(c.label)}</div>`;
}

const head = (kicker: string) =>
  `<div class="m-kicker">${esc(kicker)}</div><h2>${esc(t('pass.title'))}</h2><p class="sub">${esc(t('pass.how'))}</p>`;

export function openPass(h: ScreenHost): void {
  let body: PassBody | null = null;
  let busy = false;
  const draw = (b: PassBody): string => {
    const v = passView(b, h.city.now());
    const rows = v.rows
      .map(
        (r) =>
          `<div class="ptier ${r.reached ? 'reached' : ''}"><div class="tn">${r.n}</div>${cellHtml(r.free)}${cellHtml(r.prem)}</div>`,
      )
      .join('');
    const block = h.shop.buyBlock;
    const prem = v.premium
      ? `<button class="btn ghost" disabled>${esc(t('pass.premActive'))}</button>`
      : `<button class="btn ember" id="buyPass" ${block || busy ? 'disabled' : ''}>${esc(t('pass.unlock', { price: priceOf('pass', (id) => h.shop.price(id)) }))}</button>`;
    const why = !v.premium && block ? t(block === 'app' ? 'shop.needApp' : 'shop.needOnline') : null;
    return `<div id="passScreen">${head(v.kicker)}
      <div class="kv"><div><span>${esc(t('pass.kvTier'))}</span><b>${esc(v.tier)}</b></div><div><span>${esc(t('pass.kvNext'))}</span><b>${esc(v.next)}</b></div></div>
      <div class="passwrap"><div class="pass">${rows}</div></div>
      <div class="row">${prem}<button class="btn ice" id="claimAll" ${v.claimable && !busy ? '' : 'disabled'}>${esc(t('pass.claimAll'))}</button></div>
      <div class="note">${esc(t('pass.note'))}</div>${why ? `<div class="note">${esc(why)}</div>` : ''}</div>`;
  };
  const open = () => {
    if (!body) {
      h.modal.open(
        `<div id="passScreen">${head(t('pass.title'))}<div class="note">${esc(t('pass.loading'))}</div></div>`,
      );
      return;
    }
    h.modal.open(draw(body));
    wire(body);
  };
  const show = (b: PassBody) => {
    body = b;
    if (h.modal.$('passScreen')) h.modal.reopen(open);
  };
  const claim = async (track: 'free' | 'prem', i: number, from: HTMLElement | null): Promise<boolean> => {
    const r = await h.shop.claimPass(track, i);
    if (!r) return false;
    h.fly.reward(r.reward, from);
    if (r.reward.hero) h.banner(t('pass.title').toUpperCase(), t('pass.tier', { n: i + 1 }), '');
    body = r.view;
    return true;
  };
  const wire = (b: PassBody) => {
    const v = passView(b, h.city.now());
    for (const el of h.modal.all('[data-pc]'))
      el.onclick = () => {
        const k = el.dataset.pc ?? '';
        const track = k[0] === 'p' ? 'prem' : 'free';
        const i = Number(k.slice(1));
        const row = v.rows[i];
        const cell = row ? (track === 'prem' ? row.prem : row.free) : null;
        if (busy || !cell?.claim) return;
        busy = true;
        void claim(track, i, el).then((ok) => {
          busy = false;
          if (ok) {
            h.sfx('coin');
            h.save();
          }
          if (body) show(body);
        });
      };
    const all = h.modal.$('claimAll');
    if (all)
      all.onclick = () => {
        if (busy) return;
        busy = true;
        all.setAttribute('disabled', '');
        void (async () => {
          let n = 0;
          const cells = v.rows.flatMap((r) => [r.free, r.prem]).filter((c) => c.claim);
          // one claim after the other (each with its own key); stop at the first refusal
          for (const c of cells) {
            if (!(await claim(c.track, c.i, all))) break;
            n++;
          }
          busy = false;
          if (n) {
            h.sfx('chest');
            h.toast(esc(t('pass.claimedN', { n })), 'ember');
            h.save();
          }
          if (body) show(body);
        })();
      };
    const bp = h.modal.$('buyPass');
    if (bp)
      bp.onclick = () => {
        if (busy) return;
        busy = true;
        bp.setAttribute('disabled', '');
        void buyProduct(h, 'pass', bp).then(async () => {
          busy = false;
          const nb = await h.shop.pass();
          if (nb) show(nb);
          else if (body) show(body);
        });
      };
  };
  open();
  h.track('screen_view', { screen: 'pass' });
  void h.shop.pass().then((b) => {
    if (b) show(b);
  });
}
