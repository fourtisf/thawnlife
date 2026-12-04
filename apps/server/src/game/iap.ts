/**
 * Granting and refunding store purchases (M7). A purchase row per store transaction makes the
 * grant idempotent: a retry, a second device or a restore replays the stored result. Refunds
 * (App Store notifications, Play voided purchases) take back what can still be taken: VIP points,
 * the perk, and the gems granted (never below zero); the rest is written to the audit.
 */
import { Prisma } from '@prisma/client';
import { ARMY, SHOP, type BoostId, type ProductDef } from '@thawline/content';
import {
  applyPurchase,
  BOOST_IDS,
  bannerHero,
  grantBoosts,
  passSeasonOf,
  vipLevel,
  type PurchaseResultBody,
} from '@thawline/shared';
import type { Tx } from '../db';
import { GameError } from '../errors';
import type { VerifiedPurchase } from '../iap/verify';
import { perkState, setPerks } from './live';
import { pacing } from './model';
import { grant } from './rewards';
import type { CityAgg } from './types';

const json = (v: unknown) => v as Prisma.InputJsonValue;

export const consumable = (p: ProductDef): boolean => p.kind !== 'once';

/** Grant a verified purchase in the buyer's city transaction (or replay the first grant). */
export async function grantPurchase(
  tx: Tx,
  a: CityAgg,
  now: number,
  p: ProductDef,
  v: VerifiedPurchase,
): Promise<PurchaseResultBody> {
  const prev = await tx.purchase.findUnique({
    where: { platform_storeTxId: { platform: v.platform, storeTxId: v.txId } },
  });
  if (prev) {
    if (prev.playerId !== a.playerId) throw new GameError('receipt_used', 'receipt_used', 409);
    return { ...(prev.result as unknown as PurchaseResultBody), replay: true };
  }
  const o = applyPurchase(p, perkState(a), now, bannerHero(now, pacing(a).bannerRotationSec));
  setPerks(a, o.perks);
  grant(a, o.reward, `iap.${p.id}`, v.txId);
  // M10: a legendary outfit is added and worn; boost items go to the army's bag
  if (o.skin) {
    if (!a.army.skins.includes(o.skin)) a.army.skins.push(o.skin);
    a.army.skin = o.skin;
  }
  grantBoosts(a.army, o.boosts);
  a.player.vipPts += o.vipPts;
  const result: PurchaseResultBody = {
    product: p.id,
    reward: o.reward,
    duplicateGems: o.duplicateGems,
    vipPts: o.vipPts,
    vip: vipLevel(a.player.vipPts),
    firstTopUp: a.meta.firstTopUp,
    replay: false,
    ...(o.skin ? { skin: o.skin } : {}),
    ...(Object.keys(o.boosts).length ? { boosts: o.boosts } : {}),
  };
  await tx.purchase.create({
    data: {
      playerId: a.playerId,
      platform: v.platform,
      storeTxId: v.txId,
      sku: v.sku,
      productId: p.id,
      env: v.env,
      cents: p.cents,
      vipPts: o.vipPts,
      result: json({ ...result, season: p.perk === 'passPrem' ? passSeasonOf(now) : undefined }),
      store: json(v.store),
      token: v.token,
      // Apple transactions are finished on the device; Google's are consumed after the commit
      finishedAt: v.platform === 'google' && v.token ? null : new Date(now),
    },
  });
  a.audits.push({
    reason: 'iap.purchase',
    ref: v.txId,
    delta: {
      product: p.id,
      env: v.env,
      cents: p.cents,
      vipPts: o.vipPts,
      duplicateGems: o.duplicateGems,
      ...(o.skin ? { skin: o.skin } : {}),
      ...(Object.keys(o.boosts).length ? { boosts: o.boosts } : {}),
    },
  });
  await tx.analyticsEvent.create({
    data: {
      playerId: a.playerId,
      name: 'purchase_complete',
      at: new Date(now),
      props: json({ product: p.id, cents: p.cents, env: v.env, platform: v.platform }),
    },
  });
  return result;
}

/** Take back what a refunded purchase gave. Returns false when there was nothing to refund. */
export async function refundPurchase(tx: Tx, a: CityAgg, now: number, purchaseId: string): Promise<boolean> {
  const row = await tx.purchase.findUnique({ where: { id: purchaseId } });
  if (!row || row.status !== 'granted' || row.playerId !== a.playerId) return false;
  const r = row.result as unknown as PurchaseResultBody & { season?: number };
  const vip = Math.min(a.player.vipPts, row.vipPts);
  a.player.vipPts -= vip;
  const g = Math.min(a.player.gems, r.reward.g ?? 0);
  a.player.gems -= g;
  const s = perkState(a);
  if (!r.duplicateGems) {
    if (row.productId === 'starter') s.starter = false;
    if (row.productId === 'builder' || row.productId === 'offer.builder') s.builder2 = false;
    if (row.productId === 'pass' && r.season === passSeasonOf(now)) s.passPrem = false;
    if (row.productId === 'monthly' && s.monthlyUntil !== null)
      s.monthlyUntil = Math.max(now, s.monthlyUntil - SHOP.monthlyDays * 86_400_000);
    // M10: the fund stops paying (milestones already claimed stay claimed)
    if (row.productId === 'fund') s.fund = false;
  }
  setPerks(a, s);
  // M10: the bundle's outfit goes (back to the default outfit if worn) and unused boost items too
  const taken: Partial<Record<BoostId, number>> = {};
  if (r.skin && !r.duplicateGems) {
    a.army.skins = a.army.skins.filter((x) => x !== r.skin);
    if (a.army.skin === r.skin) a.army.skin = ARMY.skins.default;
  }
  for (const id of BOOST_IDS) {
    const n = Math.min(r.boosts?.[id] ?? 0, a.army.items[id] ?? 0);
    if (n <= 0) continue;
    taken[id] = n;
    a.army.items[id] = (a.army.items[id] ?? 0) - n;
    if (!a.army.items[id]) delete a.army.items[id];
  }
  await tx.purchase.update({
    where: { id: row.id },
    data: { status: 'refunded', refundedAt: new Date(now) },
  });
  a.audits.push({
    reason: 'iap.refund',
    ref: row.storeTxId,
    delta: {
      product: row.productId,
      vipPts: -vip,
      g: -g,
      gemsShort: (r.reward.g ?? 0) - g,
      ...(r.skin && !r.duplicateGems ? { skin: r.skin } : {}),
      ...(Object.keys(taken).length ? { boosts: taken } : {}),
    },
  });
  await tx.analyticsEvent.create({
    data: {
      playerId: a.playerId,
      name: 'refund',
      at: new Date(now),
      props: json({ product: row.productId, cents: row.cents, env: row.env, platform: row.platform }),
    },
  });
  return true;
}

export const isUniqueViolation = (e: unknown): boolean =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
