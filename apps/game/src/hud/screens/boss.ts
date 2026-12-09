/**
 * The Ice Wyrm tab of the ALLIANCE screen (the weekly alliance boss): the wyrm, its level and
 * phase, the weekly reset timer, the alliance's shared HP bar in five phases, my attacks left today
 * with ATTACK (which opens the battle prep sheet and then the battle stage), its weakness, my best
 * hit, damage and rank, the phase rewards every member gets, the reward per attack and this week's
 * damage ranking. Online it is the server's; in local play a simulated alliance fights next to the
 * player. Players outside an alliance (online) see a prompt to join one instead.
 */
import { ALLIANCE, t } from '@thawline/content';
import { bannerHero, teamOf } from '@thawline/shared';
import { LOCAL_ME } from '../../net/alliance-port';
import { bossLive, bossView, fmtWeek } from '../boss-model';
import { esc } from '../format';
import { lootHtml } from '../world-model';
import { openLineup } from './battle';
import { guideCard, wireGuide } from './guide';
import type { ScreenHost } from './host';

const B = ALLIANCE.boss;

/** A weekly countdown the screen's tick keeps current. */
const wcd = (end: number, now: number): string =>
  `<span data-wcd="${Math.round(end)}">${esc(fmtWeek((end - now) / 1000))}</span>`;
/** Translate with `{t}` replaced by a live weekly countdown. */
const withWcd = (key: 'boss.ends' | 'boss.refill', end: number, now: number): string =>
  esc(t(key, { t: '\u0001' })).replace('\u0001', wcd(end, now));

/** What the tab is drawn from (a change redraws it). */
export function bossTabKey(h: ScreenHost): string {
  const s = h.alliance.boss();
  if (!s) return 'none';
  const live = bossLive(s, h.city.now());
  return [s.week, s.lv, s.dmg, live.left, s.mine, s.best, h.alliance.bossRanking().length].join(':');
}

/** Online, outside an alliance: what the boss is and a way to find an alliance. */
function joinPrompt(): string {
  return `<div id="bossTab" class="boss-join"><canvas class="boss-pic" data-beast="wyrm" width="160" height="160"></canvas><h3>${esc(t('boss.name'))}</h3><p class="sub">${esc(t('boss.join'))}</p><div class="row"><button class="btn ember" id="bossFind">${esc(t('boss.joinGo'))}</button></div></div>`;
}

export function bossTabHtml(h: ScreenHost): string {
  const s = h.alliance.boss();
  if (!s) return joinPrompt();
  const c = h.city;
  const now = c.now();
  const myId = h.alliance.myId ?? LOCAL_ME;
  const v = bossView(s, h.alliance.bossRanking(), myId, now, bannerHero(now, c.pacing.bannerRotationSec));
  const segs = v.segments
    .map(
      (g, i) =>
        `<div class="boss-seg ${g.state}" style="flex:${g.w.toFixed(3)} 1 0"><i style="width:${(g.fill * 100).toFixed(1)}%"></i><span>${i + 1}</span></div>`,
    )
    .join('');
  const kv = (k: string, val: string, id: string) =>
    `<div><span>${esc(k)}</span><b id="${id}">${esc(val)}</b></div>`;
  const phases = v.phases
    .map(
      (p) =>
        `<div class="li boss-ph ${p.state}"><div class="boss-ph-n">${p.n}</div><div class="grow"><h4>${esc(p.title)}</h4><div class="rewards">${lootHtml(p.reward)}</div></div><small class="boss-ph-st">${esc(p.note)}</small></div>`,
    )
    .join('');
  const ranking = v.ranking.length
    ? v.ranking
        .map(
          (r) =>
            `<div class="li boss-rk${r.you ? ' you' : ''}"><div class="boss-rk-n">${r.n}</div><div class="grow"><h4>${esc(r.name)}</h4><p>${esc(r.sub)}</p></div><b>${esc(r.dmg)}</b></div>`,
        )
        .join('')
    : `<p class="sub center">${esc(t('boss.rankEmpty'))}</p>`;
  const hasTeam = teamOf(c.army).length > 0;
  const refill =
    v.left < v.max && !v.defeated
      ? `<p class="wc-sm center" id="bossRefill">${withWcd('boss.refill', s.refillAt, now)}</p>`
      : '';
  const guide = guideCard('boss', t('boss.guide.title'), [
    { ic: '⚔️', text: t('boss.guide.1', { n: B.attacksPerDay }) },
    { ic: '🛡', text: t('boss.guide.2'), go: 'team' },
    { ic: '🎁', text: t('boss.guide.3') },
    { ic: '📅', text: t('boss.guide.4') },
  ]);
  return `<div id="bossTab">${guide}
    <div class="boss-head"><canvas class="boss-pic" data-beast="wyrm" width="160" height="160"></canvas><div class="grow"><div class="m-kicker">${esc(t('boss.kicker'))}</div><h3 id="bossTitle">${esc(v.title)}</h3><div class="boss-badges"><span class="boss-phase${v.defeated ? ' down' : ''}" id="bossPhase">${esc(v.phase)}</span><span class="boss-ends">${withWcd('boss.ends', v.endsAt, now)}</span></div></div></div>
    <p class="sub">${esc(t('boss.sub'))}</p>
    <div class="boss-hp"><div class="boss-hp-top"><span>${esc(t('boss.hp'))}</span><b id="bossHp">${esc(v.hp)}</b></div><div class="boss-segs" id="bossSegs">${segs}</div></div>
    ${v.lastWeek ? `<p class="wc-sm">${esc(v.lastWeek)}</p>` : ''}
    <div class="boss-weak">${esc(v.weakText)}</div>
    <div class="kv boss-kv">${kv(t('boss.attacks'), v.attacks, 'bossLeft')}${kv(t('boss.best'), v.best, 'bossBest')}${kv(t('boss.mine'), v.mine, 'bossMine')}${kv(t('boss.rank'), v.rank, 'bossRank')}</div>
    <div class="row"><button class="btn ember" id="bossAttack" ${v.canAttack ? '' : 'disabled'}>${esc(v.attackLabel)}</button></div>
    ${refill}
    ${hasTeam ? '' : `<p class="wc-sm center">${esc(t('army.team.recruit'))}</p>`}
    <div class="sec">${esc(t('boss.perAttack'))}</div><div class="rewards" id="bossPer">${lootHtml(v.perAttack)}</div>
    <div class="sec">${esc(t('boss.phases'))}</div><div class="list boss-phases">${phases}</div>
    <div class="sec">${esc(t('boss.ranking'))}</div><div class="list boss-rank" id="bossRanking">${ranking}</div>
    <p class="wc-sm">${esc(t('boss.note'))}</p>
    ${h.alliance.online ? '' : `<div class="ally-note" id="bossSim">${esc(t('boss.sim'))}</div>`}
  </div>`;
}

/** Every tick: the weekly and daily countdowns. */
export function bossTabTick(h: ScreenHost): void {
  const now = h.city.now();
  for (const el of h.modal.all('[data-wcd]')) {
    const s = fmtWeek((Number(el.dataset.wcd) - now) / 1000);
    if (el.textContent !== s) el.textContent = s;
  }
}

/**
 * Wire the tab. ATTACK opens the battle prep sheet against the boss (heroes and the troops each
 * leads); its FIGHT attacks and plays the fight, and the result goes back to this tab.
 */
export function wireBossTab(h: ScreenHost, back: () => void, findAlliance: () => void): void {
  const find = h.modal.$('bossFind');
  if (find) find.onclick = findAlliance;
  const atk = h.modal.$('bossAttack') as HTMLButtonElement | null;
  if (atk)
    atk.onclick = () => {
      const s = h.alliance.boss();
      if (!s) return;
      h.sfx('ui');
      if (!teamOf(h.city.army).length) {
        h.openHeroes(null, 'rec');
        return;
      }
      openLineup(h, 'fight', back, { summary: bossLive(s, h.city.now()), back });
    };
  wireGuide(h.modal, { team: () => openLineup(h, 'save', back) }, () => h.modal.reopen(back));
}
