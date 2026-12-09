/**
 * Heroes screen (prototype openHeroes / recruit), in two tabs. RECRUIT is the gacha: the limited
 * banner with its countdown, every hero on a reel that spins on a recruit, the ×1 / ×10
 * buttons, the road to the guaranteed
 * banner hero, and the published rates (each hero's own chance) and rules. MY HEROES is the roster
 * with the chosen hero's card: level up, star up, leader. A locked hero leads to RECRUIT, which then
 * says how to get them. Recruits open in a gift box coloured by the best hero inside.
 */
import { GAME_DATA, dataText, t } from '@thawline/content';
import { GACHA_ODDS, SIGNIN_DAYS, recruitCost, type HeroId, type RecruitResult } from '@thawline/shared';
import {
  bannerView,
  canRecruit,
  heroCards,
  heroDetail,
  heroOdds,
  oddsPct,
  oddsRows,
  pickHero,
  pullsToBanner,
  tenPullSaving,
} from '../army-model';
import { esc, fmtN, fmtT, ic, icI } from '../format';
import { guideCard, wireGuide, type GuideStep } from './guide';
import { heroOutfitsHtml, wireOutfits } from './outfits';
import { battlePane, battlePaneTick, wireBattlePane } from './battle';
import { REEL_COPIES, reelOrder, spinReel } from './hero-reel';
import type { ScreenHost } from './host';

const ui = { sel: null as HeroId | null, busy: false };
const FONT = 'Inter,system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif';

const stars = (n: number, of = 0): string => '★'.repeat(n) + '☆'.repeat(Math.max(0, of - n));

/** The hero the 7-day sign-in gives on its last day. */
export const signinHero = (): HeroId | null => {
  const last = GAME_DATA.economy.dailySignIn.at(-1) as { hero?: string } | undefined;
  return last?.hero && last.hero in GAME_DATA.heroes ? (last.hero as HeroId) : null;
};

/** The "How to get heroes" steps. */
export function heroGuide(signinDay: number): GuideStep[] {
  const sh = signinHero();
  const steps: GuideStep[] = [
    {
      ic: ic('gem'),
      text: t('army.guide.heroes.1', {
        c1: recruitCost(1),
        c10: recruitCost(10),
        pity: GAME_DATA.heroRules.gacha.pity,
      }),
      go: 'rec',
    },
  ];
  if (sh)
    steps.push({
      ic: '📅',
      text: t('army.guide.heroes.2', { hero: GAME_DATA.heroes[sh].name }),
      go: 'sign',
      done: signinDay >= SIGNIN_DAYS(),
    });
  steps.push(
    { ic: '⚔️', text: t('army.guide.heroes.3'), go: 'battle' },
    { ic: ic('shard'), text: t('army.guide.heroes.4', { n: GACHA_ODDS.duplicateShards }) },
    { ic: ic('tome'), text: t('army.guide.heroes.5') },
  );
  return steps;
}

/** The recruit page (the gacha), the hero team, or Battle (the next stage and the lineup). */
export type HeroTab = 'rec' | 'team' | 'battle';
type Tab = HeroTab;
const tabUi = { tab: null as Tab | null, want: null as HeroId | null };

/** A gift box drawn in CSS (styles: `.gift`); `rar` colours it for the recruit reveal. */
const gift = (cls = ''): string =>
  `<div class="gift ${cls}"><i class="g-body"></i><i class="g-lid"></i><i class="g-rib"></i><i class="g-bow"></i></div>`;

/** `to` opens that tab (the recruit page from "Recruit more heroes", the team from "Power up"). */
export function openHeroes(h: ScreenHost, sel?: string | null, to?: HeroTab): void {
  const c = h.city;
  const A = c.army;
  const all = heroCards(A);
  const ownedN = all.filter((o) => o.owned).length;
  const id = pickHero(A, sel ?? ui.sel);
  ui.sel = id;
  // a hero asked for by name opens its card; otherwise the last tab, or the recruit page early on
  if (sel && A.heroes[id] && all.find((o) => o.id === id)?.owned) tabUi.tab = 'team';
  if (to) tabUi.tab = to;
  const tab: Tab = tabUi.tab ?? (ownedN < 3 ? 'rec' : 'team');
  tabUi.tab = tab;
  const bn = bannerView(A, c.now(), c.pacing.bannerRotationSec);
  const busy = ui.busy;
  // early on (few heroes, gems for a recruit) the recruit button pulses
  const nudge = ownedN < 3 && canRecruit(c.gems, 1) && !busy;
  const tabs = `<div class="tabs htabs" role="tablist"><button class="tab ${tab === 'rec' ? 'on' : ''}" data-htab="rec">${gift('mini')}${esc(t('army.gacha.tabRecruit'))}</button><button class="tab ${tab === 'team' ? 'on' : ''}" data-htab="team">${esc(t('army.gacha.tabTeam', { n: ownedN, all: all.length }))}</button><button class="tab hb-tab ${tab === 'battle' ? 'on' : ''}" data-htab="battle"><i aria-hidden="true">⚔</i>${esc(t('army.gacha.tabBattle'))}</button></div>`;
  const html = `<div class="m-kicker">${esc(t('army.heroes.kicker'))} · ${icI('tome')} ${esc(t('army.heroes.tomes', { n: c.tomes }))}</div><h2>${esc(t('army.heroes.title'))}</h2>${guideCard('heroes', t('army.guide.heroes.title'), heroGuide(c.signin.day))}${tabs}
  <div class="hpane${tab === 'rec' ? '' : ' hide'}" data-hpane="rec">${recruitPage(h, bn, busy, nudge)}</div>
  <div class="hpane${tab === 'team' ? '' : ' hide'}" data-hpane="team">${teamPage(h, id, ownedN)}</div>
  <div class="hpane${tab === 'battle' ? '' : ' hide'}" data-hpane="battle">${battlePane(h)}</div>`;
  h.modal.open(html, null, () => {
    const b = bannerView(c.army, c.now(), c.pacing.bannerRotationSec);
    const e = h.modal.$('bnEnd');
    if (e) e.textContent = fmtT(b.endsInSec);
    if (tabUi.tab === 'battle') battlePaneTick(h);
    if (b.hero !== bn.hero) h.modal.reopen(() => openHeroes(h, ui.sel));
  });
  copyReel(h);
  const reopen = () => h.modal.reopen(() => openHeroes(h, ui.sel));
  const show = (to: Tab) => {
    tabUi.tab = to;
    for (const el of h.modal.all('[data-htab]')) el.classList.toggle('on', el.dataset.htab === to);
    for (const el of h.modal.all('[data-hpane]')) el.classList.toggle('hide', el.dataset.hpane !== to);
  };
  for (const el of h.modal.all('[data-htab]'))
    el.onclick = () => {
      h.sfx('ui');
      show(el.dataset.htab as Tab);
      // the tabs sit under the guide: bring the page just opened into view
      el.parentElement?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  const toRecruit = () => {
    show('rec');
    const box = h.modal.$('recBox');
    if (!box) return;
    h.sfx('ui');
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    box.classList.remove('flash');
    void box.offsetWidth;
    box.classList.add('flash');
  };
  // an owned hero opens their card; a locked one leads to the recruit page, which says how to get them
  for (const el of h.modal.all('[data-sel]'))
    el.onclick = () => {
      const hid = el.dataset.sel as HeroId;
      if (all.find((o) => o.id === hid)?.owned) {
        ui.sel = hid;
        tabUi.tab = 'team';
        h.sfx('ui');
        reopen();
        return;
      }
      tabUi.want = hid;
      tabUi.tab = 'rec';
      reopen();
      toRecruit();
    };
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
  wireOutfits(h, reopen);
  for (const n of [1, 10] as const) {
    const b = h.modal.$(n === 1 ? 'rec1' : 'rec10');
    if (b) b.onclick = () => doRecruit(h, n);
  }
  const goRec = h.modal.$('hGoRec');
  if (goRec) goRec.onclick = toRecruit;
  const toSign = () => {
    h.sfx('ui');
    h.openDaily('sign');
  };
  wireGuide(
    h.modal,
    {
      rec: toRecruit,
      sign: toSign,
      battle: () => {
        h.sfx('ui');
        show('battle');
        h.modal.$('goExp')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      },
    },
    reopen,
  );
  for (const sg of h.modal.all('[data-sign]')) sg.onclick = toSign;
  wireBattlePane(
    h,
    () => openHeroes(h, null, 'battle'),
    (to) => (to === 'rec' ? toRecruit() : show(to)),
  );
}

/**
 * The recruit page: the limited banner, the gift box with the ×1 / ×10 buttons under it, the road
 * to the guaranteed banner hero (a gift at its end), the hero you asked about, and the published
 * rates and rules.
 */
function recruitPage(
  h: ScreenHost,
  bn: ReturnType<typeof bannerView>,
  busy: boolean,
  nudge: boolean,
): string {
  const c = h.city;
  const A = c.army;
  const bd = GAME_DATA.heroes[bn.hero];
  const left = pullsToBanner(bn.pity);
  const signFree = c.signin.day < SIGNIN_DAYS();
  const odds = heroOdds(bn.hero);
  const want = tabUi.want && !A.heroes[tabUi.want] ? tabUi.want : null;
  const wantRow = want
    ? `<div class="gwant" id="gWant"><div class="port gw-port"><canvas data-hero="${want}" data-still width="96" height="96"></canvas></div><div class="grow"><b>${esc(t('army.gacha.want', { name: GAME_DATA.heroes[want].name }))}</b><div class="gw-sub">${esc(want === bn.hero ? t('army.gacha.wantBanner', { n: left }) : t('army.gacha.wantOdds', { rar: GAME_DATA.heroes[want].rar, p: oddsPct(odds[want]) }))}</div>${signFree && want === signinHero() ? `<button class="btn ember sm" data-sign>📅 ${esc(t('army.heroes.signGift'))}</button>` : ''}</div></div>`
    : '';
  const rows = oddsRows(bn.hero)
    .map(
      (r) =>
        `<div class="gr-row"><div class="gr-rate"><span class="rar ${r.rar}">${r.rar}</span> <b>${r.p}</b></div><div class="gr-heroes">${r.heroes.map((x) => `<span class="gr-h${x.banner ? ' bn' : ''}">${esc(x.name)} <em>${x.p}</em></span>`).join('')}</div></div>`,
    )
    .join('');
  const rules = [
    t('army.gacha.rule.banner', { name: bd.name, p: oddsPct(GACHA_ODDS.bannerShareOfSSR) }),
    t('army.gacha.rule.pity', { n: GACHA_ODDS.pity, name: bd.name }),
    t('army.gacha.rule.dupe', { n: GACHA_ODDS.duplicateShards }),
    ...(A.firstRecruit ? [] : [t('army.gacha.rule.first')]),
  ]
    .map((x) => `<li>${esc(x)}</li>`)
    .join('');
  const fill = Math.min(100, (bn.pity / bn.pityMax) * 100);
  const save = tenPullSaving();
  return `<div class="recbox gacha" id="recBox">
  <div class="gbanner"><div class="gb-glow"></div><div class="gb-art"><canvas data-hero="${bn.hero}" width="240" height="240"></canvas></div><div class="gb-info"><span class="gb-tag">${esc(t('army.heroes.banner'))}</span><div class="gb-name">${esc(bn.name)}</div><div class="gb-chips"><span class="rar ${bd.rar}">${bd.rar}</span><span class="gb-role">${esc(dataText.heroRole(bn.hero))}</span></div><div class="gb-share">${esc(t('army.heroes.bannerShare', { p: Math.round(GACHA_ODDS.bannerShareOfSSR * 100) }))}</div><div class="gb-end">⏳ ${esc(t('army.gacha.endsIn'))} <b id="bnEnd">${fmtT(bn.endsInSec)}</b></div></div></div>
  ${wantRow}
  ${heroReel(h, bn.hero)}
  <div class="grec"><button class="btn ice${nudge ? ' pulse' : ''}" id="rec1" ${busy ? 'disabled' : ''}>${esc(t('army.heroes.recruit1'))} · ${icI('gem')} ${recruitCost(1)}</button><div class="g-b"><button class="btn ember" id="rec10" ${busy ? 'disabled' : ''}>${esc(t('army.heroes.recruit10'))} · ${icI('gem')} ${recruitCost(10)}</button>${save > 0 ? `<span class="g-save">${esc(t('army.gacha.save', { p: save }))}</span>` : ''}</div></div>
  <div class="gwallet" id="recGems">${icI('gem')} ${esc(t('army.gacha.wallet', { n: c.gems }))}</div>
  <div class="gpity"><div class="gp-top"><span>${esc(t('army.gacha.pityLeft', { n: left }))}</span><span class="gp-n" id="bnPity">${esc(t('army.heroes.pity', { n: bn.pity, max: bn.pityMax }))}</span></div><div class="gp-track"><div class="gp-bar"><i style="width:${fill.toFixed(1)}%"></i></div><div class="gp-end">${gift('mini gold')}<div class="port gp-port"><canvas data-hero="${bn.hero}" data-still width="64" height="64"></canvas></div></div></div><div class="gp-cap">${esc(t('army.gacha.pityGift', { name: bn.name }))}</div></div>
  <div class="grules" id="odds"><div class="gr-title">${esc(t('army.gacha.rules'))}</div>${rows}<ul>${rules}</ul></div>
</div>`;
}

/**
 * Every hero the recruit can give, side by side on the reel (see `hero-reel.ts`): rarity frame,
 * chance per recruit, a check when owned, UP on the featured hero. Tapping a hero shows how to get
 * them (or their card, when owned). Only the first row paints portraits; the copies copy them.
 */
function heroReel(h: ScreenHost, banner: HeroId): string {
  const A = h.city.army;
  const pool = reelOrder(oddsRows(banner).map((r) => r.heroes.map((x) => ({ ...x, rar: r.rar }))));
  const row = (copy: number) =>
    pool
      .map(
        (x) =>
          `<div class="rl-card ${x.rar}${x.banner ? ' bn' : ''}${A.heroes[x.id] ? ' own' : ''}" data-sel="${x.id}"${copy ? ' aria-hidden="true"' : ''}><span class="rl-port"><canvas ${copy ? `data-copy="${x.id}"` : `data-hero="${x.id}" data-still`} width="112" height="112"></canvas>${x.banner ? `<em class="rl-up">${esc(t('army.gacha.up'))}</em>` : ''}</span><b>${esc(x.name.split(' ')[0] ?? x.name)}</b><span class="rl-p"><span class="rar ${x.rar}">${x.rar}</span>${x.p}</span></div>`,
      )
      .join('');
  const track = Array.from({ length: REEL_COPIES }, (_, c) => row(c)).join('');
  const sparks = [1, 2, 3, 4].map((k) => `<i class="gs-sp s${k}"></i>`).join('');
  return `<div class="reel" id="gReel" style="--n:${pool.length}"><i class="gs-rays"></i><i class="gs-glow"></i>${sparks}<div class="rl-win"><div class="rl-track">${track}</div></div><i class="rl-frame"></i><i class="rl-mark t"></i><i class="rl-mark b"></i></div><div class="rl-cap">${esc(t('army.gacha.pool', { n: pool.length }))}</div>`;
}

/** The reel's repeated rows: copy the portraits the first row painted. */
function copyReel(h: ScreenHost): void {
  const reel = h.modal.$('gReel');
  if (!reel) return;
  for (const cv of reel.querySelectorAll<HTMLCanvasElement>('canvas[data-copy]')) {
    const src = reel.querySelector<HTMLCanvasElement>(`canvas[data-hero="${cv.dataset.copy}"]`);
    const g = cv.getContext('2d');
    if (!src || !g) continue;
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(src, 0, 0, cv.width, cv.height);
  }
}

/** The hero team: the chosen hero's card (level, stars, power) above the roster. */
function teamPage(h: ScreenHost, id: HeroId, ownedN: number): string {
  const c = h.city;
  const A = c.army;
  const cards = heroCards(A)
    .map(
      (o) =>
        `<div class="hcard ${o.rar} ${o.owned ? '' : 'lock'} ${o.owned && o.id === id ? 'sel' : ''} ${o.leader ? 'eq' : ''}" data-sel="${o.id}"><div class="hp"><canvas data-hero="${o.id}"${o.owned ? '' : ' data-still'} width="140" height="140"></canvas>${o.owned ? '' : `<span class="h-lock">${gift('mini')}</span>`}</div><span class="rar ${o.rar}">${o.rar}</span><h5>${esc(o.name)}</h5><div class="st">${o.owned ? `${stars(o.stars)} · ${esc(t('city.lv', { lvl: o.lvl }))}` : `<span class="h-rec">${esc(t('army.gacha.tapRecruit'))}</span>`}</div></div>`,
    )
    .join('');
  if (!ownedN)
    return `<div class="hempty">${gift('big')}<p>${esc(t('army.gacha.empty'))}</p><button class="btn ember" id="hGoRec">${esc(t('army.gacha.goRecruit'))}</button></div><div class="heroes">${cards}</div>`;
  const d = heroDetail(A, id, c.tomes, c.kindLvl('herohall'));
  const signFree = c.signin.day < SIGNIN_DAYS();
  const lvW = Math.min(100, (d.lvl / Math.max(1, d.cap)) * 100);
  const shW = d.starNeed === null ? 100 : Math.min(100, (d.shards / Math.max(1, d.starNeed)) * 100);
  const body = d.owned
    ? `<div class="hd-stars">${stars(d.stars, 5)}</div>
    <div class="hd-stats"><div><small>${esc(t('army.gacha.lv'))}</small><b>${d.lvl}<em>/${d.cap}</em></b><i class="hd-bar"><i style="width:${lvW.toFixed(1)}%"></i></i></div><div><small>${esc(t('army.gacha.pow'))}</small><b>${fmtN(d.pow)}</b></div><div><small>${esc(t('army.gacha.shards'))}</small><b>${d.shards}<em>/${d.starNeed === null ? esc(t('army.heroes.max')) : d.starNeed}</em></b><i class="hd-bar sh"><i style="width:${shW.toFixed(1)}%"></i></i></div></div>
    <p>${esc(d.desc)}</p>
    <div class="row hd-btns"><button class="btn ember sm" id="hLv" ${d.canLevel ? '' : 'disabled'}>${esc(t('army.heroes.levelUp'))} · ${icI('tome')} ${d.tomeCost}</button><button class="btn ice sm" id="hStar" ${d.canStar ? '' : 'disabled'}>${esc(t('army.heroes.starUp'))} · ${icI('shard')} ${d.shards}/${d.starNeed === null ? esc(t('army.heroes.max')) : d.starNeed}</button>${d.leader ? `<span class="pill2 good">${esc(t('army.heroes.leader'))}</span>` : `<button class="btn ghost sm" id="hEq">${esc(t('army.heroes.setLeader'))}</button>`}</div>`
    : `<p>${esc(d.desc)}</p><div style="font:700 12px ${FONT};color:var(--muted)">${esc(t('army.heroes.locked', { n: d.shards }))}</div>${lockedHow(id, signFree)}`;
  const det = `<div class="hdet hd2 ${d.rar}"><div class="hd-port ${d.rar}"><canvas data-hero="${id}"${d.owned ? '' : ' data-still'} width="200" height="200"></canvas></div><div class="grow"><div class="hd-chips"><span class="rar ${d.rar}">${d.rar}</span><span class="hd-role">${esc(d.role)}</span></div><h4>${esc(d.name)}</h4>${body}</div></div>`;
  return `${det}${d.owned ? heroOutfitsHtml(h, id) : ''}<div class="heroes">${cards}</div>`;
}

/** Under a locked hero: how to get them (the sign-in hero also has its free gift). */
function lockedHow(id: HeroId, signFree: boolean): string {
  const gift = signFree && id === signinHero();
  return `<p class="howget">${esc(t(gift ? 'army.heroes.howGetSign' : 'army.heroes.howGet'))}</p>${gift ? `<button class="btn ember sm" data-sign>📅 ${esc(t('army.heroes.signGift'))}</button>` : ''}`;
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
  for (const b of [h.modal.$('rec1'), h.modal.$('rec10')]) b?.setAttribute('disabled', '');
  // the reel spins while the recruit goes through and stops on the best hero, then the box opens
  const reel = h.modal.$('gReel');
  const recruit = h.army.recruit(n);
  const still = !reel || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!still) h.sfx('ui');
  const banner = bannerView(c.army, c.now(), c.pacing.bannerRotationSec).hero;
  (still ? recruit : spinReel(reel, banner, recruit)).then(
    (r) => {
      ui.busy = false;
      if (tabUi.want && c.army.heroes[tabUi.want]) tabUi.want = null;
      showReveal(h, r);
    },
    () => {
      ui.busy = false;
      if (h.modal.isOpen && h.modal.$('rec1')) h.modal.reopen(() => openHeroes(h, ui.sel));
    },
  );
}

/** The best rarity among recruited heroes: it colours the gift box that opens. */
export const bestRarity = (ids: readonly HeroId[]): 'SSR' | 'SR' | 'R' =>
  ids.some((id) => GAME_DATA.heroes[id].rar === 'SSR')
    ? 'SSR'
    : ids.some((id) => GAME_DATA.heroes[id].rar === 'SR')
      ? 'SR'
      : 'R';

/**
 * Recruit reveal: a gift box in the colour of the best hero inside shakes, bursts open, and the
 * cards flip out of it (NEW on first copies, +shards on duplicates). Tapping skips the opening.
 */
export function showReveal(h: ScreenHost, r: RecruitResult): void {
  h.sfx('gacha');
  const best = bestRarity(r.ids);
  const cards = r.ids
    .map((id, i) => {
      const d = GAME_DATA.heroes[id];
      return `<div class="rcard ${d.rar}" style="animation-delay:${(OPEN_S + i * 0.12).toFixed(2)}s">${r.news[i] ? `<span class="new">${esc(t('army.reveal.new'))}</span>` : ''}<canvas data-hero="${id}" width="140" height="140"></canvas><span class="rar ${d.rar}">${d.rar}</span><b>${esc(d.name)}</b>${r.news[i] ? '' : `<div style="font:600 10px ${FONT};color:var(--muted)">${esc(t('army.reveal.shards', { n: GACHA_ODDS.duplicateShards }))}</div>`}</div>`;
    })
    .join('');
  const html = `<div class="gopen-wrap ${best}" id="gOpen"><div class="center g-late"><div class="m-kicker">${esc(t('army.reveal.kicker'))}</div><h2>${esc(t(best === 'SSR' ? 'army.reveal.legend' : 'army.reveal.allies'))}</h2></div><div class="gopen"><i class="go-rays"></i><i class="go-burst"></i>${gift(`big open ${best}`)}<span class="go-skip">${esc(t('army.gacha.skip'))}</span></div><div class="reveal">${cards}</div><div class="center g-late"><button class="btn ember" id="recOk">${esc(t('army.common.continue'))}</button></div></div>`;
  h.modal.open(html);
  const wrap = h.modal.$('gOpen');
  if (wrap)
    wrap.onclick = (e) => {
      if ((e.target as HTMLElement).id !== 'recOk') wrap.classList.add('skip');
    };
  // the box bursts open: a sparkle, a bright chime for an SR, the fanfare for an SSR
  const burst = best === 'SSR' ? 'legend' : best === 'SR' ? 'rare' : 'found';
  setTimeout(() => h.modal.$('gOpen') && h.sfx(burst), OPEN_S * 1000 - 250);
  const ok = h.modal.$('recOk');
  if (ok) ok.onclick = () => openHeroes(h, ui.sel);
}

/** Seconds the gift box takes to burst open before the first card flips out (styles: `.gopen`). */
const OPEN_S = 1.15;
