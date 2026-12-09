/**
 * The Events calendar (prototype `openEvents`): the live events first (Hall of Chiefs, Frost
 * Festival, Lucky Wheel, prototype `V7EV`), then the Frost Colossus, the Blizzard, the Ice Wyrm
 * (the weekly alliance boss) and the Frost Pass, with the admins' message of the day on top; and the Frost Colossus result card (prototype
 * `showColResult`).
 */
import { t } from '@thawline/content';
import {
  SIGNIN_DAYS,
  canSignin,
  hallTheme,
  passSeasonEnd,
  passSeasonOf,
  type ColossusFinish,
} from '@thawline/shared';
import type { ColossusEnd } from '../../sim/colossus';
import { colossusResult, eventRows } from '../alliance-model';
import { bossEventRow } from '../boss-model';
import { esc } from '../format';
import { liveEventRows, type LiveEventRow } from '../shop-model';
import { flyPart, lootHtml } from '../world-model';
import type { ScreenHost } from './host';

interface Row {
  id: string;
  title: string;
  desc: string;
  icon: { kind: string; v: string };
  btn: string | null;
}

/** The live rows (Hall, Festival, Wheel; the Pass goes after the city's own events). */
function liveRows(h: ScreenHost): { top: Row[]; pass: Row[] } {
  const c = h.city;
  const now = c.now();
  const season = passSeasonOf(now);
  const rows = liveEventRows(c.live, h.shop.config, {
    now,
    tokens: c.tokens,
    season,
    seasonEnd: passSeasonEnd(season),
    theme: hallTheme(now).id,
  }).map((r: LiveEventRow): Row => ({ ...r, icon: { kind: 'ic', v: r.icon } }));
  return { top: rows.filter((r) => r.id !== 'pass'), pass: rows.filter((r) => r.id === 'pass') };
}

/** The 7-day sign-in (prototype's "Daily Sign-in" row); hidden once all seven are claimed. */
function signinRow(h: ScreenHost): Row[] {
  const s = h.city.signin;
  if (s.day >= SIGNIN_DAYS()) return [];
  const ready = canSignin(s, h.city.now());
  return [
    {
      id: 'signin',
      title: t('events.signin.title'),
      desc: ready ? t('events.signin.ready') : t('events.signin.progress', { n: s.day, max: SIGNIN_DAYS() }),
      icon: { kind: 'ic', v: 'gem' },
      btn: ready ? t('daily.claim') : null,
    },
  ];
}

function allRows(h: ScreenHost): Row[] {
  const live = liveRows(h);
  // the Ice Wyrm (weekly alliance boss): its row even outside an alliance, with a way to join one
  const boss = bossEventRow(h.alliance.boss(), h.city.now());
  return [...live.top, ...eventRows(h.city), boss, ...live.pass, ...signinRow(h)];
}

export function openEvents(h: ScreenHost): void {
  const draw = () => {
    const rows = allRows(h)
      .map(
        (e) =>
          `<div class="li"><canvas class="lic" data-${e.icon.kind}="${esc(e.icon.v)}" width="80" height="80"></canvas><div class="grow"><h4>${esc(e.title)}</h4><p data-evd="${e.id}">${esc(e.desc)}</p></div>${e.btn ? `<button class="btn ember sm" data-ev="${e.id}">${esc(e.btn)}</button>` : ''}</div>`,
      )
      .join('');
    const motd = h.shop.config.motd;
    const note = motd
      ? `<div class="feat" id="evMotd"><span class="ftag">${esc(t('live.motd'))}</span><div style="color:#ffe6d2;font:500 12.5px Inter,system-ui,sans-serif">${esc(motd)}</div></div>`
      : '';
    return `<div id="evScreen"><div class="m-kicker">${esc(t('events.kicker'))}</div><h2>${esc(t('events.title'))}</h2>${note}<div class="list" style="margin-top:14px">${rows}</div></div>`;
  };
  const shape = () =>
    [!!h.city.col.actor, h.shop.config.motd ?? '', ...allRows(h).map((r) => `${r.id}:${r.btn ?? ''}`)].join(
      '|',
    );
  let last = shape();
  const tick = () => {
    if (!h.modal.$('evScreen')) return;
    const now = shape();
    if (now !== last) {
      last = now;
      h.modal.reopen(open);
      return;
    }
    for (const e of allRows(h)) {
      const el = h.modal.root.querySelector<HTMLElement>(`[data-evd="${e.id}"]`);
      if (el && el.textContent !== e.desc) el.textContent = e.desc;
    }
  };
  const open = () => {
    h.modal.open(draw(), null, tick);
    for (const b of h.modal.all('[data-ev]'))
      b.onclick = () => {
        const id = b.dataset.ev;
        if (id === 'hall') h.openHall();
        else if (id === 'fest') h.openFest();
        else if (id === 'wheel') h.openWheel();
        else if (id === 'pass') h.openPass();
        else if (id === 'signin') h.openDaily('sign');
        else if (id === 'boss') h.openAlliance('boss');
        const a = h.city.col.actor;
        if (id !== 'col' || !a) return;
        h.modal.close();
        h.locateAt(a.x, a.y - 60, 20);
      };
  };
  open();
  void h.shop.loadConfig().then(() => {
    if (h.modal.$('evScreen') && shape() !== last) {
      last = shape();
      h.modal.reopen(open);
    }
  });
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
