/**
 * Store receipt verification (M7). The client never grants anything: it hands the store's proof
 * to `POST /iap/validate` and the server checks it with Apple or Google before granting.
 *
 * - Apple (StoreKit 2): the signed transaction is a JWS whose `x5c` chain must end in Apple Root
 *   CA - G3 (pinned by SHA-256) with Apple's receipt-signing marker on the leaf; the signature is
 *   checked with the leaf key, then the bundle id and product id.
 * - Google Play: the purchase token is looked up with the Play Developer API (service account);
 *   after the grant commits the purchase is consumed (or acknowledged for one-time items).
 * - Test mode (`IAP_TEST_MODE=1`, refused in production): receipts `test:<transaction id>`.
 */
import { X509Certificate, createHash, verify as verifySig } from 'node:crypto';
import { SignJWT, importPKCS8 } from 'jose';
import { GameError } from '../errors';

export type Platform = 'apple' | 'google';
export type StoreEnv = 'production' | 'sandbox' | 'test';

export interface VerifiedPurchase {
  platform: Platform;
  /** Apple transactionId, Google orderId (or a hash of the token for orders without one). */
  txId: string;
  sku: string;
  env: StoreEnv;
  purchasedAt: number;
  /** Google purchase token (to consume or acknowledge it). */
  token: string | null;
  /** The account the client tied the purchase to (Apple appAccountToken, Google obfuscated id). */
  account: string | null;
  store: Record<string, unknown>;
}

export interface StoreNotice {
  kind: 'refund';
  platform: Platform;
  txId: string;
}

export interface IapVerifier {
  verify(platform: Platform, sku: string, receipt: string): Promise<VerifiedPurchase>;
  /** Google: consume (repeatable products) or acknowledge (one-time ones). Apple: nothing to do. */
  finish(p: { platform: Platform; sku: string; token: string | null; consumable: boolean }): Promise<void>;
  /** An App Store Server Notification (v2): a refund or revocation, or null for anything else. */
  appleNotice(signedPayload: string): Promise<StoreNotice | null>;
}

export const invalid = (why: string) => new GameError('receipt_invalid', why, 400);

/** Apple Root CA - G3 (https://www.apple.com/certificateauthority/AppleRootCA-G3.cer). */
export const APPLE_ROOT_G3_SHA256 = '63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179';

// DER encodings of Apple's marker extensions (OID 1.2.840.113635.100.6.11.1 on the receipt-signing
// leaf, 1.2.840.113635.100.6.2.1 on the WWDR intermediate)
const OID_LEAF = Buffer.from('060a2a864886f76364060b01', 'hex');
const OID_INTERMEDIATE = Buffer.from('060a2a864886f763640602 01'.replace(/ /g, ''), 'hex');

const b64url = (s: string): Buffer => Buffer.from(s, 'base64url');

/** Verify an Apple JWS (transaction or notification) and return its payload. */
export function verifyAppleJws(
  jws: string,
  rootSha256: string,
  now: number,
  opts: { markers?: boolean } = {},
): Record<string, unknown> {
  const parts = jws.split('.');
  if (parts.length !== 3) throw invalid('not a JWS');
  const [h, p, s] = parts as [string, string, string];
  let header: { alg?: string; x5c?: string[] };
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(b64url(h).toString('utf8'));
    payload = JSON.parse(b64url(p).toString('utf8'));
  } catch {
    throw invalid('bad JWS encoding');
  }
  if (header.alg !== 'ES256' || !Array.isArray(header.x5c) || header.x5c.length !== 3)
    throw invalid('unexpected JWS header');
  let certs: X509Certificate[];
  try {
    certs = header.x5c.map((c) => new X509Certificate(Buffer.from(c, 'base64')));
  } catch {
    throw invalid('bad certificate');
  }
  const [leaf, mid, root] = certs as [X509Certificate, X509Certificate, X509Certificate];
  if (createHash('sha256').update(root.raw).digest('hex') !== rootSha256.toLowerCase())
    throw invalid('untrusted root');
  if (!leaf.checkIssued(mid) || !leaf.verify(mid.publicKey)) throw invalid('bad leaf certificate');
  if (!mid.checkIssued(root) || !mid.verify(root.publicKey)) throw invalid('bad intermediate certificate');
  if (opts.markers !== false && (!leaf.raw.includes(OID_LEAF) || !mid.raw.includes(OID_INTERMEDIATE)))
    throw invalid('not an App Store certificate');
  // certificates are checked at signing time: a restored old purchase stays valid
  const at = typeof payload.signedDate === 'number' ? payload.signedDate : now;
  for (const c of certs)
    if (at < Date.parse(c.validFrom) || at > Date.parse(c.validTo)) throw invalid('certificate expired');
  const ok = verifySig(
    'sha256',
    Buffer.from(`${h}.${p}`),
    { key: leaf.publicKey, dsaEncoding: 'ieee-p1363' },
    b64url(s),
  );
  if (!ok) throw invalid('bad signature');
  return payload;
}

export interface IapConfig {
  appleBundleId: string;
  appleRootSha256: string;
  /** Accept App Store sandbox transactions (TestFlight, App Review). */
  allowSandbox: boolean;
  googlePackage: string;
  /** Service account key (JSON) with access to the Play Developer API. */
  googleServiceAccount: string;
  testMode: boolean;
  fetch?: typeof fetch;
  clock?: () => number;
}

const GOOGLE_API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications';

export function createIapVerifier(cfg: IapConfig): IapVerifier {
  const doFetch = cfg.fetch ?? fetch;
  const clock = cfg.clock ?? Date.now;
  let token: { value: string; until: number } | null = null;

  const googleToken = async (): Promise<string> => {
    if (token && token.until > clock()) return token.value;
    if (!cfg.googleServiceAccount)
      throw new GameError('store_unavailable', 'Google Play is not configured', 503);
    const sa = JSON.parse(cfg.googleServiceAccount) as { client_email: string; private_key: string };
    const key = await importPKCS8(sa.private_key, 'RS256');
    const iat = Math.floor(clock() / 1000);
    const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/androidpublisher' })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(sa.client_email)
      .setAudience('https://oauth2.googleapis.com/token')
      .setIssuedAt(iat)
      .setExpirationTime(iat + 3600)
      .sign(key);
    const res = await doFetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    });
    if (!res.ok) throw new GameError('store_unavailable', `Google token ${res.status}`, 503);
    const j = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: j.access_token, until: clock() + (j.expires_in - 60) * 1000 };
    return token.value;
  };

  const google = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const res = await doFetch(`${GOOGLE_API}/${encodeURIComponent(cfg.googlePackage)}/${path}`, {
      ...init,
      headers: { authorization: `Bearer ${await googleToken()}`, 'content-type': 'application/json' },
    });
    return res;
  };

  return {
    async verify(platform, sku, receipt) {
      if (receipt.startsWith('test:')) {
        if (!cfg.testMode) throw invalid('test receipts are off');
        const txId = receipt.slice(5);
        if (!/^[\w.-]{1,64}$/.test(txId)) throw invalid('bad test receipt');
        return {
          platform,
          txId,
          sku,
          env: 'test',
          purchasedAt: clock(),
          token: null,
          account: null,
          store: { test: true },
        };
      }
      if (platform === 'apple') {
        if (!cfg.appleBundleId) throw new GameError('store_unavailable', 'App Store is not configured', 503);
        const t = verifyAppleJws(receipt, cfg.appleRootSha256, clock());
        if (t.bundleId !== cfg.appleBundleId) throw invalid('other app');
        if (t.productId !== sku) throw invalid('other product');
        if (t.revocationDate) throw invalid('refunded');
        const env = t.environment === 'Production' ? 'production' : 'sandbox';
        if (env === 'sandbox' && !cfg.allowSandbox) throw invalid('sandbox purchase');
        return {
          platform,
          txId: String(t.transactionId),
          sku,
          env,
          purchasedAt: Number(t.purchaseDate) || clock(),
          token: null,
          account: typeof t.appAccountToken === 'string' ? t.appAccountToken : null,
          store: {
            transactionId: t.transactionId,
            originalTransactionId: t.originalTransactionId,
            type: t.type,
            environment: t.environment,
            storefront: t.storefront,
            price: t.price,
            currency: t.currency,
          },
        };
      }
      if (!/^[\w.:-]{10,1000}$/.test(receipt)) throw invalid('bad purchase token');
      const res = await google(
        `purchases/products/${encodeURIComponent(sku)}/tokens/${encodeURIComponent(receipt)}`,
      );
      if (res.status === 400 || res.status === 404 || res.status === 410) throw invalid('unknown purchase');
      if (!res.ok) throw new GameError('store_unavailable', `Google Play ${res.status}`, 503);
      const g = (await res.json()) as {
        purchaseState?: number;
        orderId?: string;
        purchaseTimeMillis?: string;
        purchaseType?: number;
        obfuscatedExternalAccountId?: string;
        regionCode?: string;
        acknowledgementState?: number;
        consumptionState?: number;
      };
      if (g.purchaseState === 2) throw new GameError('receipt_pending', 'payment pending', 409);
      if (g.purchaseState !== 0) throw invalid('cancelled');
      // license testers' purchases carry purchaseType 0
      const env = g.purchaseType === 0 ? 'sandbox' : 'production';
      if (env === 'sandbox' && !cfg.allowSandbox) throw invalid('test purchase');
      return {
        platform,
        txId: g.orderId || 'token:' + createHash('sha256').update(receipt).digest('hex').slice(0, 40),
        sku,
        env,
        purchasedAt: Number(g.purchaseTimeMillis) || clock(),
        token: receipt,
        account: g.obfuscatedExternalAccountId ?? null,
        store: {
          orderId: g.orderId,
          purchaseType: g.purchaseType,
          regionCode: g.regionCode,
          acknowledgementState: g.acknowledgementState,
          consumptionState: g.consumptionState,
        },
      };
    },

    async finish(p) {
      if (p.platform !== 'google' || !p.token) return;
      const res = await google(
        `purchases/products/${encodeURIComponent(p.sku)}/tokens/${encodeURIComponent(p.token)}:${p.consumable ? 'consume' : 'acknowledge'}`,
        { method: 'POST', body: '{}' },
      );
      // already consumed or acknowledged counts as done
      if (!res.ok && res.status !== 400 && res.status !== 409)
        throw new Error(`Google Play finish ${res.status}`);
    },

    async appleNotice(signedPayload) {
      const n = verifyAppleJws(signedPayload, cfg.appleRootSha256, clock());
      const type = n.notificationType;
      if (type !== 'REFUND' && type !== 'REVOKE') return null;
      const data = (n.data ?? {}) as { signedTransactionInfo?: string; bundleId?: string };
      if (cfg.appleBundleId && data.bundleId && data.bundleId !== cfg.appleBundleId) return null;
      if (!data.signedTransactionInfo) return null;
      const t = verifyAppleJws(data.signedTransactionInfo, cfg.appleRootSha256, clock());
      return { kind: 'refund', platform: 'apple', txId: String(t.transactionId) };
    },
  };
}

/** Google's obfuscated account id for a player (the client sets the same at purchase time). */
export const googleAccountOf = (playerId: string): string =>
  createHash('sha256').update(playerId).digest('hex');
