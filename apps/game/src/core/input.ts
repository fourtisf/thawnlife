/**
 * Keyboard + virtual joystick (prototype INPUT). Writes the normalised move vector into
 * `city.input` every frame; hotkeys open HUD screens and fire skills. Two fingers pinch the town
 * zoom, the mouse wheel and the + / − keys step it.
 */
import type { City } from '../sim/city';
import type { Hud } from '../hud/controller';
import { ZOOM_STEP, pinchZoom, wheelFactor } from './view-scale';

/** The town camera's player zoom (the world view applies it, the device keeps it). */
export interface ZoomControl {
  readonly zoom: number;
  /** How far out and in the zoom goes on this screen. */
  readonly range: { min: number; max: number };
  /** `save: false` while a pinch is still moving; the last call of a gesture saves. */
  setZoom(z: number, save?: boolean): void;
}

type Dir = 'l' | 'r' | 'u' | 'd';
const KM: Record<string, Dir> = {
  ArrowLeft: 'l',
  KeyA: 'l',
  ArrowRight: 'r',
  KeyD: 'r',
  ArrowUp: 'u',
  KeyW: 'u',
  ArrowDown: 'd',
  KeyS: 'd',
};

/** Joystick radius in CSS px and dead zone (fraction of the radius). */
const JOY_R = 54;
const JOY_DEAD = 0.14;

/** Pure: combine held keys and joystick deflection into a move vector of length ≤ 1. */
export function moveVector(
  keys: Partial<Record<Dir, boolean>>,
  joy: { active: boolean; dx: number; dy: number },
): { ix: number; iy: number } {
  let ix = 0;
  let iy = 0;
  if (keys.l) ix -= 1;
  if (keys.r) ix += 1;
  if (keys.u) iy -= 1;
  if (keys.d) iy += 1;
  if (joy.active && (joy.dx || joy.dy)) {
    ix = joy.dx;
    iy = joy.dy;
  }
  const l = Math.hypot(ix, iy);
  if (l > 1) {
    ix /= l;
    iy /= l;
  }
  return { ix, iy };
}

/** Pure: joystick deflection for a drag of (dx, dy) px; returns knob offset and normalised vector. */
export function joyDeflect(dx: number, dy: number): { kx: number; ky: number; vx: number; vy: number } {
  const l = Math.hypot(dx, dy);
  if (l > JOY_R) {
    dx = (dx / l) * JOY_R;
    dy = (dy / l) * JOY_R;
  }
  const m = Math.hypot(dx, dy) / JOY_R;
  return { kx: dx, ky: dy, vx: m < JOY_DEAD ? 0 : dx / JOY_R, vy: m < JOY_DEAD ? 0 : dy / JOY_R };
}

export class Input {
  private readonly keys: Partial<Record<Dir, boolean>> = {};
  private readonly joy = { active: false, id: -1, ox: 0, oy: 0, dx: 0, dy: 0 };
  private readonly joyEl: HTMLElement | null;
  private readonly knob: HTMLElement | null;
  private readonly off: (() => void)[] = [];
  /** Fingers / pointers down on the town, for the two-finger pinch. */
  private readonly pts = new Map<number, { x: number; y: number }>();
  private pinch: { d: number; z: number } | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly city: City,
    private readonly hud: Hud,
    private readonly zoom: ZoomControl | null = null,
  ) {
    this.joyEl = document.getElementById('joy');
    this.knob = document.getElementById('joyKnob');
    const listen = <K extends keyof WindowEventMap>(
      target: Window | HTMLElement,
      type: K,
      fn: (e: WindowEventMap[K]) => void,
    ) => {
      target.addEventListener(type, fn as EventListener);
      this.off.push(() => target.removeEventListener(type, fn as EventListener));
    };
    listen(window, 'keydown', (e) => this.keyDown(e));
    listen(window, 'keyup', (e) => {
      const d = KM[e.code];
      if (d) this.keys[d] = false;
    });
    listen(window, 'blur', () => this.release());
    listen(canvas, 'pointerdown', (e) => this.down(e));
    listen(canvas, 'pointermove', (e) => this.move(e));
    listen(canvas, 'pointerup', (e) => this.end(e));
    listen(canvas, 'pointercancel', (e) => this.end(e));
    const wheel = (e: WheelEvent) => this.wheel(e);
    canvas.addEventListener('wheel', wheel, { passive: false });
    this.off.push(() => canvas.removeEventListener('wheel', wheel));
    // Opening a sheet drops held keys and the joystick, as in the prototype's openModal.
    const prev = hud.modal.onOpen;
    hud.modal.onOpen = () => {
      prev?.();
      this.release();
    };
  }

  /** Write the current move vector into the simulation (none while a sheet or the map is open). */
  update(): void {
    const v = this.hud.paused || this.hud.mapOpen ? { ix: 0, iy: 0 } : moveVector(this.keys, this.joy);
    this.city.input.ix = v.ix;
    this.city.input.iy = v.iy;
  }

  destroy(): void {
    for (const f of this.off) f();
    this.off.length = 0;
  }

  private release(): void {
    for (const k of Object.keys(this.keys) as Dir[]) this.keys[k] = false;
    this.pts.clear();
    if (this.pinch) this.endPinch();
    this.joy.active = false;
    this.joy.dx = this.joy.dy = 0;
    this.joyEl?.classList.remove('on');
  }

  private keyDown(e: KeyboardEvent): void {
    const tg = (e.target as HTMLElement | null)?.tagName;
    if (tg === 'INPUT' || tg === 'TEXTAREA') return;
    const d = KM[e.code];
    if (d) {
      this.keys[d] = true;
      e.preventDefault();
    }
    const hud = this.hud;
    if (e.code === 'Escape') {
      if (hud.modal.isOpen) hud.closeModal();
      else if (hud.mapOpen) hud.closeMap();
      return;
    }
    if (hud.paused || !hud.isStarted) return;
    // on the world map only the screen hotkeys work (no skills, no building context)
    const onMap = hud.mapOpen;
    if (onMap && (e.code === 'Space' || e.code === 'KeyE' || e.code === 'KeyR' || e.code.startsWith('Digit')))
      return;
    switch (e.code) {
      case 'Space':
      case 'Digit1':
        hud.skill('flare');
        e.preventDefault();
        break;
      case 'Digit2':
        hud.skill('over');
        break;
      case 'Digit3':
        hud.skill('ult');
        break;
      case 'KeyE':
        hud.openContext();
        break;
      case 'KeyR':
        hud.contextAct();
        break;
      case 'KeyB':
        hud.openBuildMenu();
        break;
      case 'KeyO':
        hud.toggleSound();
        break;
      case 'KeyP':
        hud.openShop();
        break;
      case 'KeyH':
        hud.openHeroes();
        break;
      case 'KeyX':
        hud.openBattle();
        break;
      case 'KeyL':
        hud.openAlliance();
        break;
      case 'KeyV':
        hud.openEvents();
        break;
      case 'KeyF':
        hud.openPass();
        break;
      case 'KeyM':
        hud.toggleMap();
        break;
      case 'KeyT':
        hud.openCamp();
        break;
      case 'KeyJ':
        hud.openMail();
        break;
      case 'KeyK':
        hud.openRank();
        break;
      case 'KeyC':
        hud.openProfile();
        break;
      case 'Equal':
      case 'NumpadAdd':
        if (!onMap) this.stepZoom(ZOOM_STEP);
        break;
      case 'Minus':
      case 'NumpadSubtract':
        if (!onMap) this.stepZoom(1 / ZOOM_STEP);
        break;
      default:
        break;
    }
  }

  private stepZoom(f: number): void {
    if (this.zoom) this.zoom.setZoom(this.zoom.zoom * f);
  }

  private wheel(e: WheelEvent): void {
    // keep the page itself from zooming (a trackpad pinch arrives as a wheel event with Ctrl)
    e.preventDefault();
    if (!this.zoom || this.hud.paused || this.hud.mapOpen || !this.hud.isStarted) return;
    this.stepZoom(wheelFactor(e.deltaY, e.deltaMode, e.ctrlKey));
  }

  /** Distance between the first two fingers down. */
  private spread(): number {
    const [a, b] = [...this.pts.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private endPinch(): void {
    this.pinch = null;
    if (this.zoom) this.zoom.setZoom(this.zoom.zoom, true);
  }

  private down(e: PointerEvent): void {
    if (this.hud.paused || this.hud.mapOpen) return;
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pts.size >= 2) {
      // a second finger: stop walking and pinch the zoom instead
      this.joy.active = false;
      this.joy.dx = this.joy.dy = 0;
      this.joy.id = -1;
      this.joyEl?.classList.remove('on');
      if (this.zoom && this.pts.size === 2) this.pinch = { d: this.spread(), z: this.zoom.zoom };
      this.capture(e.pointerId);
      return;
    }
    const j = this.joy;
    j.active = true;
    j.id = e.pointerId;
    j.ox = e.clientX;
    j.oy = e.clientY;
    j.dx = j.dy = 0;
    if (this.joyEl) {
      this.joyEl.style.left = e.clientX + 'px';
      this.joyEl.style.top = e.clientY + 'px';
      this.joyEl.classList.add('on');
    }
    if (this.knob) this.knob.style.transform = 'translate(0,0)';
    this.capture(e.pointerId);
  }

  private capture(id: number): void {
    try {
      this.canvas.setPointerCapture(id);
    } catch {
      /* not capturable (synthetic event) */
    }
  }

  private move(e: PointerEvent): void {
    const p = this.pts.get(e.pointerId);
    if (p) {
      p.x = e.clientX;
      p.y = e.clientY;
    }
    if (this.pinch) {
      if (p && this.zoom) this.zoom.setZoom(pinchZoom(this.pinch.z, this.pinch.d, this.spread()), false);
      return;
    }
    const j = this.joy;
    if (!j.active || e.pointerId !== j.id) return;
    const r = joyDeflect(e.clientX - j.ox, e.clientY - j.oy);
    j.dx = r.vx;
    j.dy = r.vy;
    if (this.knob) this.knob.style.transform = `translate(${r.kx}px,${r.ky}px)`;
  }

  private end(e: PointerEvent): void {
    this.pts.delete(e.pointerId);
    // the pinch ends when a finger lifts; the one left down does not start walking
    if (this.pinch && this.pts.size < 2) this.endPinch();
    if (e.pointerId !== this.joy.id) return;
    this.joy.active = false;
    this.joy.dx = this.joy.dy = 0;
    this.joyEl?.classList.remove('on');
  }
}
