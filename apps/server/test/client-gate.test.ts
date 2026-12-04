/**
 * M8 minimum client version: builds older than live config's minimum get 426 `update_required`;
 * newer, equal and unlabelled requests pass, and purchases, deletion and health are never gated.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/admin/auth';
import { isOlder, parseClient, parseVersion } from '../src/plugins/client-gate';
import { makeApp, type Harness } from './support/harness';

describe('client header parsing', () => {
  it('reads platform/version and rejects anything else', () => {
    expect(parseClient('ios/1.2.3')).toEqual({ platform: 'ios', version: [1, 2, 3] });
    expect(parseClient(' Android/10.0.12 ')).toEqual({ platform: 'android', version: [10, 0, 12] });
    for (const bad of [
      undefined,
      '',
      'ios',
      'ios/1.2',
      'ios/1.2.3.4',
      'mac/1.0.0',
      'web/v1.0.0',
      ['ios/1.0.0'],
    ])
      expect(parseClient(bad)).toBeNull();
  });

  it('compares versions numerically', () => {
    const v = (s: string) => parseVersion(s)!;
    expect(isOlder(v('1.9.0'), v('1.10.0'))).toBe(true);
    expect(isOlder(v('1.10.0'), v('1.9.9'))).toBe(false);
    expect(isOlder(v('2.0.0'), v('2.0.0'))).toBe(false);
    expect(isOlder(v('2.0.0'), v('2.0.1'))).toBe(true);
    expect(isOlder(v('3.0.0'), v('2.9.9'))).toBe(false);
  });
});

describe('the gate', () => {
  const PASSWORD = 'client gate test password';
  let h: Harness;
  let admin: string;

  beforeAll(async () => {
    h = await makeApp({
      env: { ADMIN_USERS: `ops:${hashPassword(PASSWORD)}`, ADMIN_JWT_SECRET: 'admin-test-secret-0123456789' },
    });
    admin = (await h.call('POST', '/admin/login', undefined, { name: 'ops', password: PASSWORD })).body.token;
  });
  afterAll(async () => {
    await h.db.liveConfig.deleteMany({ where: { key: 'client' } });
    await h.close();
  });

  it('stops older builds of the gated platform only', async () => {
    const g = await h.guest();
    const sync = (client?: string) =>
      h.call('GET', '/me/sync', g.token, undefined, client ? { 'x-client': client } : {});

    // no minimum: everything passes
    expect((await sync('ios/0.0.1')).status).toBe(200);

    const bad = await h.call('PUT', '/admin/config/client', admin, {
      value: { minVersion: { ios: '1.0', android: '', web: '' } },
    });
    expect(bad.status).toBe(400);
    const put = await h.call('PUT', '/admin/config/client', admin, {
      value: { minVersion: { ios: '1.2.0', android: '', web: '' } },
    });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    expect(put.body.values.client.minVersion.ios).toBe('1.2.0');

    const old = await sync('ios/1.1.9');
    expect(old.status).toBe(426);
    expect(old.body.error).toBe('update_required');
    expect((await sync('ios/1.2.0')).status).toBe(200);
    expect((await sync('ios/1.10.0')).status).toBe(200);
    expect((await sync('android/0.1.0')).status).toBe(200);
    expect((await sync()).status).toBe(200);
    expect((await sync('garbage')).status).toBe(200);

    // sign-in is gated too, so an old build learns it at once
    const signIn = await h.call(
      'POST',
      '/auth/guest',
      undefined,
      { deviceId: 'dev-gate-0001' },
      { 'x-client': 'ios/1.0.0' },
    );
    expect(signIn.status).toBe(426);
  });

  it('never gates purchases, deletion, health or the admin API', async () => {
    const g = await h.guest();
    const hdr = { 'x-client': 'ios/0.0.1' };
    await h.call('PUT', '/admin/config/client', admin, {
      value: { minVersion: { ios: '9.0.0', android: '', web: '' } },
    });

    expect((await h.call('GET', '/health', undefined, undefined, hdr)).status).toBe(200);
    expect((await h.call('GET', '/admin/config', admin, undefined, hdr)).status).toBe(200);
    // reaches the purchase route (refused for its body, not for the version)
    const iap = await h.call('POST', '/iap/validate', g.token, {}, hdr);
    expect(iap.status).not.toBe(426);
    const del = await h.call('POST', '/account/delete', g.token, { confirm: 'DELETE' }, hdr);
    expect(del.status).toBe(200);
  });
});
