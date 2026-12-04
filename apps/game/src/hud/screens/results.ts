/**
 * Result / notice sheets (prototype showStormResult, showWelcome) and the placeholder shown for
 * features that ship in later milestones.
 */
import { t } from '@thawline/content';
import type { OfflineReport } from '../../sim/save';
import { esc, fmtDec, fmtN, fmtT, ic } from '../format';
import type { ScreenHost } from './host';

export interface StormReward {
  w: number;
  c: number;
  g: number;
  s5: number;
}

/**
 * Blizzard survived. The prototype only grants on CLAIM; here closing the sheet any other way
 * also grants, so a reward is never lost by tapping outside.
 */
export function showStormResult(h: ScreenHost, r: StormReward, kills: number): void {
  const c = h.city;
  let claimed = false;
  const claim = (from: HTMLElement | null) => {
    if (claimed) return;
    claimed = true;
    c.grant(r);
    h.fly.reward(r, from);
    h.save();
  };
  const stat = (v: string | number, key: 'city.storm.kills' | 'city.storm.thawed' | 'city.storm.furnace') =>
    `<div class="stat"><b>${esc(v)}</b><span>${esc(t(key))}</span></div>`;
  const hp = Math.round(((c.furnace.hp ?? 0) / (c.furnace.maxhp ?? 1)) * 100);
  const html = `<div class="center"><div class="m-kicker">${esc(t('city.storm.kicker', { n: c.bliz.level - 1 }))}</div><h2>${esc(t('city.storm.title'))}</h2><p class="sub">${esc(t('city.storm.sub'))}</p></div>
  <div class="stats">${stat(kills, 'city.storm.kills')}${stat(fmtDec(c.pct(), 1) + '%', 'city.storm.thawed')}${stat(hp + '%', 'city.storm.furnace')}</div>
  <div class="rewards"><span class="it">${ic('wood')} +${r.w}</span><span class="it">${ic('coal')} +${r.c}</span><span class="it">${ic('gem')} +${r.g}</span>${r.s5 ? `<span class="it">${ic('speed')} ${esc(t('city.reward.s5', { n: r.s5 }))}</span>` : ''}</div><div class="center"><button class="btn ember" id="claimStorm">${esc(t('city.storm.claim'))}</button></div>`;
  h.modal.open(html, () => claim(null));
  h.sfx('win');
  h.modal.$('claimStorm')!.onclick = (e) => {
    claim(e.currentTarget as HTMLElement);
    h.modal.close();
  };
}

/** Offline earnings (prototype showWelcome). Closing the sheet also collects. */
export function showWelcome(h: ScreenHost, o: OfflineReport, done?: () => void): void {
  const c = h.city;
  let collected = false;
  const rw = { w: Math.floor(o.w), c: Math.floor(o.c), m: Math.floor(o.m) };
  const collect = (from: HTMLElement | null) => {
    if (collected) return;
    collected = true;
    c.grant(rw);
    h.fly.reward(rw, from);
    h.save();
  };
  const eff = o.eff < 1 ? t('city.welcome.eff', { n: Math.round(o.eff * 100) }) : '';
  const html = `<div class="center"><div class="m-kicker">${esc(t('city.welcome.kicker', { t: fmtT(o.secs) }))}</div><h2>${esc(t('city.welcome.title'))}</h2><p class="sub">${esc(t('city.welcome.sub') + eff + '.')}</p></div>
  <div class="rewards" style="margin-top:14px"><span class="it">${ic('wood')} +${fmtN(o.w)}</span><span class="it">${ic('coal')} +${fmtN(o.c)}</span><span class="it">${ic('meat')} +${fmtN(o.m)}</span></div>
  ${o.builds.length ? `<div class="note">${esc(t('city.welcome.finished', { list: o.builds.join(' · ') }))}</div>` : ''}<div class="center" style="margin-top:12px"><button class="btn ember" id="wbOk">${esc(t('city.welcome.collect'))}</button></div>`;
  h.modal.open(html, () => {
    collect(null);
    done?.();
  });
  h.modal.$('wbOk')!.onclick = (e) => {
    collect(e.currentTarget as HTMLElement);
    h.modal.close();
  };
}

/** Placeholder for a system that arrives in a later milestone. */
export function showComingSoon(h: ScreenHost, feature: string): void {
  const html = `<div class="center"><div class="m-kicker">${esc(feature)}</div><h2>${esc(t('city.soon.title'))}</h2><p class="sub">${esc(t('city.soon.sub'))}</p><div style="margin-top:14px"><button class="btn ember" id="soonOk">${esc(t('city.soon.ok'))}</button></div></div>`;
  h.modal.open(html);
  h.modal.$('soonOk')!.onclick = () => h.modal.close();
}
