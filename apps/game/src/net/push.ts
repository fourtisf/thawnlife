/**
 * Push notifications (M7). The permission is asked once, only after the tutorial (the first ten
 * quests, up to the first blizzard). The device token goes to `POST /push/register` with the
 * device's time zone, locale and the player's switches (categories off, quiet hours), and is
 * unregistered on sign-out. The server sends through FCM (APNs via FCM on iOS) and keeps the
 * quiet hours and daily cap.
 *
 * The switches are a device setting (kept next to the device id, not in the game save): a phone
 * can mute storms while a tablet keeps them.
 *
 * Native builds use `@capacitor/push-notifications` (`push-native.ts`); the web has no transport,
 * so everything here is a no-op there except the switches.
 */
import { Capacitor } from '@capacitor/core';
import { PUSH_CATEGORIES, type AnalyticsEventName, type PushCategory } from '@thawline/content';
import type { PushRegisterBody } from '@thawline/shared';
import type { AnalyticsProps } from './analytics';
import type { KeyValueStore } from './storage';

/** Quests that make the tutorial (up to "Survive the Blizzard"): the push prompt waits for them. */
export const TUTORIAL_QUESTS = 10;

export interface PushPrefs {
  /** Categories switched off. */
  off: PushCategory[];
  /** Hold pushes (except raids) between 22:00 and 08:00 on the device's clock. */
  quiet: boolean;
}

export type PushPermission = 'granted' | 'denied' | 'prompt';

/** The device side: permission, the token and taps on a notification. */
export interface PushTransport {
  readonly platform: 'ios' | 'android';
  permission(): Promise<PushPermission>;
  /** Ask for permission if needed and register; the device token, or null when refused. */
  register(): Promise<string | null>;
  onOpen(cb: (data: Record<string, unknown>) => void): void;
}

export interface PushServiceOptions {
  /** Authenticated POST to the game server (null: local play). */
  post: ((path: string, body: unknown) => Promise<unknown>) | null;
  transport: PushTransport | null;
  store: KeyValueStore;
  track?: (name: AnalyticsEventName, props?: AnalyticsProps) => void;
  /** Minutes east of UTC. */
  tzOffsetMin?: () => number;
  locale?: () => string;
}

const PREFS_KEY = 'thaw.push.prefs';
const ASKED_KEY = 'thaw.push.asked';

export class PushService {
  private token: string | null = null;
  private denied = false;

  constructor(private readonly o: PushServiceOptions) {
    o.transport?.onOpen((data) =>
      o.track?.('push_open', { cat: typeof data.cat === 'string' ? data.cat : 'other' }),
    );
  }

  /** Pushes can reach this device (a native build with a server). */
  get available(): boolean {
    return !!this.o.transport && !!this.o.post;
  }

  /** The player switched notifications off for the app in the phone's settings. */
  get blocked(): boolean {
    return this.denied;
  }

  get registered(): boolean {
    return !!this.token;
  }

  prefs(): PushPrefs {
    try {
      const raw = this.o.store.get(PREFS_KEY);
      if (!raw) return { off: [], quiet: true };
      const p = JSON.parse(raw) as Partial<PushPrefs>;
      const off = Array.isArray(p.off) ? p.off.filter((c) => PUSH_CATEGORIES.includes(c)) : [];
      return { off, quiet: p.quiet !== false };
    } catch {
      return { off: [], quiet: true };
    }
  }

  /** Switch a category (or the quiet hours) on or off; re-registers so the server knows. */
  async set(key: PushCategory | 'quiet', on: boolean): Promise<void> {
    const p = this.prefs();
    if (key === 'quiet') p.quiet = on;
    else p.off = on ? p.off.filter((c) => c !== key) : [...new Set([...p.off, key])];
    this.o.store.set(PREFS_KEY, JSON.stringify(p));
    this.o.track?.('settings_change', { key: 'push.' + key, on });
    if (this.token) await this.send(this.token);
  }

  /** The tutorial is over: ask for the permission once, then register the token. */
  async afterTutorial(): Promise<void> {
    if (!this.available || this.o.store.get(ASKED_KEY)) return;
    this.o.store.set(ASKED_KEY, '1');
    await this.register();
  }

  /** At start: register again when the permission was given before (tokens rotate). */
  async resume(): Promise<void> {
    const t = this.o.transport;
    if (!this.available || !t || !this.o.store.get(ASKED_KEY)) return;
    const p = await t.permission().catch((): PushPermission => 'denied');
    this.denied = p === 'denied';
    if (p === 'granted') await this.register();
  }

  private async register(): Promise<void> {
    const t = this.o.transport;
    if (!t) return;
    const token = await t.register().catch(() => null);
    if (!token) {
      this.denied = (await t.permission().catch((): PushPermission => 'denied')) === 'denied';
      return;
    }
    this.denied = false;
    this.token = token;
    await this.send(token);
  }

  private async send(token: string): Promise<void> {
    const t = this.o.transport;
    if (!t || !this.o.post) return;
    const p = this.prefs();
    const body: PushRegisterBody = {
      platform: t.platform,
      token,
      tzOffsetMin: Math.round(this.o.tzOffsetMin?.() ?? -new Date().getTimezoneOffset()),
      locale: (this.o.locale?.() ?? 'en').slice(0, 8),
      off: p.off,
      quiet: p.quiet,
    };
    await this.o.post('/push/register', body).catch(() => undefined);
  }

  /** Sign-out: this device stops receiving the account's pushes. */
  async unregister(): Promise<void> {
    const token = this.token;
    this.token = null;
    if (token && this.o.post) await this.o.post('/push/unregister', { token }).catch(() => undefined);
  }
}

/** The device's push transport: native builds only. */
export async function createPushTransport(): Promise<PushTransport | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const { nativePush } = await import('./push-native');
    return nativePush(Capacitor.getPlatform() === 'ios' ? 'ios' : 'android');
  } catch (e) {
    console.warn('push notifications unavailable', e);
    return null;
  }
}
