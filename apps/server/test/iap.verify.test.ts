/**
 * Store verification without the stores: an Apple-shaped certificate chain made with openssl
 * (root → intermediate with Apple's WWDR marker → leaf with the receipt-signing marker), and a
 * mocked Play Developer API.
 */
import { execFileSync } from 'node:child_process';
import { createHash, createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CompactSign } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { createIapVerifier, verifyAppleJws } from '../src/iap/verify';

// the certificates are issued when the tests start: check a couple of minutes later
const NOW = Date.now() + 120_000;
let dir = '';
let x5c: string[] = [];
let rootSha = '';
let noMarkerX5c: string[] = [];

const ssl = (...args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' });
const der = (pem: string) => readFileSync(join(dir, pem), 'utf8').replace(/-----[^-]+-----|\s/g, '');

function issue(name: string, ca: string, ext: string) {
  ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', `${name}.key`);
  ssl('req', '-new', '-key', `${name}.key`, '-subj', `/CN=Test ${name}`, '-out', `${name}.csr`);
  writeFileSync(join(dir, `${name}.ext`), ext);
  ssl(
    'x509',
    '-req',
    '-in',
    `${name}.csr`,
    '-CA',
    `${ca}.pem`,
    '-CAkey',
    `${ca}.key`,
    '-CAcreateserial',
    '-days',
    '3650',
    '-out',
    `${name}.pem`,
    '-extfile',
    `${name}.ext`,
  );
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'thaw-iap-'));
  ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'root.key');
  ssl(
    'req',
    '-x509',
    '-new',
    '-key',
    'root.key',
    '-subj',
    '/CN=Test Root',
    '-days',
    '3650',
    '-out',
    'root.pem',
    '-addext',
    'basicConstraints=critical,CA:TRUE',
    '-addext',
    'keyUsage=critical,keyCertSign,cRLSign',
  );
  issue(
    'mid',
    'root',
    'basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n1.2.840.113635.100.6.2.1=ASN1:NULL\n',
  );
  issue('leaf', 'mid', 'basicConstraints=critical,CA:FALSE\n1.2.840.113635.100.6.11.1=ASN1:NULL\n');
  issue('plain', 'mid', 'basicConstraints=critical,CA:FALSE\n');
  x5c = [der('leaf.pem'), der('mid.pem'), der('root.pem')];
  noMarkerX5c = [der('plain.pem'), der('mid.pem'), der('root.pem')];
  rootSha = createHash('sha256').update(Buffer.from(x5c[2]!, 'base64')).digest('hex');
}, 30_000);

const sign = async (payload: object, chain = x5c, keyFile = 'leaf.key') =>
  new CompactSign(new TextEncoder().encode(JSON.stringify(payload)))
    .setProtectedHeader({ alg: 'ES256', x5c: chain })
    .sign(createPrivateKey(readFileSync(join(dir, keyFile))));

const tx = (over: object = {}) => ({
  transactionId: '2000000123',
  originalTransactionId: '2000000123',
  bundleId: 'com.fourtis.thawline',
  productId: 'thawline.gems1000',
  purchaseDate: NOW - 5000,
  signedDate: NOW - 4000,
  type: 'Consumable',
  environment: 'Production',
  appAccountToken: '4f1c8d1e-0000-4000-8000-000000000001',
  ...over,
});

const apple = (allowSandbox = true) =>
  createIapVerifier({
    appleBundleId: 'com.fourtis.thawline',
    appleRootSha256: rootSha,
    allowSandbox,
    googlePackage: '',
    googleServiceAccount: '',
    testMode: false,
    clock: () => NOW,
  });

describe('App Store signed transactions', () => {
  it('accepts a transaction signed by the pinned chain', async () => {
    const v = await apple().verify('apple', 'thawline.gems1000', await sign(tx()));
    expect(v).toMatchObject({
      platform: 'apple',
      txId: '2000000123',
      env: 'production',
      account: '4f1c8d1e-0000-4000-8000-000000000001',
    });
  });

  it('rejects another root, a tampered payload, a leaf without the marker and other apps', async () => {
    const good = await sign(tx());
    expect(() => verifyAppleJws(good, '00'.repeat(32), NOW)).toThrow(/untrusted root/);
    const [h, , s] = good.split('.');
    const forged = `${h}.${Buffer.from(JSON.stringify(tx({ productId: 'thawline.gems4500' }))).toString('base64url')}.${s}`;
    expect(() => verifyAppleJws(forged, rootSha, NOW)).toThrow(/bad signature/);
    const plain = await sign(tx(), noMarkerX5c, 'plain.key');
    expect(() => verifyAppleJws(plain, rootSha, NOW)).toThrow(/App Store certificate/);
    // signed by a key that is not the leaf's
    expect(() =>
      verifyAppleJws(good.split('.').slice(0, 2).join('.') + '.' + 'A'.repeat(86), rootSha, NOW),
    ).toThrow();
    await expect(
      apple().verify('apple', 'thawline.gems1000', await sign(tx({ bundleId: 'com.other' }))),
    ).rejects.toMatchObject({ code: 'receipt_invalid' });
    await expect(apple().verify('apple', 'thawline.gems500', await sign(tx()))).rejects.toThrow(
      /other product/,
    );
    await expect(
      apple().verify('apple', 'thawline.gems1000', await sign(tx({ revocationDate: NOW }))),
    ).rejects.toThrow(/refunded/);
  });

  it('sandbox purchases are accepted only when allowed', async () => {
    const sb = await sign(tx({ environment: 'Sandbox' }));
    expect((await apple(true).verify('apple', 'thawline.gems1000', sb)).env).toBe('sandbox');
    await expect(apple(false).verify('apple', 'thawline.gems1000', sb)).rejects.toThrow(/sandbox/);
  });

  it('reads refund notifications', async () => {
    const info = await sign(tx());
    const note = await sign({
      notificationType: 'REFUND',
      data: { bundleId: 'com.fourtis.thawline', signedTransactionInfo: info },
      signedDate: NOW,
    });
    expect(await apple().appleNotice(note)).toEqual({
      kind: 'refund',
      platform: 'apple',
      txId: '2000000123',
    });
    const other = await sign({
      notificationType: 'CONSUMPTION_REQUEST',
      data: { signedTransactionInfo: info },
      signedDate: NOW,
    });
    expect(await apple().appleNotice(other)).toBeNull();
  });
});

describe('Google Play', () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const sa = JSON.stringify({
    client_email: 'thawline@test.iam.gserviceaccount.com',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  });
  const TOKEN = 'purchase-token-abcdefghijkl';

  const play = (purchase: Record<string, unknown> | number) => {
    const calls: string[] = [];
    const fetchMock = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.startsWith('https://oauth2.googleapis.com/token'))
        return new Response(JSON.stringify({ access_token: 'at', expires_in: 3600 }), { status: 200 });
      if (url.endsWith(':consume') || url.endsWith(':acknowledge'))
        return new Response(null, { status: 204 });
      if (typeof purchase === 'number') return new Response('{}', { status: purchase });
      return new Response(JSON.stringify(purchase), { status: 200 });
    }) as unknown as typeof fetch;
    const v = createIapVerifier({
      appleBundleId: '',
      appleRootSha256: rootSha,
      allowSandbox: false,
      googlePackage: 'com.fourtis.thawline',
      googleServiceAccount: sa,
      testMode: false,
      fetch: fetchMock,
      clock: () => NOW,
    });
    return { v, calls };
  };

  it('looks the token up and finishes the purchase after the grant', async () => {
    const { v, calls } = play({
      purchaseState: 0,
      orderId: 'GPA.1234-5678',
      purchaseTimeMillis: String(NOW - 1000),
      purchaseType: undefined,
      obfuscatedExternalAccountId: 'abc',
    });
    const p = await v.verify('google', 'thawline.gems1000', TOKEN);
    expect(p).toMatchObject({ txId: 'GPA.1234-5678', env: 'production', token: TOKEN, account: 'abc' });
    expect(calls[1]).toBe(
      `GET https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.fourtis.thawline/purchases/products/thawline.gems1000/tokens/${TOKEN}`,
    );
    await v.finish({ platform: 'google', sku: 'thawline.gems1000', token: TOKEN, consumable: true });
    await v.finish({ platform: 'google', sku: 'thawline.starter', token: TOKEN, consumable: false });
    expect(calls.slice(-2).map((c) => c.split(':').at(-1))).toEqual(['consume', 'acknowledge']);
    // one OAuth token for all calls
    expect(calls.filter((c) => c.includes('oauth2')).length).toBe(1);
  });

  it('pending, cancelled, unknown and tester purchases', async () => {
    await expect(play({ purchaseState: 2 }).v.verify('google', 'x', TOKEN)).rejects.toMatchObject({
      code: 'receipt_pending',
    });
    await expect(play({ purchaseState: 1 }).v.verify('google', 'x', TOKEN)).rejects.toMatchObject({
      code: 'receipt_invalid',
    });
    await expect(play(404).v.verify('google', 'x', TOKEN)).rejects.toMatchObject({ code: 'receipt_invalid' });
    await expect(play(500).v.verify('google', 'x', TOKEN)).rejects.toMatchObject({
      code: 'store_unavailable',
    });
    await expect(
      play({ purchaseState: 0, orderId: 'GPA.1', purchaseType: 0 }).v.verify('google', 'x', TOKEN),
    ).rejects.toThrow(/test purchase/);
    await expect(play({}).v.verify('google', 'x', 'short')).rejects.toThrow(/bad purchase token/);
  });
});
