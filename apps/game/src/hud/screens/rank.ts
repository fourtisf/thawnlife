/**
 * Rankings (prototype `openRank`, M6): CHIEF POWER, ALLIANCES and the CROSS-STATE ARENA boards from
 * `GET /rank/:board`, the season countdown, my row highlighted (pinned under the top 50 when I am
 * further down) and the season's gem rewards. Local play has no server: the tabs are greyed out
 * under a "needs a connection" note, like the ALLIANCE screen.
 */
import { t, type RankBoard } from '@thawline/content';
import type { RankBody } from '@thawline/shared';
import { esc, fmtN, icI } from '../format';
import { RANK_TABS, rankView, type RankRowView } from '../pvp-model';
import type { ScreenHost } from './host';

const ui = { board: 'power' as RankBoard, data: new Map<RankBoard, RankBody>() };

const TAB_KEY = {
  power: 'rank.tab.power',
  alliance: 'rank.tab.alliance',
  arena: 'rank.tab.arena',
} as const;

const row = (r: RankRowView): string =>
  `<div class="rkr ${r.me ? 'me' : ''}"><span class="rkn ${r.cls}">${r.rank}</span><span class="rkt" style="--fc:${r.me ? '#ffcf9f' : '#8fd3ff'}">${esc(r.tag)}</span><b>${esc(r.name)}</b><em>${esc(r.sub)}</em><span>${esc(r.value)}</span></div>`;

function tabsHtml(board: RankBoard, off: boolean): string {
  return `<div class="tabs" id="rankTabs">${RANK_TABS.map(
    (k) =>
      `<button class="tab ${board === k ? 'on' : ''}" data-rt="${k}" ${off ? 'disabled' : ''}>${esc(t(TAB_KEY[k]))}</button>`,
  ).join('')}</div>`;
}

function bodyHtml(h: ScreenHost, b: RankBody): string {
  const v = rankView(b, h.city.now(), h.city.chiefName.trim() || t('army.profile.defaultName'));
  const rows = v.rows.length ? v.rows.map(row).join('') : `<p class="sub center">${esc(t('rank.empty'))}</p>`;
  const rewards = v.rewards.length
    ? `<div class="kv" id="rankRewards">${v.rewards.map((r) => `<div><span>${esc(r.rank)}</span><b>${icI('gem')} ${fmtN(r.g)}</b></div>`).join('')}</div>`
    : `<p class="wc-sm">${esc(t('rank.reward.none'))}</p>`;
  return `<div class="rk-me glass" id="rankMe">${esc(v.me)}</div><div class="rk" id="rankRows">${rows}${v.pinned ? row(v.pinned) : ''}</div>
    <div class="sec">${esc(t('rank.rewards'))}</div>${rewards}`;
}

/** `load`: fetch the board (a redraw after the answer does not fetch again). */
export function openRank(h: ScreenHost, load = true): void {
  const c = h.city;
  const board = ui.board;
  if (!h.pvp.online) {
    const html = `<div class="m-kicker">${esc(t('rank.kicker', { n: c.worldInfo.stateId, t: '—' }))}</div><h2>${esc(t('rank.title'))}</h2><p class="sub">${esc(t('rank.sub.power'))}</p>
      <div class="ally-off" aria-disabled="true">${tabsHtml(board, true)}<div class="rk"><div class="rkr me"><span class="rkn">—</span><span class="rkt" style="--fc:#ffcf9f">${esc(c.ally?.tag ?? t('pvp.noTag'))}</span><b>${esc(c.chiefName.trim() || t('army.profile.defaultName'))}</b><em></em><span></span></div></div></div>
      <div class="ally-note" id="rankOffline">${esc(t('rank.offline'))}</div>`;
    h.modal.open(html);
    return;
  }
  const have = ui.data.get(board);
  const kicker = have
    ? rankView(have, c.now(), '').kicker
    : t('rank.kicker', { n: c.worldInfo.stateId, t: '…' });
  const html = `<div class="m-kicker" id="rankKicker">${esc(kicker)}</div><h2>${esc(t('rank.title'))}</h2><p class="sub">${esc(t(`rank.sub.${board}`))}</p>${tabsHtml(board, false)}
    <div id="rankBody">${have ? bodyHtml(h, have) : `<p class="sub center">${esc(t('rank.loading'))}</p>`}</div>`;
  h.modal.open(html, null, () => {
    // the season countdown
    const b = ui.data.get(ui.board);
    const k = h.modal.$('rankKicker');
    if (b && k) k.textContent = rankView(b, c.now(), '').kicker;
  });
  h.fillIcons(h.modal.root);
  for (const el of h.modal.all('[data-rt]'))
    el.onclick = () => {
      ui.board = el.dataset.rt as RankBoard;
      h.modal.reopen(() => openRank(h));
    };
  if (!load) return;
  void h.pvp.rank(board).then((b) => {
    if (!b) return;
    ui.data.set(board, b);
    // redraw only if this board is still on screen
    if (h.modal.isOpen && h.modal.$('rankBody') && ui.board === board)
      h.modal.reopen(() => openRank(h, false));
  });
}

/** Tests: forget loaded boards. */
export const resetRankCache = (): void => ui.data.clear();
