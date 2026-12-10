/**
 * The recruit reveal, played over the whole screen after a recruit goes through.
 *
 * 1. Summon: a portal of turning rune rings opens in the dark; light streams into it and its colour
 *    climbs with the best hero inside (ice blue, purple for an SR, gold with rainbow sparks for an
 *    SSR), then it bursts in a flash.
 * 2. Cards: the recruits land face down, their backs already glowing in their rarity, and turn over
 *    one by one with a burst in their colour.
 * 3. Spotlight: a new hero, or any SSR, gets the whole screen: turning rays, the hero's portrait
 *    popping out, rarity, name, role and skill. It moves on by itself or with a tap.
 * 4. Results: every card face up (NEW, or the shards a copy gave and how far the next star is), a
 *    summary, RECRUIT AGAIN and CONTINUE.
 *
 * SKIP (or Esc) jumps to the results. With reduced motion asked for, it opens on the results.
 */
import { GAME_DATA, dataText, t, type HeroId, type I18nKey } from '@thawline/content';
import { GACHA_ODDS, starUpShards, type RecruitResult } from '@thawline/shared';
import { paintHeroBust } from '../../render/painters/hero-art';
import { portraitClock } from '../../render/painters/portrait-anim';
import { esc } from '../format';
import type { ScreenHost } from './host';

export type Rarity = 'SSR' | 'SR' | 'R';

/** The summon's length (s): the portal bursts at `SUMMON_FLASH` and the cards land after. */
export const SUMMON_S = 1.85;
export const SUMMON_FLASH = 1.6;

/** Seconds a spotlight stays before it moves on by itself (an SSR stays longer). */
const SPOT_S = { R: 2.6, SR: 2.8, SSR: 3.4 } as const;

/** Each rarity's light: main colour and a paler one, as "r,g,b". */
export const RARITY_RGB: Readonly<Record<Rarity, readonly [string, string]>> = {
  R: ['90,184,255', '200,236,255'],
  SR: ['180,108,255', '232,208,255'],
  SSR: ['255,196,74', '255,242,190'],
};

export interface RevealCard {
  id: HeroId;
  rar: Rarity;
  isNew: boolean;
  /** Gets the spotlight: a first copy, or any SSR. */
  spot: boolean;
}

export interface RevealPlan {
  best: Rarity;
  cards: RevealCard[];
  newCount: number;
  shards: number;
}

const RANK: Readonly<Record<Rarity, number>> = { R: 0, SR: 1, SSR: 2 };

/** What the reveal will show for a recruit: the cards, which get a spotlight, and the totals. */
export function revealPlan(r: Pick<RecruitResult, 'ids' | 'news'>): RevealPlan {
  const cards = r.ids.map((id, i) => {
    const rar = GAME_DATA.heroes[id].rar as Rarity;
    const isNew = !!r.news[i];
    return { id, rar, isNew, spot: isNew || rar === 'SSR' };
  });
  const best = cards.reduce<Rarity>((b, c) => (RANK[c.rar] > RANK[b] ? c.rar : b), 'R');
  const newCount = cards.filter((c) => c.isNew).length;
  return { best, cards, newCount, shards: (cards.length - newCount) * GACHA_ODDS.duplicateShards };
}

const TAU = Math.PI * 2;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (v: number): number => {
  const u = clamp01(v);
  return u * u * (3 - 2 * u);
};
const easeBack = (v: number): number => {
  const u = clamp01(v);
  const k = 1.70158;
  return 1 + (k + 1) * (u - 1) ** 3 + k * (u - 1) ** 2;
};
const mix = (a: readonly number[], b: readonly number[], k: number): number[] =>
  a.map((v, i) => Math.round(v + ((b[i] ?? v) - v) * k));
const rgbOf = (s: string): number[] => s.split(',').map(Number);

/** A fixed scatter of stars (x, y in 0..1, size, twinkle phase). */
const STARS = Array.from({ length: 90 }, (_, i) => {
  const h = (n: number) => {
    const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  return [h(1), h(2), 0.4 + h(3) * 1.3, h(4) * TAU] as const;
});

/** The portal's colour `s` seconds in: blue, climbing to purple (SR) and then gold (SSR). */
export function summonRgb(best: Rarity, s: number): number[] {
  let c = rgbOf(RARITY_RGB.R[0]);
  if (RANK[best] >= 1) c = mix(c, rgbOf(RARITY_RGB.SR[0]), smooth((s - 0.55) / 0.3));
  if (RANK[best] >= 2) c = mix(c, rgbOf(RARITY_RGB.SSR[0]), smooth((s - 1.05) / 0.25));
  return c;
}

/**
 * The backdrop, `s` seconds into the reveal, on a `w`×`h` canvas: night sky, aurora, stars and the
 * summoning portal (gone once it has burst; a soft glow of the best rarity stays behind the cards).
 */
export function paintSummon(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  best: Rarity,
  s: number,
): void {
  const cx = w / 2;
  const cy = h * 0.46;
  const R = Math.min(w, h) * 0.2;
  const bg = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.8);
  bg.addColorStop(0, '#16264a');
  bg.addColorStop(0.55, '#0a1228');
  bg.addColorStop(1, '#03060f');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  // aurora ribbons drifting across the top
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 3; k++) {
    const col = k === 1 ? '120,90,255' : '70,230,200';
    g.beginPath();
    for (let x = 0; x <= w; x += w / 24) {
      const y = h * (0.12 + k * 0.07) + Math.sin((x / w) * 5 + s * 0.6 + k * 2) * h * 0.04;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.strokeStyle = `rgba(${col},${0.07 + 0.03 * Math.sin(s * 0.8 + k)})`;
    g.lineWidth = h * 0.06;
    g.stroke();
  }
  for (const [x, y, r, ph] of STARS) {
    g.fillStyle = `rgba(255,255,255,${0.25 + 0.55 * (0.5 + 0.5 * Math.sin(s * 2.2 + ph))})`;
    g.beginPath();
    g.arc(x * w, y * h, r * Math.max(1, w / 900), 0, TAU);
    g.fill();
  }
  const col = summonRgb(best, s).join(',');
  if (s >= SUMMON_S) {
    // after the burst: the best rarity's glow behind the cards, breathing
    const gl = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.55);
    gl.addColorStop(0, `rgba(${col},${0.2 + 0.05 * Math.sin(s * 1.6)})`);
    gl.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gl;
    g.fillRect(0, 0, w, h);
    g.restore();
    return;
  }
  const open = smooth(s / 0.45);
  const burst = smooth((s - 1.38) / (SUMMON_FLASH - 1.38));
  // light streaming in from the edges
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * TAU + s * 0.7;
    const u = ((s * 1.25 + k * 0.137) % 1) * (1 - burst);
    const r0 = Math.max(w, h) * (0.75 - u * 0.6);
    const r1 = r0 - Math.max(w, h) * 0.12;
    const x0 = cx + Math.cos(a) * r0;
    const y0 = cy + Math.sin(a) * r0;
    const x1 = cx + Math.cos(a) * Math.max(R * 0.3, r1);
    const y1 = cy + Math.sin(a) * Math.max(R * 0.3, r1);
    const ln = g.createLinearGradient(x0, y0, x1, y1);
    ln.addColorStop(0, `rgba(${col},0)`);
    ln.addColorStop(1, `rgba(${col},${0.6 * open})`);
    g.strokeStyle = ln;
    g.lineWidth = 2 + (k % 3);
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  }
  // the portal: a glow, three rune rings turning, a core that swells and bursts
  const pr = R * (0.4 + 0.6 * open) * (1 + burst * 0.5);
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, pr * 2.4);
  glow.addColorStop(0, `rgba(${col},${0.55 + 0.35 * burst})`);
  glow.addColorStop(0.4, `rgba(${col},0.22)`);
  glow.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = glow;
  g.beginPath();
  g.arc(cx, cy, pr * 2.4, 0, TAU);
  g.fill();
  for (let k = 0; k < 3; k++) {
    const rr = pr * (1 - k * 0.24);
    const rot = s * (k % 2 ? -1.6 : 1.1) * (1 + k * 0.4);
    g.strokeStyle = `rgba(${col},${0.85 - k * 0.2})`;
    g.lineWidth = Math.max(1.5, R * 0.025);
    g.beginPath();
    g.arc(cx, cy, rr, 0, TAU);
    g.stroke();
    const n = 12 + k * 4;
    for (let j = 0; j < n; j++) {
      const a = rot + (j / n) * TAU;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.fillStyle = `rgba(255,255,255,${0.5 + 0.4 * Math.sin(s * 6 + j)})`;
      if (j % 3 === 0) g.fillRect(-R * 0.012, -R * 0.07, R * 0.024, R * 0.14);
      else {
        g.beginPath();
        g.arc(0, 0, R * 0.018, 0, TAU);
        g.fill();
      }
      g.restore();
    }
  }
  const core = g.createRadialGradient(cx, cy, 0, cx, cy, pr * 0.7);
  core.addColorStop(0, 'rgba(255,255,255,0.95)');
  core.addColorStop(0.5, `rgba(${col},0.7)`);
  core.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = core;
  g.beginPath();
  g.arc(cx, cy, pr * (0.5 + 0.1 * Math.sin(s * 9)), 0, TAU);
  g.fill();
  if (best === 'SSR' && s > 1.05) {
    // rainbow sparks round a gold portal
    for (let j = 0; j < 18; j++) {
      const a = s * 2.4 + (j / 18) * TAU;
      const rr = pr * (1.25 + 0.15 * Math.sin(s * 5 + j));
      g.fillStyle = `hsla(${(j * 20 + s * 200) % 360},100%,70%,0.9)`;
      g.beginPath();
      g.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, R * 0.035, 0, TAU);
      g.fill();
    }
  }
  g.restore();
  // the flash as it bursts
  const fl = 1 - Math.abs(s - SUMMON_FLASH) / 0.22;
  if (fl > 0) {
    g.fillStyle = `rgba(255,255,255,${0.95 * fl})`;
    g.fillRect(0, 0, w, h);
  }
}

/**
 * The spotlight, `u` seconds after it opens, on a `size` px square: turning rays and a glow in the
 * hero's rarity, sparkles, and the portrait popping out in its frame with a light sweeping across.
 */
export function paintSpot(g: CanvasRenderingContext2D, size: number, id: HeroId, u: number, t: number): void {
  const rar = GAME_DATA.heroes[id].rar as Rarity;
  const [c0, c1] = RARITY_RGB[rar];
  const cx = size / 2;
  const cy = size * 0.47;
  g.clearRect(0, 0, size, size);
  g.save();
  g.globalCompositeOperation = 'lighter';
  const n = rar === 'SSR' ? 18 : 12;
  const open = smooth(u / 0.4);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU + u * 0.35;
    g.fillStyle = `rgba(${k % 2 ? c1 : c0},${(rar === 'SSR' ? 0.2 : 0.13) * open})`;
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, size * 0.72, a - 0.07, a + 0.07);
    g.closePath();
    g.fill();
  }
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, size * 0.5);
  glow.addColorStop(0, `rgba(${c0},${0.55 * open})`);
  glow.addColorStop(1, `rgba(${c0},0)`);
  g.fillStyle = glow;
  g.fillRect(0, 0, size, size);
  for (let k = 0; k < 26; k++) {
    const a = k * 2.39996 + u * 0.4;
    const r = size * (0.22 + ((k * 0.073 + u * 0.08) % 0.3));
    const tw = 0.5 + 0.5 * Math.sin(u * 5 + k);
    g.fillStyle = `rgba(${c1},${0.8 * tw * open})`;
    g.beginPath();
    g.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, size * 0.006 * (1 + tw), 0, TAU);
    g.fill();
  }
  // a ring bursting out as the hero lands
  const ring = clamp01((u - 0.12) / 0.5);
  if (ring > 0 && ring < 1) {
    g.strokeStyle = `rgba(255,255,255,${0.8 * (1 - ring)})`;
    g.lineWidth = size * 0.02 * (1 - ring);
    g.beginPath();
    g.arc(cx, cy, size * (0.22 + ring * 0.3), 0, TAU);
    g.stroke();
  }
  g.restore();
  // the portrait in its frame, popping out
  const k = easeBack((u - 0.08) / 0.4);
  if (k <= 0) return;
  const side = size * 0.56 * k;
  const x = cx - side / 2;
  const y = cy - side / 2;
  const rad = side * 0.12;
  const frame = (): void => {
    g.beginPath();
    g.moveTo(x + rad, y);
    g.arcTo(x + side, y, x + side, y + side, rad);
    g.arcTo(x + side, y + side, x, y + side, rad);
    g.arcTo(x, y + side, x, y, rad);
    g.arcTo(x, y, x + side, y, rad);
    g.closePath();
  };
  g.save();
  g.shadowColor = `rgba(${c0},0.9)`;
  g.shadowBlur = size * 0.06;
  frame();
  g.fillStyle = '#0a1228';
  g.fill();
  g.restore();
  g.save();
  frame();
  g.clip();
  g.translate(x, y);
  g.scale(side / 100, side / 100);
  paintHeroBust(g, id, t);
  g.restore();
  // a light sweeping across the portrait
  const sw = clamp01((u - 0.45) / 0.5);
  if (sw > 0 && sw < 1) {
    g.save();
    frame();
    g.clip();
    const sx = x - side * 0.4 + sw * side * 1.8;
    const ln = g.createLinearGradient(sx - side * 0.2, 0, sx + side * 0.2, 0);
    ln.addColorStop(0, 'rgba(255,255,255,0)');
    ln.addColorStop(0.5, 'rgba(255,255,255,0.55)');
    ln.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = ln;
    g.fillRect(x, y, side, side);
    g.restore();
  }
  const fr = g.createLinearGradient(x, y, x + side, y + side);
  fr.addColorStop(0, `rgb(${c1})`);
  fr.addColorStop(0.5, `rgb(${c0})`);
  fr.addColorStop(1, `rgb(${c1})`);
  g.strokeStyle = fr;
  g.lineWidth = Math.max(3, size * 0.014);
  frame();
  g.stroke();
}

// ------------------------------------------------------------------ the overlay

let current: { el: HTMLElement; off: () => void } | null = null;

export function closeRecruitReveal(): void {
  if (!current) return;
  const c = current;
  current = null;
  c.off();
  c.el.remove();
}

const reducedMotion = (): boolean => {
  try {
    return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

export interface RevealOpts {
  /** RECRUIT AGAIN: its label (with the price) and what it does; left out when it can't be paid. */
  again?: { label: string; go: () => void };
  /** CONTINUE, or the reveal closed any other way once the results show. */
  done: () => void;
}

const rarName = (r: Rarity): string => t(`army.reveal.rar.${r}` as I18nKey);

/** A card's face: portrait, rarity, name, then NEW or the shards a copy gave and the next star. */
function cardFace(h: ScreenHost, c: RevealCard): string {
  const d = GAME_DATA.heroes[c.id];
  const st = h.city.army.heroes[c.id];
  let foot = '';
  if (!c.isNew && st) {
    const need = st.stars < 5 ? starUpShards(st.stars) : 0;
    const w = need ? Math.min(100, (st.shards / need) * 100) : 100;
    foot = `<div class="rcc-sh"><b>${esc(t('army.reveal.shards', { n: GACHA_ODDS.duplicateShards }))}</b><i><i style="width:${w.toFixed(0)}%"></i></i><small>${need ? `${st.shards}/${need} ★${st.stars + 1}` : '★★★★★'}</small></div>`;
  }
  return `<div class="rcc-front">${c.isNew ? `<span class="rcc-new">${esc(t('army.reveal.new'))}</span>` : ''}<span class="rcc-port"><canvas data-hero="${c.id}" width="150" height="150"></canvas></span><span class="rar ${c.rar}">${c.rar}</span><b class="rcc-name">${esc(d.name)}</b>${foot}</div>`;
}

/**
 * Play the reveal for recruit `r` over the screen. The heroes are already granted; `o.done` runs
 * when the player leaves it.
 */
export function showRecruitReveal(
  h: ScreenHost,
  r: Pick<RecruitResult, 'ids' | 'news'>,
  o: RevealOpts,
): void {
  closeRecruitReveal();
  const app = document.getElementById('app') ?? document.body;
  const plan = revealPlan(r);
  const N = plan.cards.length;
  const el = document.createElement('div');
  el.className = `rcv ${plan.best}${N === 1 ? ' rcv-one' : ''}`;
  el.id = 'rcReveal';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', t('army.reveal.kicker'));
  const chips = [
    plan.newCount
      ? `<span class="rcv-chip new">${esc(t('army.reveal.sumNew', { n: plan.newCount }))}</span>`
      : '',
    ...(['SSR', 'SR', 'R'] as const).map((rar) => {
      const n = plan.cards.filter((c) => c.rar === rar).length;
      return n ? `<span class="rcv-chip ${rar}">${rar} ×${n}</span>` : '';
    }),
    plan.shards ? `<span class="rcv-chip sh">${esc(t('army.reveal.shards', { n: plan.shards }))}</span>` : '',
  ].join('');
  const cards = plan.cards
    .map(
      (c, i) =>
        `<div class="rcc ${c.rar}${c.isNew ? ' isnew' : ''}" data-i="${i}" style="--i:${i}"><div class="rcc-in"><div class="rcc-back"><i class="rcc-emb"></i></div>${cardFace(h, c)}</div><i class="rcc-burst"></i></div>`,
    )
    .join('');
  el.innerHTML = `<canvas class="rcv-bg" id="rcvBg"></canvas><button class="rcv-skip" id="rcvSkip" type="button">${esc(t('army.reveal.skipAll'))} ⏭</button>
  <div class="rcv-stage" id="rcvStage"><div class="rcv-head"><div class="rcv-kick">${esc(t('army.reveal.kicker'))}</div><h2>${esc(t(plan.best === 'SSR' ? 'army.reveal.legend' : 'army.reveal.allies'))}</h2><div class="rcv-sum">${chips}</div></div>
  <div class="rcv-grid">${cards}</div>
  <div class="rcv-btns">${o.again ? `<button class="btn ice" id="rcvAgain" type="button">${esc(o.again.label)}</button>` : ''}<button class="btn ember" id="recOk" type="button">${esc(t('army.common.continue'))}</button></div></div>
  <div class="rcv-spot" id="rcvSpot"><canvas id="rcvSpotCv" width="560" height="560"></canvas><div class="rcs-info"><span class="rcs-new" id="rcsNew">${esc(t('army.reveal.newHero'))}</span><span class="rcs-rar" id="rcsRar"></span><h3 id="rcsName"></h3><div class="rcs-role" id="rcsRole"></div><div class="rcs-ult" id="rcsUlt"></div><small>${esc(t('army.reveal.tap'))}</small></div></div>`;
  app.appendChild(el);
  h.fillIcons(el);

  const $ = (id: string) => el.querySelector<HTMLElement>(`#${id}`);
  const bg = $('rcvBg') as HTMLCanvasElement | null;
  const spot = $('rcvSpot');
  const spotCv = $('rcvSpotCv') as HTMLCanvasElement | null;
  const cardEls = [...el.querySelectorAll<HTMLElement>('.rcc')];
  const still = reducedMotion();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (ms: number, fn: () => void): void => {
    const id = setTimeout(() => {
      timers.delete(id);
      if (current?.el === el) fn();
    }, ms);
    timers.add(id);
  };
  let t0 = performance.now();
  let raf = 0;
  let spotAt = -1;
  let spotId: HeroId | null = null;
  let spotNext: (() => void) | null = null;
  let finished = false;
  let next = 0;

  const fit = (): void => {
    if (!bg) return;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    bg.width = Math.round(el.clientWidth * dpr);
    bg.height = Math.round(el.clientHeight * dpr);
  };
  const frame = (): void => {
    raf = 0;
    if (current?.el !== el) return;
    const s = (performance.now() - t0) / 1000;
    const g = bg?.getContext('2d');
    if (g && bg) paintSummon(g, bg.width, bg.height, plan.best, still ? SUMMON_S : s);
    const sg = spotCv?.getContext('2d');
    if (sg && spotCv && spotId && spotAt >= 0)
      paintSpot(sg, spotCv.width, spotId, (performance.now() - spotAt) / 1000, portraitClock());
    if (!still) raf = requestAnimationFrame(frame);
  };

  const flip = (i: number): void => {
    const c = cardEls[i];
    const p = plan.cards[i];
    if (!c || !p || c.classList.contains('up')) return;
    c.classList.remove('charge');
    c.classList.add('up');
    h.sfx(p.rar === 'SSR' ? 'legend' : p.rar === 'SR' ? 'rare' : 'found');
  };
  const closeSpot = (): void => {
    spot?.classList.remove('on', 'SSR', 'SR', 'R');
    spotId = null;
    spotAt = -1;
    const go = spotNext;
    spotNext = null;
    go?.();
  };
  const openSpot = (p: RevealCard, then: () => void): void => {
    if (!spot) return then();
    const d = GAME_DATA.heroes[p.id];
    spotId = p.id;
    spotAt = performance.now();
    spotNext = then;
    $('rcsNew')!.hidden = !p.isNew;
    const rar = $('rcsRar')!;
    rar.className = `rcs-rar ${p.rar}`;
    rar.textContent = `${p.rar} · ${rarName(p.rar)}`;
    $('rcsName')!.textContent = d.name;
    $('rcsRole')!.textContent = dataText.heroRole(p.id);
    $('rcsUlt')!.textContent = t('army.reveal.ult', { name: dataText.heroUlt(p.id) });
    spot.classList.remove('on');
    void spot.offsetWidth;
    spot.classList.add('on', p.rar);
    if (p.rar === 'SSR') el.classList.add('rcv-quake');
    later(500, () => el.classList.remove('rcv-quake'));
    h.sfx(p.rar === 'SSR' ? 'legend' : 'win');
    if (still) frame();
    const mine = spotAt;
    later(SPOT_S[p.rar] * 1000, () => {
      if (spotAt === mine) closeSpot();
    });
  };
  const finish = (): void => {
    if (finished) return;
    finished = true;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    spotNext = null;
    closeSpot();
    for (let i = 0; i < N; i++) {
      cardEls[i]?.classList.remove('charge');
      cardEls[i]?.classList.add('up');
    }
    el.classList.add('rcv-done');
  };
  const step = (): void => {
    if (finished) return;
    if (next >= N) return finish();
    const i = next;
    const p = plan.cards[i]!;
    if (p.spot) {
      // the card glows and shakes, turns over, then the hero takes the screen
      cardEls[i]?.classList.add('charge');
      h.sfx('whoosh');
      later(560, () => {
        flip(i);
        later(320, () =>
          openSpot(p, () => {
            next = i + 1;
            later(200, step);
          }),
        );
      });
    } else {
      flip(i);
      next = i + 1;
      later(N === 1 ? 500 : 240, step);
    }
  };

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' || e.key === 'Enter') {
      e.preventDefault();
      if (spotId && !finished) closeSpot();
      else if (!finished) finish();
      else if (e.key === 'Escape') leave(o.done);
    }
  };
  const onResize = (): void => fit();
  const leave = (then: () => void): void => {
    closeRecruitReveal();
    then();
  };
  current = {
    el,
    off: () => {
      for (const id of timers) clearTimeout(id);
      timers.clear();
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
      globalThis.removeEventListener('resize', onResize);
    },
  };
  document.addEventListener('keydown', onKey);
  globalThis.addEventListener('resize', onResize);
  $('rcvSkip')!.onclick = (e) => {
    e.stopPropagation();
    finish();
  };
  spot?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (spotId) closeSpot();
  });
  $('recOk')!.onclick = () => leave(o.done);
  const again = $('rcvAgain');
  if (again && o.again) {
    const go = o.again.go;
    again.onclick = () => leave(go);
  }
  fit();
  if (still) {
    finish();
    frame();
    return;
  }
  t0 = performance.now();
  h.sfx('gacha');
  // the portal's colour climbs: a chime as it turns purple, the fanfare as it turns gold
  if (RANK[plan.best] >= 1) later(620, () => h.sfx('rare'));
  if (plan.best === 'SSR') later(1100, () => h.sfx('legend'));
  later(SUMMON_FLASH * 1000 - 120, () => h.sfx('open'));
  later(SUMMON_S * 1000, () => {
    el.classList.add('rcv-dealt');
    later(380 + N * 60, step);
  });
  raf = requestAnimationFrame(frame);
}
