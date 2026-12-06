/**
 * Heroes screen (prototype openHeroes / recruit): roster, hero detail with level up, star up and
 * leader, the limited banner with its countdown and pity, recruit ×1 / ×10 with the odds always
 * shown, and the recruit reveal.
 */
import { GAME_DATA, t } from '@thawline/content';
import { GACHA_ODDS, recruitCost, type HeroId, type RecruitResult } from '@thawline/shared';
import { bannerView, canRecruit, heroCards, heroDetail, oddsText, pickHero } from '../army-model';
import { esc, fmtT, icI } from '../format';
import type { ScreenHost } from './host';

const ui = { sel: null as HeroId | null, busy: false };
const FONT = 'Inter,system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif';

const stars = (n: number, of = 0): string => '★'.repeat(n) + '☆'.repeat(Math.max(0, of - n));

export function openHeroes(h: ScreenHost, sel?: string | null): void {
  const c = h.city;
  const A = c.army;
  const id = pickHero(A, sel ?? ui.sel);
  ui.sel = id;
  const cards = heroCards(A)
    .map(
      (o) =>
        `<div class="hcard ${o.owned ? '' : 'lock'} ${o.id === id ? 'sel' : ''} ${o.leader ? 'eq' : ''}" data-sel="${o.id}"><div class="hp"><canvas data-hero="${o.id}"${o.owned ? '' : ' data-still'} width="140" height="140"></canvas></div><span class="rar ${o.rar}">${o.rar}</span><h5>${esc(o.name)}</h5><div class="st">${o.owned ? `${stars(o.stars)} · ${esc(t('city.lv', { lvl: o.lvl }))}` : esc(t('army.heroes.shards', { n: o.shards }))}</div></div>`,
    )
    .join('');
  const d = heroDetail(A, id, c.tomes);
  const owned = d.owned
    ? `<div style="font:700 12px ${FONT};color:#ffcf9f">${stars(d.stars, 5)} · ${esc(t('army.heroes.level', { lvl: d.lvl, cap: d.cap }))} · ${esc(t('army.heroes.power', { n: d.pow }))}</div>
    <div class="row" style="justify-content:flex-start;margin-top:8px"><button class="btn ember sm" id="hLv" ${d.canLevel ? '' : 'disabled'}>${esc(t('army.heroes.levelUp'))} · ${icI('tome')} ${d.tomeCost}</button><button class="btn ice sm" id="hStar" ${d.canStar ? '' : 'disabled'}>${esc(t('army.heroes.starUp'))} · ${icI('shard')} ${d.shards}/${d.starNeed === null ? esc(t('army.heroes.max')) : d.starNeed}</button>${d.leader ? `<span class="pill2 good">${esc(t('army.heroes.leader'))}</span>` : `<button class="btn ghost sm" id="hEq">${esc(t('army.heroes.setLeader'))}</button>`}</div>`
    : `<div style="font:700 12px ${FONT};color:var(--muted)">${esc(t('army.heroes.locked', { n: d.shards }))}</div>`;
  const det = `<div class="hdet"><div class="port"><canvas data-hero="${id}" width="168" height="168"></canvas></div><div class="grow"><span class="rar ${d.rar}">${d.rar} · ${esc(d.role)}</span><h4 style="margin-top:4px">${esc(d.name)}</h4><p>${esc(d.desc)}</p>${owned}</div></div>`;
  const bn = bannerView(A, c.now(), c.pacing.bannerRotationSec);
  const busy = ui.busy;
  const html = `<div class="m-kicker">${esc(t('army.heroes.kicker'))} · ${icI('tome')} ${esc(t('army.heroes.tomes', { n: c.tomes }))}</div><h2>${esc(t('army.heroes.title'))}</h2><div class="heroes">${cards}</div>${det}
  <div class="banner2"><div class="port" style="width:64px;height:64px"><canvas data-hero="${bn.hero}" width="128" height="128"></canvas></div><div style="flex:1"><span class="rar SSR">${esc(t('army.heroes.banner'))}</span><div style="font:900 16px Cinzel,Georgia,serif;margin-top:3px">${esc(bn.name)}</div><div style="font:600 11.5px ${FONT};color:var(--muted)">${esc(t('army.heroes.bannerShare', { p: Math.round(GACHA_ODDS.bannerShareOfSSR * 100) }))} · ${esc(t('army.heroes.endsIn'))} <b id="bnEnd">${fmtT(bn.endsInSec)}</b> · <span id="bnPity">${esc(t('army.heroes.pity', { n: bn.pity, max: bn.pityMax }))}</span></div></div></div>
  <div class="row"><button class="btn ice" id="rec1" ${busy ? 'disabled' : ''}>${esc(t('army.heroes.recruit1'))} · ${icI('gem')} ${recruitCost(1)}</button><button class="btn ember" id="rec10" ${busy ? 'disabled' : ''}>${esc(t('army.heroes.recruit10'))} · ${icI('gem')} ${recruitCost(10)}</button></div>
  <div class="note" id="odds">${esc(oddsText(c.gems))}</div>`;
  h.modal.open(html, null, () => {
    const b = bannerView(c.army, c.now(), c.pacing.bannerRotationSec);
    const e = h.modal.$('bnEnd');
    if (e) e.textContent = fmtT(b.endsInSec);
    if (b.hero !== bn.hero) h.modal.reopen(() => openHeroes(h, id));
  });
  const reopen = () => h.modal.reopen(() => openHeroes(h, id));
  for (const el of h.modal.all('[data-sel]'))
    el.onclick = () => h.modal.reopen(() => openHeroes(h, el.dataset.sel));
  const name = GAME_DATA.heroes[id].name;
  const lv = h.modal.$('hLv');
  if (lv)
    lv.onclick = () => {
      if (!h.army.act({ t: 'heroes.levelup', id })) return;
      h.sfx('done');
      h.toast(t('army.toast.levelUp', { name, lvl: c.army.heroes[id]?.lvl ?? 1 }), 'ember');
      reopen();
    };
  const st = h.modal.$('hStar');
  if (st)
    st.onclick = () => {
      if (!h.army.act({ t: 'heroes.starup', id })) return;
      h.sfx('win');
      h.banner(
        `${name.toUpperCase()} ${stars(c.army.heroes[id]?.stars ?? 1)}`,
        t('army.banner.starUpSub'),
        '',
      );
      reopen();
    };
  const eq = h.modal.$('hEq');
  if (eq)
    eq.onclick = () => {
      if (!h.army.act({ t: 'heroes.leader', id })) return;
      h.sfx('build');
      reopen();
    };
  for (const n of [1, 10] as const) {
    const b = h.modal.$(n === 1 ? 'rec1' : 'rec10');
    if (b) b.onclick = () => doRecruit(h, n);
  }
}

function doRecruit(h: ScreenHost, n: 1 | 10): void {
  if (ui.busy) return;
  const c = h.city;
  if (!canRecruit(c.gems, n)) {
    h.toast(t('army.toast.noGemsRecruit'), 'bad');
    h.shop.trigger('not_enough_gems');
    h.sfx('ui');
    return;
  }
  ui.busy = true;
  if (h.army.online) h.modal.reopen(() => openHeroes(h, ui.sel));
  h.army.recruit(n).then(
    (r) => {
      ui.busy = false;
      showReveal(h, r);
    },
    () => {
      ui.busy = false;
      if (h.modal.isOpen && h.modal.$('rec1')) h.modal.reopen(() => openHeroes(h, ui.sel));
    },
  );
}

/** Recruit reveal (prototype recruit result): NEW on first copies, +10 shards on duplicates. */
export function showReveal(h: ScreenHost, r: RecruitResult): void {
  h.sfx('gacha');
  const legend = r.ids.some((id) => GAME_DATA.heroes[id].rar === 'SSR');
  const cards = r.ids
    .map((id, i) => {
      const d = GAME_DATA.heroes[id];
      return `<div class="rcard ${d.rar}" style="animation-delay:${i * 0.12}s">${r.news[i] ? `<span class="new">${esc(t('army.reveal.new'))}</span>` : ''}<canvas data-hero="${id}" width="140" height="140"></canvas><span class="rar ${d.rar}">${d.rar}</span><b>${esc(d.name)}</b>${r.news[i] ? '' : `<div style="font:600 10px ${FONT};color:var(--muted)">${esc(t('army.reveal.shards', { n: GACHA_ODDS.duplicateShards }))}</div>`}</div>`;
    })
    .join('');
  const html = `<div class="center"><div class="m-kicker">${esc(t('army.reveal.kicker'))}</div><h2>${esc(t(legend ? 'army.reveal.legend' : 'army.reveal.allies'))}</h2></div><div class="reveal">${cards}</div><div class="center"><button class="btn ember" id="recOk">${esc(t('army.common.continue'))}</button></div>`;
  h.modal.open(html);
  const ok = h.modal.$('recOk');
  if (ok) ok.onclick = () => openHeroes(h, ui.sel);
}
