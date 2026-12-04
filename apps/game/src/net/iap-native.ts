/**
 * The native store (iOS StoreKit 2, Android Play Billing) through `capacitor-plugin-cdv-purchase`,
 * the Capacitor edition of cordova-plugin-purchase. Loaded only in the native builds.
 *
 * Flow: `order()` opens the store sheet; the plugin reports the paid transaction as `approved`;
 * the proof (Apple's signed transaction, Play's purchase token) goes to the server, which grants;
 * then `finish()` closes the transaction (Play consumables are also consumed by the server).
 * Transactions approved while nothing waits for them (a crash before delivery, Ask to Buy, a
 * restore) go to `onPending`, and are checked and granted the same way.
 */
import { ErrorCode, Platform, ProductType, store, type Transaction } from 'capacitor-plugin-cdv-purchase';
import type { IapProduct, IapReceipt, IapResult, IapStore, StorePlatform } from './iap';
import { sha256Hex } from './iap';

/** How long a purchase waits for the store's approval after the sheet closed (Ask to Buy waits on). */
const APPROVE_WAIT_MS = 30_000;

type StoreId = (typeof Platform)[keyof typeof Platform];

export class NativeStore implements IapStore {
  readonly kind = 'native';
  onPending: ((r: IapReceipt) => void) | null = null;
  private readonly P: StoreId;
  private readonly waiting = new Map<string, (r: IapResult) => void>();
  private account = { apple: '', google: '' };
  private ready: Promise<void> | null = null;

  constructor(readonly platform: StorePlatform) {
    this.P = platform === 'apple' ? Platform.APPLE_APPSTORE : Platform.GOOGLE_PLAY;
  }

  init(products: readonly IapProduct[], playerId: string): Promise<void> {
    this.ready ??= this.setup(products, playerId);
    return this.ready;
  }

  private async setup(products: readonly IapProduct[], playerId: string): Promise<void> {
    // StoreKit's appAccountToken is the player id (a UUID); Play's obfuscated id its SHA-256 hex
    this.account = { apple: playerId, google: await sha256Hex(playerId) };
    store.applicationUsername = playerId;
    store.obfuscator = (_u, p) => (p === Platform.GOOGLE_PLAY ? this.account.google : this.account.apple);
    store.register(
      products.map((p) => ({
        id: p.sku,
        platform: this.P,
        type: p.consumable ? ProductType.CONSUMABLE : ProductType.NON_CONSUMABLE,
      })),
    );
    store.when().approved((tx) => this.approved(tx));
    await store.initialize([this.P]);
  }

  private proof(tx: Transaction): string | null {
    if (this.platform === 'apple') return (tx as { jwsRepresentation?: string }).jwsRepresentation ?? null;
    return (tx.parentReceipt as unknown as { purchaseToken?: string }).purchaseToken ?? null;
  }

  private approved(tx: Transaction): void {
    // StoreKit 2 re-reports finished one-time purchases at every launch: already delivered
    if (tx.isAcknowledged && this.platform === 'apple') {
      void tx.finish();
      return;
    }
    const sku = tx.products[0]?.id;
    const receipt = this.proof(tx);
    if (!sku || !receipt) return;
    const r: IapReceipt = { platform: this.platform, sku, receipt, finish: () => tx.finish() };
    const w = this.waiting.get(sku);
    if (w) {
      this.waiting.delete(sku);
      w(r);
    } else this.onPending?.(r);
  }

  price(sku: string): string | null {
    return store.get(sku, this.P)?.pricing?.price ?? null;
  }

  async purchase(sku: string): Promise<IapResult> {
    await this.ready;
    const offer = store.get(sku, this.P)?.getOffer();
    if (!offer || this.waiting.has(sku)) return 'failed';
    return new Promise<IapResult>((resolve) => {
      let done = false;
      const end = (r: IapResult) => {
        if (done) return;
        done = true;
        this.waiting.delete(sku);
        resolve(r);
      };
      this.waiting.set(sku, end);
      void offer.order({ applicationUsername: store.getApplicationUsername() }).then(
        (err) => {
          if (err) end(err.code === ErrorCode.PAYMENT_CANCELLED ? 'cancelled' : 'failed');
          // paid but not approved yet (Ask to Buy, slow banks): it arrives through onPending
          else setTimeout(() => end('pending'), APPROVE_WAIT_MS);
        },
        () => end('failed'),
      );
    });
  }

  async restore(): Promise<void> {
    await this.ready;
    await store.restorePurchases();
  }
}
