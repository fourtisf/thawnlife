/**
 * Small key/value storage for the device id and the refresh token. The web build uses
 * localStorage; the native builds can swap in Capacitor Preferences behind the same interface.
 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export const browserStore: KeyValueStore = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* storage blocked: the session lasts until reload */
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

export function memoryStore(init: Record<string, string> = {}): KeyValueStore {
  const m = new Map(Object.entries(init));
  return {
    get: (k) => m.get(k) ?? null,
    set: (k, v) => void m.set(k, v),
    remove: (k) => void m.delete(k),
  };
}

const DEVICE_KEY = 'thaw.device';

export function randomId(): string {
  const c = globalThis.crypto;
  if (c && 'randomUUID' in c) return c.randomUUID();
  let s = '';
  for (let i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
  return s;
}

/** Stable per-install id used for guest accounts (not a secret: it only names the guest). */
export function deviceId(store: KeyValueStore): string {
  let id = store.get(DEVICE_KEY);
  if (!id || !/^[A-Za-z0-9._:-]{8,128}$/.test(id)) {
    id = 'dev-' + randomId();
    store.set(DEVICE_KEY, id);
  }
  return id;
}

/** A new install as far as the server can tell (sign-out of a linked account, account deletion). */
export function resetDeviceId(store: KeyValueStore): void {
  store.remove(DEVICE_KEY);
}
