import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BUILDER_GEMS,
  FESTIVAL,
  FUND,
  GAME_DATA,
  PASS,
  PRODUCTS,
  SHOP,
  WHEEL,
  storeIdOf,
} from '@thawline/content';
import { bannerHero, hallTheme } from '@thawline/shared';
import { loadConfig } from '../src/config';
import type { IapVerifier } from '../src/iap/verify';
import { googleAccountOf } from '../src/iap/verify';
import { iapFromConfig } from '../src/services';
import { makeApp, T0, type Harness } from './support/harness';

const DAY = 86_400_000;
let h: Harness;
let notices: string[] = [];

/** Test-mode receipts, with refund notices handed in directly (their signature is tested apart). */
const iap = (): IapVerifier => {
  const base = iapFromConfig(loadConfig({ NODE_ENV: 'test', IAP_TEST_MODE: '1' }), () => h.clock.t);
  return {
    // `test:<tx>#<account>`: a proof the store tied to an account (appAccountToken, obfuscated id)
    verify: async (p, sku, receipt) => {
      const [r, account] = receipt.split('#');
      const v = await base.verify(p, sku, r!);
      return account ? { ...v, account } : v;
    },
    finish: async (p) => {
      notices.push(`finish:${p.sku}:${p.consumable}`);
    },
    appleNotice: async (payload) => ({ kind: 'refund', platform: 'apple', txId: JSON.parse(payload).txId }),
  };
};

beforeAll(async () => {
  h = await makeApp({ env: { GOOGLE_RTDN_TOKEN: 'rtdn-secret-123' }, iap: iap() });
});
afterAll(async () => h.close());

const key = () => ({ 'idempotency-key': randomUUID() });
type G = Awaited<ReturnType<Harness['guest']>>;
const buy = (g: G, id: string, tx = 'tx-' + randomUUID(), platform: 'apple' | 'google' = 'apple') =>
  g.post('/iap/validate', { platform, sku: storeIdOf(id as never), receipt: 'test:' + tx });
const setCity = (g: G, data: Record<string, unknown>) =>
  h.db.city.update({ where: { playerId: g.playerId }, data });
type StatsRow = { wood: number; storms: number; [k: string]: unknown };
async function bumpStats(g: G, f: (s: StatsRow) => void) {
  const c = await h.db.city.findUniqueOrThrow({ where: { playerId: g.playerId } });
  const s = c.stats as StatsRow;
  f(s);
  await setCity(g, { stats: s });
}

describe('shop', () => {
  it('lists every product with its store id, VIP and the first top-up gift', async () => {
    const g = await h.guest();
    const s = (await g.get('/shop')).body;
    expect(s.products.map((p: { id: string }) => p.id)).toEqual(PRODUCTS.map((p) => p.id));
    expect(s.products.find((p: { id: string }) => p.id === 'gems1000')).toMatchObject({
      sku: 'thawline.gems1000',
      cents: 499,
      owned: false,
    });
    expect(s.vip).toEqual({ pts: 0, lv: 0, next: 100 });
    expect(s.firstTopUp).toBe(0);
    expect(s.firstTopUpGift).toEqual(SHOP.firstTopUp);
    expect(s.fund).toEqual({ on: false, got: [], furnaceLvl: 1 });
    const live = (await g.get('/me/sync')).body.live;
    expect(live).toMatchObject({ firstTopUp: 0, offer: null, wheelFree: true, passXp: 0, fundClaimable: 0 });
  });
});

describe('purchases', () => {
  it('grants a validated purchase once per store transaction, with VIP points and the gift', async () => {
    const g = await h.guest();
    const gems0 = (await g.get('/me/sync')).body.player.gems;
    const tx = 'tx-' + randomUUID();
    const r = await buy(g, 'gems1000', tx);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.result).toMatchObject({
      product: 'gems1000',
      reward: { g: 1000 },
      vipPts: 499,
      vip: 2,
      firstTopUp: 1,
      replay: false,
    });
    expect(r.body.state.player.gems).toBe(gems0 + 1000);
    expect(r.body.state.live.firstTopUp).toBe(1);
    // a retry (or a restore) replays without granting again
    const again = await buy(g, 'gems1000', tx);
    expect(again.body.result).toMatchObject({ product: 'gems1000', replay: true });
    expect(again.body.state.player.gems).toBe(gems0 + 1000);
    // another account can't use the same transaction
    const other = await h.guest();
    const used = await buy(other, 'gems1000', tx);
    expect([used.status, used.body.error]).toEqual([409, 'receipt_used']);
    // the row, the audit and the analytics event
    const row = await h.db.purchase.findUniqueOrThrow({
      where: { platform_storeTxId: { platform: 'apple', storeTxId: tx } },
    });
    expect(row).toMatchObject({
      playerId: g.playerId,
      productId: 'gems1000',
      env: 'test',
      cents: 499,
      status: 'granted',
    });
    expect(row.finishedAt).not.toBeNull();
    expect(await h.db.auditLog.count({ where: { playerId: g.playerId, reason: 'iap.purchase' } })).toBe(1);
    expect(
      await h.db.analyticsEvent.count({ where: { playerId: g.playerId, name: 'purchase_complete' } }),
    ).toBe(1);
  });

  it('refuses unknown products, bad receipts and receipts tied to another account', async () => {
    const g = await h.guest();
    expect(
      (await g.post('/iap/validate', { platform: 'apple', sku: 'thawline.nope', receipt: 'test:x1' })).body
        .error,
    ).toBe('unknown_product');
    expect(
      (await g.post('/iap/validate', { platform: 'apple', sku: 'thawline.gems500', receipt: 'test:bad id!' }))
        .body.error,
    ).toBe('receipt_invalid');
    // a production server never takes test receipts
    const prod = iapFromConfig(loadConfig({ NODE_ENV: 'test', IAP_TEST_MODE: '0' }));
    await expect(prod.verify('apple', 'thawline.gems500', 'test:abc')).rejects.toMatchObject({
      code: 'receipt_invalid',
    });
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        IAP_TEST_MODE: '1',
        JWT_SECRET: 'x'.repeat(20),
        JWT_REFRESH_SECRET: 'y'.repeat(20),
      }),
    ).toThrow(/IAP_TEST_MODE/);
    expect(googleAccountOf(g.playerId)).toMatch(/^[0-9a-f]{64}$/);
    // a proof the store tied to another account: refused with its own code, so the client keeps
    // the store transaction open for that account (finishing it would lose the purchase)
    const other = await h.guest();
    const apple = await g.post('/iap/validate', {
      platform: 'apple',
      sku: 'thawline.gems500',
      receipt: `test:acct-${randomUUID()}#${other.playerId.toUpperCase()}`,
    });
    expect([apple.status, apple.body.error]).toEqual([409, 'receipt_other_account']);
    const google = await g.post('/iap/validate', {
      platform: 'google',
      sku: 'thawline.gems500',
      receipt: `test:acct-${randomUUID()}#${googleAccountOf(other.playerId)}`,
    });
    expect(google.body.error).toBe('receipt_other_account');
    // tied to this account: granted (Apple sends the UUID in capitals)
    const mine = await g.post('/iap/validate', {
      platform: 'apple',
      sku: 'thawline.gems500',
      receipt: `test:acct-${randomUUID()}#${g.playerId.toUpperCase()}`,
    });
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    const mineG = await g.post('/iap/validate', {
      platform: 'google',
      sku: 'thawline.gems500',
      receipt: `test:acct-${randomUUID()}#${googleAccountOf(g.playerId)}`,
    });
    expect(mineG.status, JSON.stringify(mineG.body)).toBe(200);
  });

  it('switches perks on; owned items bought again become gems', async () => {
    const g = await h.guest();
    const s = await buy(g, 'starter');
    expect(s.body.state.perks.starter).toBe(true);
    expect(s.body.result.reward).toEqual({ w: 2000, c: 1500, g: 1000, s5: 15 });
    const dup = await buy(g, 'starter');
    expect(dup.body.result).toMatchObject({
      duplicateGems: Math.round(399 * SHOP.duplicateGemsPerCent),
      reward: { g: 798 },
    });
    expect((await g.get('/shop')).body.products.find((p: { id: string }) => p.id === 'starter').owned).toBe(
      true,
    );
    const b = await buy(g, 'offer.builder');
    expect(b.body.state.perks.builder2).toBe(true);
    const m = await buy(g, 'monthly');
    expect(m.body.state.perks.monthlyUntil).toBe(h.clock.t + 30 * DAY);
    const m2 = await buy(g, 'monthly');
    expect(m2.body.state.perks.monthlyUntil).toBe(h.clock.t + 60 * DAY);
    const gr = await buy(g, 'growth');
    const hero = bannerHero(h.clock.t, 7 * 24 * 3600);
    expect(gr.body.result.reward).toEqual({ t: 400, sh: { [hero]: 40 } });
    // VIP from every purchase (1 a cent): 399 + 399 + 499 + 499 + 499 + 399
    expect(gr.body.state.player.vipPts).toBe(2694);
  });

  it('the Second Builder for gems: once, then the store product reads as owned', async () => {
    const g = await h.guest();
    await h.db.player.update({ where: { id: g.playerId }, data: { gems: BUILDER_GEMS - 1 } });
    const poor = await g.post('/builder/buy', {}, key());
    expect(poor.body.error).toBe('not_enough_gems');
    await h.db.player.update({ where: { id: g.playerId }, data: { gems: BUILDER_GEMS + 250 } });
    const k = key();
    const r = await g.post('/builder/buy', {}, k);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.state.perks.builder2).toBe(true);
    expect(r.body.state.player.gems).toBe(250);
    // a retry of the same request does not charge again
    const again = await g.post('/builder/buy', {}, k);
    expect(again.status).toBe(200);
    expect(again.body.state.player.gems).toBe(250);
    expect((await g.post('/builder/buy', {}, key())).body.error).toBe('already_owned');
    const shop = (await g.get('/shop')).body;
    expect(shop.products.find((p: { id: string }) => p.id === 'builder').owned).toBe(true);
  });

  it('the first top-up gift: outfit, pet and items, once', async () => {
    const g = await h.guest();
    expect((await g.post('/firsttopup/claim', {}, key())).body.error).toBe('nothing_to_claim');
    await buy(g, 'gems500');
    const k = key();
    const c = await g.post('/firsttopup/claim', {}, k);
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    expect(c.body.result).toEqual({ reward: GAME_DATA.economy.firstTopUp, skin: 'ember', pet: 'hound' });
    expect(c.body.state.army.skins).toContain('ember');
    expect(c.body.state.army.pets.hound).toMatchObject({ lv: 1 });
    expect(c.body.state.live.firstTopUp).toBe(2);
    expect((await g.post('/firsttopup/claim', {}, k)).status).toBe(200);
    expect((await g.post('/firsttopup/claim', {}, key())).body.error).toBe('already_claimed');
  });

  it('refunds take back VIP points, the perk and the gems still there', async () => {
    const g = await h.guest();
    const tx = 'tx-' + randomUUID();
    await buy(g, 'starter', tx);
    const r = await h.call('POST', '/iap/notify/apple', undefined, {
      signedPayload: JSON.stringify({ txId: tx }),
    });
    expect(r.status).toBe(200);
    const s = (await g.get('/me/sync')).body;
    expect(s.perks.starter).toBe(false);
    expect(s.player.vipPts).toBe(0);
    const row = await h.db.purchase.findUniqueOrThrow({
      where: { platform_storeTxId: { platform: 'apple', storeTxId: tx } },
    });
    expect(row.status).toBe('refunded');
    const audit = await h.db.auditLog.findFirstOrThrow({
      where: { playerId: g.playerId, reason: 'iap.refund' },
    });
    expect(audit.delta).toMatchObject({ vipPts: -399, g: -1000 });
    // a second notice changes nothing
    await h.call('POST', '/iap/notify/apple', undefined, { signedPayload: JSON.stringify({ txId: tx }) });
    expect(await h.db.auditLog.count({ where: { playerId: g.playerId, reason: 'iap.refund' } })).toBe(1);
  });

  it('M10: legendary bundles give the outfit (worn) and boosts; a refund takes them back', async () => {
    const g = await h.guest();
    const tx = 'tx-' + randomUUID();
    const r = await buy(g, 'bundle.phoenix', tx);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.result).toMatchObject({
      product: 'bundle.phoenix',
      reward: { g: 1000 },
      skin: 'phoenix',
      boosts: { fury: 5, banner: 2 },
      duplicateGems: 0,
    });
    expect(r.body.state.army.skins).toContain('phoenix');
    expect(r.body.state.army.skin).toBe('phoenix');
    expect(r.body.state.army.items).toMatchObject({ fury: 5, banner: 2 });
    const shop = (await g.get('/shop')).body;
    expect(shop.products.find((p: { id: string }) => p.id === 'bundle.phoenix').owned).toBe(true);
    // the outfit owned: a second bundle comes back as gems
    const dup = await buy(g, 'bundle.phoenix');
    expect(dup.body.result.duplicateGems).toBe(Math.round(999 * SHOP.duplicateGemsPerCent));
    expect(dup.body.result.skin).toBeUndefined();
    // a refund: the outfit goes (back to the default outfit), unused boosts too
    await g.post('/boosts/use', { id: 'fury' }, key());
    await h.call('POST', '/iap/notify/apple', undefined, { signedPayload: JSON.stringify({ txId: tx }) });
    const s = (await g.get('/me/sync')).body;
    expect(s.army.skins).not.toContain('phoenix');
    expect(s.army.skin).toBe('frost');
    expect(s.army.items.fury ?? 0).toBe(0);
    expect(s.army.items.banner ?? 0).toBe(0);
    const audit = await h.db.auditLog.findFirstOrThrow({
      where: { playerId: g.playerId, reason: 'iap.refund' },
    });
    expect(audit.delta).toMatchObject({ skin: 'phoenix', boosts: { fury: 4, banner: 2 } });
  });

  it('M10: the Daily Deal once a day, the War Chest any time', async () => {
    const g = await h.guest();
    const d = await buy(g, 'daily');
    expect(d.body.result).toMatchObject({
      reward: { g: 700, s60: 3 },
      boosts: { horn: 1, ward: 1, fury: 1 },
    });
    expect(d.body.state.army.items).toMatchObject({ horn: 1, ward: 1, fury: 1 });
    expect((await g.get('/shop')).body.products.find((p: { id: string }) => p.id === 'daily').owned).toBe(
      true,
    );
    // a second one today (another device) comes back as gems
    expect((await buy(g, 'daily')).body.result.duplicateGems).toBeGreaterThan(0);
    // tomorrow it sells again (the clock goes back after: later tests read today's Hall theme)
    h.clock.t += DAY;
    try {
      expect((await buy(g, 'daily')).body.result).toMatchObject({ duplicateGems: 0, boosts: { horn: 1 } });
    } finally {
      h.clock.t -= DAY;
    }
    const w1 = await buy(g, 'warchest');
    const w2 = await buy(g, 'warchest');
    expect(w2.body.result.duplicateGems).toBe(0);
    expect(w1.body.result.reward).toEqual({ g: 300 });
    expect(w2.body.state.army.items).toMatchObject({ banner: 2, bulwark: 2, horn: 8, ward: 8 });
  });

  it('M10: the Growth Fund pays furnace milestones once each, with an Idempotency-Key', async () => {
    const g = await h.guest();
    expect((await g.post('/fund/claim', { i: 0 })).body.error).toBe('idempotency_required');
    expect((await g.post('/fund/claim', { i: 0 }, key())).body.error).toBe('fund_locked');
    const b = await buy(g, 'fund');
    expect(b.body.result).toMatchObject({ product: 'fund', reward: {}, duplicateGems: 0 });
    expect(b.body.state.live.fundClaimable).toBe(0);
    await setCity(g, { furnaceLvl: 5 });
    const s = (await g.get('/shop')).body;
    expect(s.fund).toEqual({ on: true, got: [], furnaceLvl: 5 });
    expect(s.products.find((p: { id: string }) => p.id === 'fund').owned).toBe(true);
    expect((await g.get('/me/sync')).body.live.fundClaimable).toBe(2);
    const gems0 = (await g.get('/me/sync')).body.player.gems;
    const k = key();
    const c = await g.post('/fund/claim', { i: 1 }, k);
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    expect(c.body.result).toEqual({
      reward: { g: FUND.milestones[1]!.g },
      view: { on: true, got: [1], furnaceLvl: 5 },
    });
    expect(c.body.state.player.gems).toBe(gems0 + FUND.milestones[1]!.g);
    expect(c.body.state.live.fundClaimable).toBe(1);
    // a retry replays; a second claim is refused; a level not reached waits
    expect((await g.post('/fund/claim', { i: 1 }, k)).body.state.player.gems).toBe(
      gems0 + FUND.milestones[1]!.g,
    );
    expect((await g.post('/fund/claim', { i: 1 }, key())).body.error).toBe('already_claimed');
    expect((await g.post('/fund/claim', { i: 2 }, key())).body.error).toBe('fund_lv_locked');
    expect((await g.post('/fund/claim', { i: 99 }, key())).status).toBe(400);
    const audit = await h.db.auditLog.findFirstOrThrow({
      where: { playerId: g.playerId, reason: 'fund.claim' },
    });
    expect(audit).toMatchObject({ ref: '1' });
    // bought again (a restore on another account's device): gems
    expect((await buy(g, 'fund')).body.result.duplicateGems).toBeGreaterThan(0);
  });

  it('Google: consumed after the grant; voided purchases arrive by Pub/Sub with a shared secret', async () => {
    notices = [];
    const g = await h.guest();
    const tx = 'GPA.' + randomUUID();
    // a Google purchase in test mode has no token to finish
    await buy(g, 'gems500', tx, 'google');
    const data = Buffer.from(
      JSON.stringify({ voidedPurchaseNotification: { orderId: tx, refundType: 1 } }),
    ).toString('base64');
    expect((await h.call('POST', '/iap/notify/google', undefined, { message: { data } })).status).toBe(401);
    expect(
      (await h.call('POST', '/iap/notify/google?token=rtdn-secret-123', undefined, { message: { data } }))
        .status,
    ).toBe(200);
    const row = await h.db.purchase.findUniqueOrThrow({
      where: { platform_storeTxId: { platform: 'google', storeTxId: tx } },
    });
    expect(row.status).toBe('refunded');
  });
});

describe('offers', () => {
  it('shows one offer at a time when the moment is real, then cools down', async () => {
    const g = await h.guest();
    const o = await g.post('/offers/trigger', { trigger: 'not_enough_gems' });
    expect(o.body.result.offer).toEqual({ id: 'gems', until: h.clock.t + 30 * 60_000 });
    expect(o.body.state.live.offer.id).toBe('gems');
    expect((await g.post('/offers/trigger', { trigger: 'expedition_loss' })).body.result.offer).toBeNull();
    // the furnace is burning: no coal offer
    const g2 = await h.guest();
    expect((await g2.post('/offers/trigger', { trigger: 'fire_out' })).body.result.offer).toBeNull();
    await setCity(g2, { fuel: 0 });
    expect((await g2.post('/offers/trigger', { trigger: 'fire_out' })).body.result.offer?.id).toBe('coal');
    expect((await g2.get('/shop')).body.offer.id).toBe('coal');
    expect((await g.post('/offers/trigger', { trigger: 'bogus' })).status).toBe(400);
  });
});

describe('Frost Pass', () => {
  it('earns XP from the season’s counters; premium comes with the purchase', async () => {
    const g = await h.guest();
    const p0 = (await g.get('/pass')).body;
    expect(p0).toMatchObject({ xp: 0, tier: 0, premium: false, xpPerTier: 100 });
    expect(p0.free).toHaveLength(PASS.tiers);
    await bumpStats(g, (s) => (s.storms += 2)); // 240 XP
    const p1 = (await g.get('/pass')).body;
    expect([p1.xp, p1.tier]).toEqual([240, 2]);
    const c = await g.post('/pass/claim', { track: 'free', i: 1 }, key());
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    expect(c.body.result.reward).toEqual(PASS.free[1]);
    expect(c.body.result.view.free[1].claimed).toBe(true);
    expect((await g.post('/pass/claim', { track: 'free', i: 2 }, key())).body.error).toBe('pass_tier_locked');
    expect((await g.post('/pass/claim', { track: 'prem', i: 0 }, key())).body.error).toBe('premium_required');
    expect((await g.post('/pass/claim', { track: 'free', i: 0 })).body.error).toBe('idempotency_required');
    const b = await buy(g, 'pass');
    expect(b.body.state.perks.passPrem).toBe(true);
    expect(b.body.state.live.passClaimable).toBe(3);
    expect((await g.post('/pass/claim', { track: 'prem', i: 0 }, key())).body.result.reward).toEqual(
      PASS.premium[0],
    );
  });
});

describe('Hall of Chiefs', () => {
  it('scores today’s theme from the day’s first visit, pays milestones and ranks the state', async () => {
    expect(hallTheme(T0).id).toBe('provider'); // chop ×2 today
    const g = await h.guest();
    const g2 = await h.guest();
    expect((await g.get('/hall')).body).toMatchObject({ theme: 'provider', points: 0 });
    await bumpStats(g, (s) => (s.wood += 100));
    await bumpStats(g2, (s) => (s.wood += 40));
    expect((await g2.get('/hall')).body.points).toBe(80);
    const v = (await g.get('/hall')).body;
    expect(v.points).toBe(200);
    expect(v.me).toMatchObject({ id: g.playerId, value: 200, me: true });
    const ids = v.top.map((r: { id: string }) => r.id);
    expect(ids.indexOf(g.playerId)).toBeLessThan(ids.indexOf(g2.playerId));
    const c = await g.post('/hall/claim', { i: 0 }, key());
    expect(c.body.result.reward).toEqual(GAME_DATA.hallOfChiefs.milestones[0]!.reward);
    expect((await g.post('/hall/claim', { i: 1 }, key())).body.error).toBe('milestone_locked');
    expect((await g.post('/hall/claim', { i: 0 }, key())).body.error).toBe('already_claimed');
    // tomorrow: a new theme, counted from tomorrow's first visit, milestones open again
    h.clock.t += DAY;
    const t = (await g.get('/hall')).body;
    expect(t).toMatchObject({ theme: hallTheme(h.clock.t).id, points: 0 });
    expect(t.milestones.every((m: { claimed: boolean }) => !m.claimed)).toBe(true);
    h.clock.t -= DAY;
  });
});

describe('Frost Festival', () => {
  it('sells for tokens within the weekly stock; the outfit once', async () => {
    const g = await h.guest();
    await setCity(g, { tokens: 1000 });
    const f = (await g.get('/festival')).body;
    expect(f.items).toHaveLength(FESTIVAL.items.length);
    expect(f.tokens).toBe(1000);
    const sk = await g.post('/festival/buy', { id: 'sk' }, key());
    expect(sk.status, JSON.stringify(sk.body)).toBe(200);
    expect(sk.body.state.army.skins).toContain('aurora');
    expect(sk.body.state.inventory.tokens).toBe(400);
    expect((await g.post('/festival/buy', { id: 'sk' }, key())).body.error).toBe('already_owned');
    const bt = await g.post('/festival/buy', { id: 'bt' }, key());
    expect(bt.body.result.reward).toEqual({ bait: 5 });
    expect(bt.body.result.view.items.find((x: { id: string }) => x.id === 'bt').bought).toBe(1);
    // Sera shards: 2 a week (360 → 200 → 40 tokens)
    expect((await g.post('/festival/buy', { id: 'sh' }, key())).body.result.reward).toEqual({
      sh: { sera: 10 },
    });
    expect((await g.post('/festival/buy', { id: 'sh' }, key())).status).toBe(200);
    expect((await g.post('/festival/buy', { id: 'sh' }, key())).body.error).toBe('sold_out');
    expect((await g.post('/festival/buy', { id: 'al' }, key())).body.error).toBe('not_enough_tokens');
  });
});

describe('Lucky Wheel', () => {
  it('a free spin a day, then 50 gems; the odds are published and the roll is audited', async () => {
    const g = await h.guest();
    const w = (await g.get('/wheel')).body;
    expect(w).toMatchObject({ free: true, cost: WHEEL.cost, paidLeft: WHEEL.paidPerDay });
    expect(w.segments.reduce((s: number, x: { odds: number }) => s + x.odds, 0)).toBeCloseTo(1, 9);
    const s1 = await g.post('/wheel/spin', {}, key());
    expect(s1.status, JSON.stringify(s1.body)).toBe(200);
    expect(s1.body.result.cost).toBe(0);
    expect(s1.body.result.reward).toEqual(WHEEL.segments[s1.body.result.i]!.reward);
    await h.db.player.update({ where: { id: g.playerId }, data: { gems: 10 } });
    expect((await g.post('/wheel/spin', {}, key())).body.error).toBe('not_enough_gems');
    await h.db.player.update({ where: { id: g.playerId }, data: { gems: 60 } });
    const s2 = await g.post('/wheel/spin', {}, key());
    expect(s2.body.result.cost).toBe(50);
    expect(s2.body.state.player.gems).toBe(10 + (s2.body.result.reward.g ?? 0));
    const roll = await h.db.auditLog.findFirstOrThrow({
      where: { playerId: g.playerId, reason: 'wheel.roll' },
      orderBy: { createdAt: 'desc' },
    });
    expect(roll.delta).toMatchObject({ i: s2.body.result.i, cost: 50 });
    expect(s2.body.state.live.wheelFree).toBe(false);
  });
});

describe('push', () => {
  it('respects categories, quiet hours, the daily cap and the collapse window', async () => {
    const g = await h.guest();
    const tok = 'tok-' + randomUUID();
    // UTC 10:00 + 13 h = 23:00 on the device: quiet hours
    const reg = {
      platform: 'ios',
      token: tok,
      tzOffsetMin: 13 * 60,
      locale: 'en',
      off: ['alliance'],
      quiet: true,
    };
    expect((await g.post('/push/register', reg)).body).toEqual({ ok: true });
    const push = h.app.ctx.push;
    const mine = () => h.pushes.sent.filter((x) => x.token === tok);
    expect(await push.notify(g.playerId, 'timers', 'push.timers.build', { what: 'Sawmill', lvl: 2 })).toBe(0);
    expect(await push.notify(g.playerId, 'raid', 'push.raid', { who: 'Bjorn' })).toBe(1);
    // daytime on the device (UTC+2 → 12:00)
    await g.post('/push/register', { ...reg, tzOffsetMin: 120 });
    expect(await push.notify(g.playerId, 'alliance', 'push.alliance', { name: 'x' })).toBe(0);
    expect(await push.notify(g.playerId, 'events', 'push.events', { theme: '@hall.theme.hunt' })).toBe(1);
    expect(mine().at(-1)!.msg.body).toBe('Today: Beast Hunt. Your free Lucky Wheel spin is ready.');
    // the same category again within 15 minutes: collapsed
    expect(await push.notify(g.playerId, 'events', 'push.events', { theme: 'x' })).toBe(0);
    for (let i = 0; i < 8; i++) {
      h.clock.t += 16 * 60_000;
      await push.notify(g.playerId, 'timers', 'push.timers.build', { what: 'Sawmill', lvl: i });
    }
    // raids don't count; 6 a day outside them
    expect(mine().filter((x) => x.msg.category !== 'raid')).toHaveLength(6);
    h.clock.t = T0;
    await g.post('/push/unregister', { token: tok });
    expect(await h.db.pushToken.count({ where: { token: tok } })).toBe(0);
  });

  it("speaks each device's language, names included", async () => {
    const g = await h.guest();
    const [en, id] = ['tok-en-' + randomUUID(), 'tok-id-' + randomUUID()];
    const reg = { platform: 'android', tzOffsetMin: 120, quiet: false, off: [] };
    await g.post('/push/register', { ...reg, token: en, locale: 'en' });
    await g.post('/push/register', { ...reg, token: id, locale: 'id' });
    const push = h.app.ctx.push;
    const last = (tok: string) => h.pushes.sent.filter((x) => x.token === tok).at(-1)!.msg;
    expect(
      await push.notify(g.playerId, 'timers', 'push.timers.build', {
        what: '@data.building.sawmill.name',
        lvl: 3,
      }),
    ).toBe(2);
    expect(last(en)).toMatchObject({ title: 'Construction complete', body: 'Sawmill has reached Lv.3.' });
    expect(last(id)).toMatchObject({ title: 'Pembangunan selesai', body: 'Penggergajian mencapai Lv.3.' });
    // an `@` text that is not a key is shown as it is
    expect(await push.notify(g.playerId, 'events', 'push.events', { theme: '@not.a.key' })).toBe(2);
    expect(last(id).body).toBe('Hari ini: @not.a.key. Putaran gratis Roda Keberuntungan sudah siap.');
    await g.post('/push/unregister', { token: en });
    await g.post('/push/unregister', { token: id });
  });
});

describe('analytics', () => {
  it('stores known client events and drops the rest', async () => {
    const g = await h.guest();
    const r = await g.post('/analytics/batch', {
      events: [
        { name: 'session_start', at: h.clock.t, props: { build: '1.0.0' } },
        { name: 'shop_open', at: h.clock.t - 1000 },
        { name: 'made_up', at: h.clock.t },
        { name: 'screen_view', at: 5, props: { screen: 'hall' } },
      ],
    });
    expect(r.body).toEqual({ accepted: 3, dropped: 1 });
    const rows = await h.db.analyticsEvent.findMany({
      where: { playerId: g.playerId, name: { not: 'day_active' } },
      orderBy: { id: 'asc' },
    });
    expect(rows.map((x) => x.name)).toEqual(['session_start', 'shop_open', 'screen_view']);
    // a device clock years off is replaced by the server's
    expect(rows[2]!.at.getTime()).toBe(h.clock.t);
    expect(
      (
        await g.post('/analytics/batch', {
          events: Array.from({ length: 51 }, () => ({ name: 'error', at: 0 })),
        })
      ).status,
    ).toBe(400);
  });
});
