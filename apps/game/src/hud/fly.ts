/**
 * HUD fly-icon layer (prototype flyIcon / pillFor / flyReward): resource icons arc from a screen
 * point into their HUD pill, which bumps on arrival.
 */
import { Snd } from '../core/audio';
import { iconCanvas, type SpriteAtlas } from '../render/painters';
import type { Reward } from '../sim/types';

const MAX_IN_FLIGHT = 28;
const rand = (a: number, b: number): number => a + Math.random() * (b - a);

export class FlyLayer {
  private readonly layer: HTMLDivElement;
  private n = 0;
  enabled = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly atlas: SpriteAtlas,
  ) {
    this.layer = document.createElement('div');
    this.layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9;overflow:hidden';
    root.appendChild(this.layer);
  }

  private $(id: string): HTMLElement | null {
    return this.root.querySelector<HTMLElement>('#' + id);
  }

  /** HUD element a resource type flies into (prototype `pillFor`). */
  pillFor(type: string): HTMLElement | null {
    const id = ({ wood: 'wood', coal: 'coal', meat: 'meat', gem: 'gems' } as Record<string, string>)[type];
    let el: HTMLElement | null = id ? (this.$(id)?.parentElement ?? null) : null;
    if (!el || el.offsetParent === null || el.getBoundingClientRect().width === 0)
      el =
        type === 'gem'
          ? this.$('btnShop')
          : type === 'tome' || type === 'shard'
            ? this.$('btnHeroes')
            : type === 'speed'
              ? this.$('btnBuild')
              : null;
    return el;
  }

  /** Fly one icon from screen point (sx, sy). */
  fly(type: string, sx: number, sy: number, delay = 0): void {
    if (this.n > MAX_IN_FLIGHT || !this.enabled) return;
    const el = this.pillFor(type);
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    const tx = r.left + Math.min(18, r.width / 2);
    const ty = r.top + r.height / 2;
    const c = document.createElement('canvas');
    c.width = c.height = 44;
    iconCanvas(c, this.atlas, type);
    c.style.cssText =
      'position:absolute;left:0;top:0;width:24px;height:24px;filter:drop-shadow(0 3px 6px rgba(0,0,0,.45));opacity:0';
    this.layer.appendChild(c);
    this.n++;
    const ox = sx + rand(-26, 26);
    const oy = sy - rand(18, 46);
    const mx = (ox + tx) / 2 + rand(-50, 50);
    const my = Math.min(oy, ty) - rand(40, 110);
    const done = () => {
      c.remove();
      this.n--;
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
      if (Math.random() < 0.5) Snd.sfx('coin');
    };
    if (typeof c.animate !== 'function') {
      done();
      return;
    }
    const an = c.animate(
      [
        { transform: `translate(${sx - 12}px,${sy - 12}px) scale(.4)`, opacity: 0 },
        { transform: `translate(${ox - 12}px,${oy - 12}px) scale(1.25)`, opacity: 1, offset: 0.18 },
        { transform: `translate(${mx - 12}px,${my - 12}px) scale(1)`, opacity: 1, offset: 0.58 },
        { transform: `translate(${tx - 12}px,${ty - 12}px) scale(.65)`, opacity: 0.95 },
      ],
      { duration: rand(760, 980), delay, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'forwards' },
    );
    an.onfinish = done;
  }

  /** A burst of icons for a reward, from a DOM element (prototype `flyReward`). */
  reward(r: Reward | null | undefined, from: HTMLElement | null): void {
    if (!r || !from) return;
    const b = from.getBoundingClientRect();
    const sx = b.left + b.width / 2;
    const sy = b.top + b.height / 2;
    let d = 0;
    const pairs: [keyof Reward, string][] = [
      ['w', 'wood'],
      ['c', 'coal'],
      ['m', 'meat'],
      ['g', 'gem'],
      ['t', 'tome'],
      ['s5', 'speed'],
    ];
    for (const [k, type] of pairs) {
      const v = r[k];
      if (!v) continue;
      const n = Math.min(6, 2 + Math.floor(Math.log10(v + 1) * 1.5));
      for (let i = 0; i < n; i++) {
        this.fly(type, sx, sy, d);
        d += 45;
      }
    }
  }
}
