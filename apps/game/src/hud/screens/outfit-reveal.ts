/**
 * The outfit reveal: right after a hero outfit is bought, a card above the open screen plays the
 * change. The hero stands in their own clothes, glowing and shaking harder, a white flash, then the
 * hero pops out in the outfit with a shock ring, a burst of sparks and turning rays, and the
 * outfit's own magic keeps moving. OK, Esc, Enter or a tap beside the card closes it. With reduced
 * motion asked for, it opens on the end.
 */
import { GAME_DATA, dataText, t, type HeroId, type HeroSkinId } from '@thawline/content';
import { heroSkinDef } from '@thawline/shared';
import { paintHeroBust } from '../../render/painters/hero-art';
import { heroCostume } from '../../render/painters/hero-costumes';
import { esc } from '../format';
import type { ScreenHost } from './host';

/** When the flash peaks and the outfit appears (s). */
export const REVEAL_SWAP = 0.9;
const CHARGE = 0.75;

let current: { el: HTMLElement; off: () => void } | null = null;

export function closeOutfitReveal(): void {
  if (!current) return;
  current.off();
  current.el.remove();
  current = null;
}

const reducedMotion = (): boolean => {
  try {
    return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

/**
 * One frame of the reveal, `s` seconds in, on a canvas `size` px square: the classic hero charging
 * up, the flash, then the hero in the outfit with the ring and the sparks.
 */
export function paintReveal(
  g: CanvasRenderingContext2D,
  size: number,
  hero: HeroId,
  id: HeroSkinId,
  s: number,
): void {
  const col = heroSkinDef(id).kit.col;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, size, size);
  g.save();
  g.scale(size / 100, size / 100);
  const after = s >= REVEAL_SWAP;
  const charge = Math.min(1, s / CHARGE);
  g.save();
  if (!after) {
    // the classic hero, shaking harder as the glow builds
    g.translate(50, 50);
    g.scale(1.05, 1.05);
    g.translate(
      -50 + Math.sin(s * 70) * charge * charge * 2.2,
      -50 + Math.cos(s * 53) * charge * charge * 1.2,
    );
  } else {
    // the outfit pops in and settles
    const pop = 1 + 0.16 * Math.max(0, 1 - (s - REVEAL_SWAP) / 0.35);
    g.translate(50, 50);
    g.scale(pop, pop);
    g.translate(-50, -50);
  }
  paintHeroBust(g, hero, s, after ? heroCostume(id) : null);
  g.restore();
  g.globalCompositeOperation = 'lighter';
  if (!after) {
    const gr = g.createRadialGradient(50, 50, 0, 50, 50, 60);
    gr.addColorStop(0, col);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.55 * charge * charge;
    g.fillStyle = gr;
    g.fillRect(0, 0, 100, 100);
  } else {
    const u = s - REVEAL_SWAP;
    // the shock ring
    if (u < 0.6) {
      g.globalAlpha = 1 - u / 0.6;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 3 * (1 - u / 0.6) + 0.5;
      g.beginPath();
      g.arc(50, 50, 8 + u * 110, 0, Math.PI * 2);
      g.stroke();
    }
    // a burst of sparks flying out and falling
    if (u < 1.3) {
      for (let k = 0; k < 22; k++) {
        const a = (k / 22) * Math.PI * 2 + (k % 3) * 0.2;
        const sp = 45 + (k % 5) * 12;
        const x = 50 + Math.cos(a) * sp * u;
        const y = 50 + Math.sin(a) * sp * u + 30 * u * u;
        g.globalAlpha = Math.max(0, 1 - u / 1.3);
        g.fillStyle = k % 2 ? '#ffffff' : col;
        g.beginPath();
        g.arc(x, y, 1.6 - u * 0.8, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  // the white flash at the change
  const fl = 1 - Math.abs(s - REVEAL_SWAP) / 0.16;
  if (fl > 0) {
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = Math.min(1, fl * 1.2);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 100, 100);
  }
  g.restore();
}

/** Play the reveal of outfit `id`, just bought. */
export function showOutfitReveal(h: ScreenHost, id: HeroSkinId): void {
  closeOutfitReveal();
  const def = heroSkinDef(id);
  const hero = def.hero;
  const pct = Math.round(def.pow * 100);
  const el = document.createElement('div');
  el.className = `hsr ${def.rarity}`;
  el.id = 'hsReveal';
  el.style.setProperty('--aura', def.kit.col);
  el.innerHTML = `<div class="hsr-card" role="dialog" aria-modal="true" aria-labelledby="hsrT">
    <div class="hsr-stage"><div class="hsr-rays" aria-hidden="true"></div><canvas id="hsrCv" width="440" height="440"></canvas></div>
    <div class="m-kicker">${esc(t('army.outfit.reveal'))} <span class="sk-rar ${def.rarity}">${esc(t(`army.skins.rarity.${def.rarity}`))}</span></div>
    <h3 id="hsrT">${esc(dataText.heroSkinName(id))}</h3>
    <p class="hsr-sub">${esc(GAME_DATA.heroes[hero].name)} · <b>${esc(t('army.outfit.pow', { pct }))}</b></p>
    <small>${esc(t('army.outfit.bought'))}</small>
    <button class="btn ember" id="hsrOk">${esc(t('shop.receipt.ok'))}</button>
  </div>`;
  (document.getElementById('app') ?? document.body).appendChild(el);
  const cv = el.querySelector<HTMLCanvasElement>('#hsrCv');
  const g = cv?.getContext('2d') ?? null;
  const still = reducedMotion() || typeof requestAnimationFrame !== 'function';
  let raf = 0;
  let swapped = false;
  const t0 = performance.now();
  const frame = (): void => {
    if (!g || !cv?.isConnected) return;
    const s = still ? REVEAL_SWAP + 2 : (performance.now() - t0) / 1000;
    paintReveal(g, cv.width, hero, id, s);
    if (!swapped && s >= REVEAL_SWAP) {
      swapped = true;
      el.classList.add('on');
      if (!still) h.sfx('win');
    }
    if (!still) raf = requestAnimationFrame(frame);
  };
  frame();
  const done = (): void => {
    h.sfx('ui');
    closeOutfitReveal();
  };
  const key = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' && e.key !== 'Enter') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    done();
  };
  window.addEventListener('keydown', key, true);
  current = {
    el,
    off: () => {
      window.removeEventListener('keydown', key, true);
      if (raf) cancelAnimationFrame(raf);
    },
  };
  el.addEventListener('click', (e) => {
    if (e.target === el) done();
  });
  const ok = el.querySelector<HTMLButtonElement>('#hsrOk');
  if (ok) {
    ok.onclick = done;
    ok.focus({ preventScroll: true });
  }
}
