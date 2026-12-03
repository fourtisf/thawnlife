/**
 * Ice fishing (prototype `openFishing`), opened from the Ice Fishing Hut. The species is fixed when
 * the line is cast (online by the server, locally by the shared `castLine` with a seeded RNG) and
 * bites at `biteAt`; the player hooks within the hook window, then holds REEL to keep the fish in
 * the bright zone. Only the outcome (landed or lost) goes back to the rules, which refuse a catch
 * faster than a perfect reel.
 *
 * The odds are shown before casting; bait is n / max with +5 BAIT for 30 gems.
 */
import { WORLD, t } from '@thawline/content';
import { FISH, clamp, hashString, mulberry32, type CatchResult } from '@thawline/shared';
import type { CastView } from '../../net/world-port';
import { rr } from '../../render/map/painters';
import { hutLv } from '../../sim/world';
import { esc, icI } from '../format';
import { fishName, flyPart, lootHtml, oddsText, rarityColor, rarityName } from '../world-model';
import { announceArtifact } from './story';
import type { ScreenHost } from './host';

const TAU = Math.PI * 2;
const R = WORLD.fishing.reel;

type Stage = 'idle' | 'cast' | 'wait' | 'bite' | 'reel' | 'resolve' | 'result';

/** One frame of the reel minigame (prototype `loop`, reel branch). Pure for tests. */
export interface ReelState {
  zone: number;
  zv: number;
  fx: number;
  fv: number;
  prog: number;
}

export const freshReel = (): ReelState => ({ zone: 0.34, zv: 0, fx: 0.5, fv: 0, prog: R.start });

export function reelStep(s: ReelState, dt: number, hold: boolean, sp: number, rnd: () => number): boolean {
  s.fv += (rnd() - 0.5) * sp * 6 * dt;
  s.fv = clamp(s.fv, -sp * 0.7, sp * 0.7);
  s.fx += s.fv * dt;
  if (s.fx < 0.03 || s.fx > 0.97) {
    s.fv *= -1;
    s.fx = clamp(s.fx, 0.03, 0.97);
  }
  s.zv += (hold ? 2.6 : -2.2) * dt;
  s.zv = clamp(s.zv, -1.1, 1.1);
  s.zone += s.zv * dt;
  if (s.zone < 0) {
    s.zone = 0;
    s.zv = 0;
  }
  if (s.zone > 1 - R.zone) {
    s.zone = 1 - R.zone;
    s.zv = 0;
  }
  const inZ = s.fx >= s.zone && s.fx <= s.zone + R.zone;
  s.prog += (inZ ? R.inZone : -R.outZone) * dt;
  return inZ;
}

/** QA handle (window.THAW.fishing): the live reel, so slow CI browsers can finish it on demand. */
export const fishingQA: { reel: ReelState | null } = { reel: null };

export function openFishing(h: ScreenHost): void {
  const c = h.city;
  const baitTxt = () => `${icI('bait')} ${esc(t('fish.bait', { n: c.bait, max: c.worldInfo.baitMax }))}`;
  const html = `<div class="m-kicker">${esc(t('fish.kicker', { lvl: hutLv(c) }))}</div><h2>${esc(t('fish.title'))}</h2><div class="fishw"><canvas id="fsC" width="760" height="400"></canvas><div class="fs-msg" id="fsMsg">${esc(t('fish.cast'))}</div></div>
  <div class="fs-bar hide" id="fsBar"><div class="fs-zone" id="fsZone"></div><div class="fs-fish" id="fsFish"></div></div><div class="fs-prog hide" id="fsProgW"><i id="fsProg"></i></div>
  <p class="wc-sm" id="fsOdds" style="margin-top:8px">${esc(oddsText(hutLv(c)))}</p>
  <div class="row" style="margin-top:12px"><span class="pill2 good" id="fsBait">${baitTxt()}</span><button class="btn ember" id="fsGo">${esc(t('fish.btn.cast'))}</button><button class="btn ghost sm" id="fsBuy">${esc(t('fish.btn.buy', { n: WORLD.fishing.bait.buy.n, gems: '' }))}${icI('gem')} ${WORLD.fishing.bait.buy.gems}</button></div>
  <div class="note">${esc(t('fish.note'))}</div>`;
  h.modal.open(html);
  const cv = h.modal.$('fsC') as HTMLCanvasElement | null;
  const g = cv?.getContext('2d');
  const btn = h.modal.$('fsGo') as HTMLButtonElement | null;
  if (!cv || !g || !btn) return;
  let st: Stage = 'idle';
  let tm = 0;
  let cast: CastView | null = null;
  let result: CatchResult | null = null;
  let reel = freshReel();
  fishingQA.reel = reel;
  let rnd = Math.random;
  let hold = false;
  let last = performance.now();
  let raf = 0;
  let ripples: { r: number; a: number }[] = [];
  let baitShown = '';
  const msg = (s: string) => {
    const e = h.modal.$('fsMsg');
    if (e) e.textContent = s;
  };
  const label = (s: string, disabled = false) => {
    btn.textContent = s;
    btn.disabled = disabled;
  };
  const show = (id: string, on: boolean) => h.modal.$(id)?.classList.toggle('hide', !on);
  const setBait = () => {
    const s = baitTxt();
    if (s === baitShown) return;
    baitShown = s;
    const e = h.modal.$('fsBait');
    if (e) {
      e.innerHTML = s;
      h.fillIcons(e);
    }
  };
  const clearLoot = () => h.modal.root.querySelector('.fs-rw')?.remove();

  /** Hand the outcome to the rules (server or local). */
  const finish = (ok: boolean, lostMsg = t('fish.snapped')) => {
    const id = cast?.id;
    show('fsBar', false);
    show('fsProgW', false);
    if (!id) return;
    st = 'resolve';
    label(t('fish.btn.wait'), true);
    void h.world.resolve(id, ok).then((r) => {
      cast = null;
      label(t('fish.btn.cast'));
      if (!cv.isConnected) return;
      if (!r || !r.ok) {
        st = 'idle';
        if (ok && !r) return; // refused (the port showed why)
        msg(lostMsg);
        h.sfx('hurt');
        return;
      }
      st = 'result';
      tm = 0;
      result = r;
      const F = FISH[r.fish]!;
      h.sfx(r.fish >= 3 ? 'win' : 'coin');
      msg(t('fish.caught', { rarity: rarityName(F.r) }));
      if (r.reward) {
        const el = document.createElement('div');
        el.className = 'items fs-rw';
        el.style.justifyContent = 'center';
        el.innerHTML = lootHtml(r.reward);
        clearLoot();
        h.modal.$('fsMsg')?.parentElement?.after(el);
        h.fillIcons(el);
        h.fly.reward(flyPart(r.reward), el);
      }
      announceArtifact(h, r.art);
      if (r.fish === FISH.length - 1) h.banner(t('fish.koi'), t('fish.koiSub'), '');
      h.save();
    });
  };

  const begin = (cv0: CastView) => {
    cast = cv0;
    rnd = mulberry32(hashString(cv0.id));
    result = null;
    st = 'wait';
    tm = 0;
    msg(t('fish.waiting'));
    label(t('fish.btn.wait'), true);
    ripples.push({ r: 10, a: 0.8 });
  };

  const press = () => {
    if (st === 'idle' || st === 'result') {
      if (c.bait < 1) {
        h.toast(t('fish.noBait'), 'bad');
        return;
      }
      st = 'cast';
      label(t('fish.btn.wait'), true);
      clearLoot();
      h.sfx('whoosh');
      void h.world.cast().then((r) => {
        if (!r) {
          st = 'idle';
          label(t('fish.btn.cast'));
          return;
        }
        begin(r);
        setBait();
      });
    } else if (st === 'bite') {
      st = 'reel';
      tm = 0;
      reel = freshReel();
      fishingQA.reel = reel;
      msg(t('fish.reel'));
      label(t('fish.btn.reel'));
      show('fsBar', true);
      show('fsProgW', true);
    }
  };

  // an unresolved cast from before (reconnect, reopened hut) carries on
  const prev = c.world.cast;
  if (prev && c.now() < prev.at + WORLD.fishing.castTtlSec * 1000)
    begin({ id: prev.id, fish: prev.fish, at: prev.at, biteAt: prev.biteAt });

  const draw = () => {
    const Wd = 760;
    const Ht = 400;
    const gr = g.createLinearGradient(0, 0, 0, Ht);
    gr.addColorStop(0, '#cfe2ef');
    gr.addColorStop(1, '#a8c4d8');
    g.fillStyle = gr;
    g.fillRect(0, 0, Wd, Ht);
    g.fillStyle = 'rgba(255,255,255,.35)';
    for (let k = 0; k < 26; k++) {
      g.beginPath();
      g.ellipse((k * 131) % Wd, (k * 71) % Ht, 40 + (k % 5) * 12, 8, 0, 0, TAU);
      g.fill();
    }
    const hx = 380;
    const hy = 250;
    g.fillStyle = '#e8f2f8';
    g.beginPath();
    g.ellipse(hx, hy + 6, 118, 46, 0, 0, TAU);
    g.fill();
    const wg = g.createRadialGradient(hx, hy, 10, hx, hy, 100);
    wg.addColorStop(0, '#1d4a6a');
    wg.addColorStop(1, '#0b2236');
    g.fillStyle = wg;
    g.beginPath();
    g.ellipse(hx, hy, 100, 36, 0, 0, TAU);
    g.fill();
    for (const r of ripples) {
      g.strokeStyle = `rgba(200,235,255,${r.a})`;
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(hx, hy, r.r, r.r * 0.36, 0, 0, TAU);
      g.stroke();
    }
    if (st === 'reel') {
      g.fillStyle = 'rgba(10,20,30,.55)';
      g.beginPath();
      g.ellipse(hx + (reel.fx - 0.5) * 140, hy + 4, 22, 6, 0, 0, TAU);
      g.fill();
    }
    g.strokeStyle = '#6b4a30';
    g.lineWidth = 7;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(60, 90);
    g.quadraticCurveTo(220, 40, 330, 96);
    g.stroke();
    const by =
      hy +
      (st === 'wait'
        ? Math.sin(tm * 3) * 3
        : st === 'bite'
          ? 10 + Math.sin(tm * 30) * 5
          : st === 'reel'
            ? 6
            : 0);
    const bx = hx + (st === 'reel' ? (reel.fx - 0.5) * 140 : 0);
    g.strokeStyle = 'rgba(255,255,255,.85)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(330, 96);
    g.lineTo(bx, by - 8);
    g.stroke();
    if (st !== 'idle' && st !== 'result') {
      g.fillStyle = '#ff5a3a';
      g.beginPath();
      g.arc(bx, by - 8, 7, Math.PI, 0);
      g.fill();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(bx, by - 8, 7, 0, Math.PI);
      g.fill();
    }
    if (st === 'bite') {
      g.fillStyle = '#ffd27a';
      g.font = '900 54px Inter,system-ui,sans-serif';
      g.textAlign = 'center';
      g.fillText('!', bx, by - 40);
    }
    if (st === 'result' && result) {
      const F = FISH[result.fish]!;
      g.save();
      g.translate(hx, 150);
      g.scale(1 + 0.05 * Math.sin(tm * 4), 1);
      g.fillStyle = F.c;
      g.beginPath();
      g.ellipse(0, 0, 70, 26, 0, 0, TAU);
      g.fill();
      g.beginPath();
      g.moveTo(60, 0);
      g.lineTo(100, -26);
      g.lineTo(100, 26);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(255,255,255,.45)';
      g.beginPath();
      g.ellipse(-10, -8, 40, 7, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#0b1a28';
      g.beginPath();
      g.arc(-44, -4, 5, 0, TAU);
      g.fill();
      g.restore();
      g.fillStyle = 'rgba(8,18,30,.82)';
      rr(g, hx - 170, 310, 340, 74, 18);
      g.fill();
      g.fillStyle = rarityColor(F.r);
      g.font = '900 16px Inter,system-ui,sans-serif';
      g.textAlign = 'center';
      g.fillText(rarityName(F.r).toUpperCase(), hx, 336);
      g.fillStyle = '#fff';
      g.font = '900 28px Cinzel,Georgia,serif';
      g.fillText(fishName(result.fish), hx, 370);
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (!cv.isConnected) return cleanup();
    if (e.code !== 'Space') return;
    e.preventDefault();
    if (e.type === 'keyup') {
      hold = false;
      return;
    }
    if (st === 'reel') hold = true;
    else if (!e.repeat) press();
  };
  const cleanup = () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKey);
  };

  const loop = (n: number) => {
    if (!cv.isConnected) {
      // closing mid-reel loses the fish (the cast would expire anyway)
      if (cast && (st === 'bite' || st === 'reel')) void h.world.resolve(cast.id, false);
      cleanup();
      return;
    }
    const dt = Math.min(0.05, (n - last) / 1000);
    last = n;
    tm += dt;
    for (const r of ripples) {
      r.r += dt * 40;
      r.a -= dt * 0.5;
    }
    ripples = ripples.filter((r) => r.a > 0);
    if (st === 'wait' && cast && c.now() >= cast.biteAt) {
      st = 'bite';
      tm = 0;
      msg(t('fish.bite'));
      label(t('fish.btn.hook'));
      h.sfx('chop');
      ripples.push({ r: 20, a: 0.9 }, { r: 6, a: 0.9 });
    } else if (st === 'bite' && tm > WORLD.fishing.hookSec) {
      msg(t('fish.away'));
      finish(false, t('fish.away'));
    } else if (st === 'reel' && cast) {
      const sp = FISH[cast.fish]?.sp ?? 1;
      const inZ = reelStep(reel, dt, hold, sp, rnd);
      const Z = h.modal.$('fsZone');
      const Fh = h.modal.$('fsFish');
      const P = h.modal.$('fsProg');
      if (Z && Fh && P) {
        Z.style.left = reel.zone * 100 + '%';
        Z.classList.toggle('on', inZ);
        Fh.style.left = reel.fx * 100 + '%';
        P.style.width = clamp(reel.prog, 0, 1) * 100 + '%';
      }
      if (reel.prog >= 1) finish(true);
      else if (reel.prog <= 0) finish(false);
    }
    setBait();
    draw();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  btn.onclick = () => {
    if (st !== 'reel') press();
  };
  const hd = (v: boolean) => (e: Event) => {
    if (st === 'reel') {
      hold = v;
      e.preventDefault();
    }
  };
  btn.addEventListener('pointerdown', hd(true));
  btn.addEventListener('pointerup', hd(false));
  btn.addEventListener('pointerleave', hd(false));
  cv.addEventListener('pointerdown', () => {
    if (st === 'reel') hold = true;
    else press();
  });
  cv.addEventListener('pointerup', () => (hold = false));
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  const buy = h.modal.$('fsBuy') as HTMLButtonElement | null;
  if (buy)
    buy.onclick = () => {
      buy.disabled = true;
      void h.world.buyBait().then((ok) => {
        buy.disabled = false;
        if (!ok) return;
        setBait();
        h.sfx('coin');
        h.save();
      });
    };
}
