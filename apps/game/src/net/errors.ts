/**
 * Client error reports: every uncaught problem becomes an `error` analytics event. Window errors
 * (and scripts, stylesheets or images that fail to load), unhandled promise rejections, a lost
 * WebGL context and the game loop's caught frame errors each carry where it happened, the message,
 * the top of the stack and the device's context (build, platform, browser, screen, online or local
 * play, network up or down).
 *
 * Each place + message is reported once a session, and `ANALYTICS.errorsPerSession` in all.
 * Reports made before analytics exists (early boot) wait and go out once it is bound. Reporting
 * never throws and never reports itself: a failure inside it is swallowed, and a report made while
 * another is under way (the analytics code itself failing) is dropped. Local play binds analytics
 * that sends nothing, so it plays exactly as before. Nothing is written to the console here.
 */
import { ANALYTICS } from '@thawline/content';
import type { AnalyticsProps } from './analytics';

/** Where a report comes from (the admin dashboard groups by where + message). */
export type ErrorWhere = 'window' | 'promise' | 'resource' | 'webgl' | 'loop' | 'boot';

export type ErrorTrack = (name: 'error', props: AnalyticsProps) => void;

/** The part of `window` the reporter listens on. */
export interface ErrorTarget {
  addEventListener(type: string, fn: (e: Event) => void, capture?: boolean): void;
}

/** Elements whose failed load is worth a report (a missing script or stylesheet breaks the game). */
const RESOURCE_TAGS = new Set(['script', 'link', 'img']);

export class ErrorReporter {
  /** Place + message already reported this session. */
  private readonly seen = new Set<string>();
  /** Error objects already reported (the same one can surface twice, e.g. caught then rethrown). */
  private readonly seenErrors = new WeakSet<object>();
  private waiting: AnalyticsProps[] = [];
  private track: ErrorTrack | null = null;
  private context: () => AnalyticsProps = () => ({});
  private busy = false;
  private n = 0;
  readonly max: number;

  constructor(max: number = ANALYTICS.errorsPerSession) {
    this.max = max;
  }

  /** Reports accepted this session (sent or waiting). */
  get reported(): number {
    return this.n;
  }

  /**
   * Send reports through `track` from now on (the ones made earlier go now). `context` is the
   * device's context, added to each report as it is sent.
   */
  bind(track: ErrorTrack, context?: () => AnalyticsProps): void {
    this.track = track;
    if (context) this.context = context;
    const early = this.waiting;
    this.waiting = [];
    for (const p of early) this.deliver(p);
  }

  /** Report one problem; false when it was a repeat, over the cap or reporting itself failed. */
  report(where: ErrorWhere, err: unknown, extra?: AnalyticsProps): boolean {
    if (this.busy || this.n >= this.max) return false;
    this.busy = true;
    try {
      if (err !== null && typeof err === 'object') {
        if (this.seenErrors.has(err)) return false;
        this.seenErrors.add(err);
      }
      const { msg, stack } = describeError(err);
      const key = where + '\n' + msg;
      if (this.seen.has(key)) return false;
      this.seen.add(key);
      this.n++;
      const p: AnalyticsProps = { ...extra, where, msg };
      if (stack) p.stack = stack;
      if (this.track) this.send(p);
      else this.waiting.push(p);
      return true;
    } catch {
      return false;
    } finally {
      this.busy = false;
    }
  }

  /** Listen for uncaught errors, failed loads and unhandled rejections (call once). */
  install(win: ErrorTarget): void {
    // capture: failed loads of elements do not bubble, they only reach window in the capture phase
    win.addEventListener('error', (e) => this.onError(e), true);
    win.addEventListener('unhandledrejection', (e) => {
      this.report('promise', (e as PromiseRejectionEvent).reason);
    });
  }

  private onError(e: Event): void {
    try {
      const el = e.target as { tagName?: unknown; src?: unknown; href?: unknown } | null;
      if (el && typeof el.tagName === 'string') {
        const tag = el.tagName.toLowerCase();
        if (!RESOURCE_TAGS.has(tag)) return;
        const url =
          typeof el.src === 'string' && el.src ? el.src : typeof el.href === 'string' ? el.href : '';
        this.report('resource', `${tag} failed to load: ${shortUrl(url)}`);
        return;
      }
      const ev = e as ErrorEvent;
      // a cross-origin script error carries no error object, only the message and the place
      this.report(
        'window',
        ev.error ?? {
          message: ev.message || 'Script error',
          stack: ev.filename ? `${shortUrl(ev.filename)}:${ev.lineno}:${ev.colno}` : '',
        },
      );
    } catch {
      /* never report a failure to report */
    }
  }

  private deliver(p: AnalyticsProps): void {
    if (this.busy) return;
    this.busy = true;
    try {
      this.send(p);
    } catch {
      /* dropped */
    } finally {
      this.busy = false;
    }
  }

  private send(p: AnalyticsProps): void {
    let ctx: AnalyticsProps = {};
    try {
      ctx = this.context();
    } catch {
      /* no context */
    }
    this.track!('error', { ...ctx, ...p });
  }
}

/** Message and stack of anything thrown, trimmed to what an `error` event carries. */
export function describeError(err: unknown): { msg: string; stack: string } {
  let msg = '';
  let stack = '';
  if (err !== null && typeof err === 'object') {
    const e = err as { message?: unknown; stack?: unknown };
    if (err instanceof Error) msg = String(err);
    else if (typeof e.message === 'string') msg = e.message;
    else {
      try {
        msg = JSON.stringify(err) ?? '';
      } catch {
        msg = Object.prototype.toString.call(err);
      }
    }
    if (typeof e.stack === 'string') stack = e.stack;
  } else msg = String(err);
  msg = msg.replace(/\s+/g, ' ').trim() || '(no message)';
  // V8 starts the stack with the message: keep only the frames
  if (stack.startsWith(msg)) stack = stack.slice(msg.length);
  stack = stack
    .replace(/\b[a-z][\w+.-]*:\/\/[^/\s)]*/gi, '') // origins (the same on every line)
    .replace(/^[ \t]+/gm, '')
    .trim();
  return {
    msg: msg.slice(0, ANALYTICS.errorProps.msg),
    stack: stack.slice(0, ANALYTICS.errorProps.stack),
  };
}

/** A URL without its origin or query (`/assets/index-abc.js`). */
function shortUrl(url: string): string {
  return url.replace(/^[a-z][\w+.-]*:\/\/[^/]*/i, '').replace(/[?#].*$/, '') || url.slice(0, 80);
}

const BROWSERS: [RegExp, string][] = [
  [/\bEdgA?\/(\d+)/, 'Edge'],
  [/\bOPR\/(\d+)/, 'Opera'],
  [/\bSamsungBrowser\/(\d+)/, 'Samsung'],
  [/\b(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'],
  [/\bCriOS\/(\d+)/, 'Chrome'],
  [/\bHeadlessChrome\/(\d+)/, 'HeadlessChrome'],
  [/\bChrome\/(\d+)/, 'Chrome'],
  [/\bVersion\/(\d+).*Safari/, 'Safari'],
];

function osOf(ua: string): string {
  let m: RegExpExecArray | null;
  if ((m = /Android (\d+(?:\.\d+)?)/.exec(ua))) return `Android ${m[1]}`;
  if ((m = /(?:iPhone|iPad|CPU) OS (\d+)/.exec(ua))) return `iOS ${m[1]}`;
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac OS X/.test(ua)) return 'macOS';
  if (/CrOS/.test(ua)) return 'ChromeOS';
  if (/Linux/.test(ua)) return 'Linux';
  return '';
}

/** `Chrome 131 / Android 14 wv`: browser, system, and whether it is an app's web view. */
export function shortUa(ua: string): string {
  let browser = '';
  for (const [re, name] of BROWSERS) {
    const m = re.exec(ua);
    if (m) {
      browser = `${name} ${m[1]}`;
      break;
    }
  }
  const os = osOf(ua);
  const wv = /; wv\)/.test(ua) ? ' wv' : '';
  const s = [browser, os].filter(Boolean).join(' / ') + wv;
  return s || ua.slice(0, 60);
}

/** The device context of every report (read as each one is sent). */
export function deviceContext(o: {
  build: string;
  platform: string;
  mode: 'online' | 'local';
}): () => AnalyticsProps {
  return () => {
    const p: AnalyticsProps = { build: o.build, platform: o.platform, mode: o.mode };
    if (typeof navigator !== 'undefined') {
      p.ua = shortUa(navigator.userAgent ?? '');
      p.net = navigator.onLine === false ? 'down' : 'up';
    }
    if (typeof window !== 'undefined') {
      const dpr = Math.round((window.devicePixelRatio || 1) * 100) / 100;
      p.screen = `${window.innerWidth}x${window.innerHeight}@${dpr}`;
    }
    return p;
  };
}
