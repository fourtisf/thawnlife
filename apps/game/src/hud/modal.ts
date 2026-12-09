/**
 * The bottom sheet / modal (prototype openModal / closeModal / reopen). While it is open the
 * game is paused, like the prototype's `S.paused`.
 */
import { t } from '@thawline/content';
import { fillIcons, type SpriteAtlas } from '../render/painters';
import { esc } from './format';

const STAGGER = '.card,.li,.hcard,.rnode,.day,.ptier,.stat,.kv>div,.feat,.it';

export class Modal {
  private readonly el: HTMLElement;
  private readonly sheet: HTMLElement;
  private onClose: (() => void) | null = null;
  private tick: ReturnType<typeof setInterval> | null = null;
  private keepScroll = false;
  /** Called whenever the modal opens (input clears held keys / joystick). */
  onOpen: (() => void) | null = null;
  /** Called when the sheet comes up (true) or goes away (false), not on a re-render (the sound). */
  onSheet: ((open: boolean) => void) | null = null;

  constructor(
    root: ParentNode,
    private readonly atlas: SpriteAtlas,
  ) {
    this.el = root.querySelector<HTMLElement>('#modal')!;
    this.sheet = root.querySelector<HTMLElement>('#sheet')!;
    this.el.addEventListener('pointerdown', (e) => {
      if (e.target === this.el) this.close();
    });
  }

  get isOpen(): boolean {
    return !this.el.classList.contains('hide');
  }

  /** Paint the icon canvases of markup shown outside the sheet (the purchase receipt). */
  paint(el: ParentNode): void {
    fillIcons(el, this.atlas);
  }

  /** The sheet element, for wiring buttons after `open`. */
  get root(): HTMLElement {
    return this.sheet;
  }

  open(html: string, onClose: (() => void) | null = null, refresh: (() => void) | null = null): void {
    this.onOpen?.();
    this.stopTick();
    const sh = this.sheet;
    const fresh = !this.isOpen;
    const keep = fresh ? 0 : sh.scrollTop;
    sh.innerHTML = `<button class="m-close" id="mClose" aria-label="${esc(t('city.modal.close'))}">✕</button>${html}`;
    this.el.classList.remove('hide');
    sh.scrollTop = this.keepScroll ? keep : 0;
    this.keepScroll = false;
    fillIcons(sh, this.atlas);
    if (fresh) {
      let i = 0;
      sh.querySelectorAll<HTMLElement>(STAGGER).forEach((el) => {
        if (i < 26) el.style.animation = `fadeUp .42s ${i++ * 26}ms both`;
      });
    }
    this.onClose = onClose;
    sh.querySelector<HTMLElement>('#mClose')!.onclick = () => this.close();
    if (refresh) this.tick = setInterval(refresh, 500);
    if (fresh) this.onSheet?.(true);
  }

  /** Re-render the open screen keeping its scroll position (prototype `reopen`). */
  reopen(fn: () => void): void {
    this.keepScroll = true;
    fn();
  }

  /** Show the open modal above the start screen (until it closes). */
  raise(): void {
    this.el.classList.add('front');
  }

  close(): void {
    const was = this.isOpen;
    this.stopTick();
    this.el.classList.add('hide');
    this.el.classList.remove('front');
    const f = this.onClose;
    this.onClose = null;
    if (was) this.onSheet?.(false);
    f?.();
  }

  /** Element inside the sheet by id. */
  $(id: string): HTMLElement | null {
    return this.sheet.querySelector<HTMLElement>('#' + id);
  }

  /** All elements in the sheet matching a selector. */
  all(sel: string): HTMLElement[] {
    return Array.from(this.sheet.querySelectorAll<HTMLElement>(sel));
  }

  private stopTick(): void {
    if (this.tick) {
      clearInterval(this.tick);
      this.tick = null;
    }
  }
}
