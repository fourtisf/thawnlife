/**
 * In-app purchases (M7) behind a small interface. Digital goods are sold only through Apple and
 * Google: the device's store takes the payment and hands back its proof, the game server checks it
 * with the store and grants the items (`POST /iap/validate`), and only then is the store
 * transaction finished. The client never grants a paid item itself.
 *
 * - `NoStore`: the web build and local play. Nothing can be bought; the shop explains why.
 * - `TestStore`: e2e and development (`?iap=test`). It makes `test:<id>` receipts, which the
 *   server accepts only with `IAP_TEST_MODE=1` (never in production).
 * - The native store (`iap-native.ts`, StoreKit 2 / Play Billing through Capacitor), loaded only
 *   in the iOS and Android builds.
 *
 * Purchases are tied to the account: StoreKit's `appAccountToken` is the player id and Play's
 * `obfuscatedAccountId` the SHA-256 hex of the player id (the server compares both).
 */
import { Capacitor } from '@capacitor/core';
import { PRODUCTS, storeIdOf, type ProductKind } from '@thawline/content';
import { randomId } from './storage';

export type StorePlatform = 'apple' | 'google';

/** A store purchase waiting to be checked by the server. */
export interface IapReceipt {
  platform: StorePlatform;
  /** Store product id (`thawline.gems1000`). */
  sku: string;
  /** Apple: the signed transaction (JWS). Google: the purchase token. */
  receipt: string;
  /** Tell the store the purchase was delivered (after the server granted it). */
  finish(): Promise<void>;
}

export type IapResult = IapReceipt | 'cancelled' | 'pending' | 'failed';

export interface IapProduct {
  sku: string;
  /** Bought again and again (gems, bundles, the card, offers); one-time packs are not. */
  consumable: boolean;
}

export interface IapStore {
  /** `none`: no store here (web, local play). */
  readonly kind: 'native' | 'test' | 'none';
  readonly platform: StorePlatform | null;
  /** Register the catalogue and tie purchases to the player (call once after sign-in). */
  init(products: readonly IapProduct[], playerId: string): Promise<void>;
  /** The store's localized price, once it answered. */
  price(sku: string): string | null;
  purchase(sku: string): Promise<IapResult>;
  /** Ask the store for purchases not delivered yet (they arrive through `onPending`). */
  restore(): Promise<void>;
  /** A purchase the store delivered outside `purchase` (an earlier crash, Ask to Buy, a restore). */
  onPending: ((r: IapReceipt) => void) | null;
}

/** Products as the stores know them (one-time packs are non-consumable). */
export const storeProducts = (): IapProduct[] =>
  PRODUCTS.map((p) => ({ sku: storeIdOf(p.id), consumable: consumable(p.kind) }));

export const consumable = (k: ProductKind): boolean => k !== 'once';

/** SHA-256 hex of a string (Play's `obfuscatedAccountId` for a player id). */
export async function sha256Hex(s: string): Promise<string> {
  const d = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** No store on this device: purchases need the mobile app. */
export class NoStore implements IapStore {
  readonly kind = 'none';
  readonly platform = null;
  onPending: ((r: IapReceipt) => void) | null = null;
  init(): Promise<void> {
    return Promise.resolve();
  }
  price(): string | null {
    return null;
  }
  purchase(): Promise<IapResult> {
    return Promise.resolve('failed');
  }
  restore(): Promise<void> {
    return Promise.resolve();
  }
}

/** Test receipts (`test:<id>`) for e2e against a server with `IAP_TEST_MODE=1`. */
export class TestStore implements IapStore {
  readonly kind = 'test';
  readonly platform = 'apple';
  onPending: ((r: IapReceipt) => void) | null = null;
  /** Finished transactions (tests). */
  readonly finished: string[] = [];
  init(): Promise<void> {
    return Promise.resolve();
  }
  price(): string | null {
    return null;
  }
  purchase(sku: string): Promise<IapResult> {
    const receipt = 'test:' + randomId();
    return Promise.resolve({
      platform: this.platform,
      sku,
      receipt,
      finish: () => {
        this.finished.push(receipt);
        return Promise.resolve();
      },
    });
  }
  restore(): Promise<void> {
    return Promise.resolve();
  }
}

/** The store for this build: native on iOS and Android, test receipts with `?iap=test`, else none. */
export async function createIapStore(o: { test: boolean }): Promise<IapStore> {
  if (o.test) return new TestStore();
  if (!Capacitor.isNativePlatform()) return new NoStore();
  try {
    const { NativeStore } = await import('./iap-native');
    return new NativeStore(Capacitor.getPlatform() === 'ios' ? 'apple' : 'google');
  } catch (e) {
    console.warn('in-app purchases unavailable', e);
    return new NoStore();
  }
}
