/**
 * The Events calendar (prototype `openEvents`: the Frost Colossus and Blizzard rows; the other
 * prototype rows arrive with their systems) and the Frost Colossus result card (prototype
 * `showColResult`).
 */
import { t } from '@thawline/content';
import type { ColossusFinish } from '@thawline/shared';
import type { ColossusEnd } from '../../sim/colossus';
import { colossusResult, eventRows } from '../alliance-model';
import { esc } from '../format';
import { flyPart, lootHtml } from '../world-model';
import type { ScreenHost } from './host';

export function openEvents(h: ScreenHost): void {
  const draw = () => {
    const rows = eventRows(h.city)
      .map(
        (e) =>
          `<div class="li"><canvas class="lic" data-${e.icon.kind}="${e.icon.v}" width="80" height="80"></canvas><div class="grow"><h4>${esc(e.title)}</h4><p data-evd="${e.id}">${esc(e.desc)}</p></div>${e.btn ? `<button class="btn ember sm" data-ev="${e.id}">${esc(e.btn)}</button>` : ''}</div>`,
      )
      .join('');
    return `<div id="evScreen"><div class="m-kicker">${esc(t('events.kicker'))}</div><h2>${esc(t('events.title'))}</h2><div class="list" style="margin-top:14px">${rows}</div></div>`;
  };
  let live = !!h.city.col.actor;
  const tick = () => {
    if (!h.modal.$('evScreen')) return;
    if (live !== !!h.city.col.actor) {
      live = !!h.city.col.actor;
      h.modal.reopen(open);
      return;
    }
    for (const e of eventRows(h.city)) {
      const el = h.modal.root.querySelector<HTMLElement>(`[data-evd="${e.id}"]`);
      if (el && el.textContent !== e.desc) el.textContent = e.desc;
    }
  };
  const open = () => {
    h.modal.open(draw(), null, tick);
    for (const b of h.modal.all('[data-ev]'))
      b.onclick = () => {
        const a = h.city.col.actor;
        if (b.dataset.ev !== 'col' || !a) return;
        h.modal.close();
        h.locateAt(a.x, a.y - 60, 20);
      };
  };
  open();
}

/** The fight's result card: my damage, the alliance total, the tier and the reward (already granted). */
export function showColossusResult(h: ScreenHost, e: ColossusEnd, r: ColossusFinish | null): void {
  const v = colossusResult(e, r, !!h.city.ally?.id);
  const stat = (b: string, s: string) => `<div class="stat"><b>${esc(b)}</b><span>${esc(s)}</span></div>`;
  const notes = [v.clamped, v.failed ? t('col.failed') : null].filter((x): x is string => !!x);
  const html = `<div id="colResult"><div class="center"><div class="m-kicker">${esc(t('col.kicker'))}</div><h2>${esc(v.title)}</h2></div>
    <div class="stats">${stat(v.dmg, t('col.dmg'))}${stat(v.total, t('col.total'))}${stat(v.tierText, t('col.tier'))}</div>
    <div class="tbar"><i style="width:${v.pct}%"></i></div><div class="note" style="margin-top:0">${esc(v.note)}</div>
    ${notes.map((n) => `<div class="note">${esc(n)}</div>`).join('')}
    ${v.reward ? `<div class="rewards" id="colRew" style="margin-top:12px">${lootHtml(v.reward)}</div>` : ''}
    <div class="center"><button class="btn ember" id="claimCol">${esc(t('col.claim'))}</button></div></div>`;
  h.modal.open(html);
  h.sfx('win');
  const b = h.modal.$('claimCol');
  if (b)
    b.onclick = () => {
      if (v.reward) h.fly.reward(flyPart(v.reward), b);
      h.save();
      h.modal.close();
    };
}
