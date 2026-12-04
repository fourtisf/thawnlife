/**
 * Shop and purchases (M7): the catalog, store receipt validation, the first top-up gift and
 * triggered offers. Store notifications (refunds) arrive on unauthenticated routes that verify
 * the store's own signature (Apple) or a shared secret (Google Pub/Sub push).
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { OFFER_TRIGGERS, productOfStoreId, type OfferTrigger } from '@thawline/content';
import {
  claimFirstTopUp,
  claimFund,
  PET_IDS,
  triggerOffer,
  type ClaimResultBody,
  type FirstTopUpResultBody,
  type FundBody,
  type OfferResultBody,
  type PurchaseResultBody,
  type ShopBody,
} from '@thawline/shared';
import type { AppContext } from '../context';
import { badRequest, GameError } from '../errors';
import { busyBuilders, maxBuilders } from '../game/actions';
import { consumable, grantPurchase, isUniqueViolation, refundPurchase } from '../game/iap';
import { fundBody, perkState, setPerks, shopBody } from '../game/live';
import { pacing } from '../game/model';
import { grant } from '../game/rewards';
import { withCity } from '../game/service';
import type { CityAgg } from '../game/types';
import { googleAccountOf, type StoreNotice } from '../iap/verify';
import { cityIntent, idempotent, readCity } from './helpers';

/** Moments the server can check before showing their offer (the others are only paced). */
function plausible(a: CityAgg, now: number, trigger: OfferTrigger): boolean {
  switch (trigger) {
    case 'fire_out':
      return a.city.fuel <= 0;
    case 'storm_start':
      return !!a.bliz.active && a.bliz.active.endAt > now;
    case 'builders_busy':
      return busyBuilders(a) >= maxBuilders(a);
    default:
      return true;
  }
}

export async function shopRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  /** Finish Google purchases after the grant committed (the worker retries what fails here). */
  const finish = async (platform: string, txId: string) => {
    const row = await ctx.db.purchase.findUnique({
      where: { platform_storeTxId: { platform, storeTxId: txId } },
    });
    if (!row || row.finishedAt || !row.token) return;
    const p = productOfStoreId(row.sku);
    try {
      await ctx.iap.finish({
        platform: 'google',
        sku: row.sku,
        token: row.token,
        consumable: !p || consumable(p),
      });
      await ctx.db.purchase.update({ where: { id: row.id }, data: { finishedAt: new Date(ctx.clock()) } });
    } catch (e) {
      app.log.warn({ err: (e as Error).message, txId }, 'google purchase not finished yet');
    }
  };

  /** A store refund: find the purchase and take back what it gave, in the buyer's city. */
  const refund = async (n: StoreNotice) => {
    const row = await ctx.db.purchase.findUnique({
      where: { platform_storeTxId: { platform: n.platform, storeTxId: n.txId } },
    });
    if (!row || row.status !== 'granted') return;
    await withCity(ctx.db, row.playerId, ctx.clock, (a, now, tx) => refundPurchase(tx, a, now, row.id));
  };

  await app.register(async (pub) => {
    /** App Store Server Notifications v2 (signed by Apple). */
    pub.post('/iap/notify/apple', async (req, reply) => {
      const b = z.object({ signedPayload: z.string().max(100_000) }).parse(req.body ?? {});
      const n = await ctx.iap.appleNotice(b.signedPayload);
      if (n) await refund(n);
      return reply.status(200).send({ ok: true });
    });

    /** Google Play real-time developer notifications (Pub/Sub push with `?token=`). */
    pub.post('/iap/notify/google', async (req, reply) => {
      const q = z.object({ token: z.string().default('') }).parse(req.query ?? {});
      if (!ctx.config.GOOGLE_RTDN_TOKEN || q.token !== ctx.config.GOOGLE_RTDN_TOKEN)
        return reply.status(401).send({ error: 'unauthorized' });
      const b = z.object({ message: z.object({ data: z.string().max(100_000) }) }).parse(req.body ?? {});
      let msg: { voidedPurchaseNotification?: { orderId?: string } } = {};
      try {
        msg = JSON.parse(Buffer.from(b.message.data, 'base64').toString('utf8'));
      } catch {
        /* not JSON: acknowledge and drop */
      }
      const orderId = msg.voidedPurchaseNotification?.orderId;
      if (orderId) await refund({ kind: 'refund', platform: 'google', txId: orderId });
      return reply.status(200).send({ ok: true });
    });
  });

  await app.register(async (auth) => {
    auth.addHook('preHandler', app.authenticate);

    auth.get(
      '/shop',
      async (req): Promise<ShopBody> => (await readCity(ctx, req, (a, now) => shopBody(a, now))).out,
    );

    /**
     * A store purchase to grant. Validated with the store first; granted once per store
     * transaction (a replay answers with the first grant and `replay: true`).
     */
    auth.post('/iap/validate', async (req) => {
      const b = z
        .object({
          platform: z.enum(['apple', 'google']),
          sku: z.string().max(100),
          receipt: z.string().min(1).max(20_000),
        })
        .parse(req.body ?? {});
      const p = productOfStoreId(b.sku);
      if (!p) throw badRequest('unknown_product');
      const v = await ctx.iap.verify(b.platform, b.sku, b.receipt);
      const mine = b.platform === 'apple' ? req.playerId : googleAccountOf(req.playerId);
      // bought while another account was signed in on the device: not this player's, but not lost
      // either (the client leaves the store transaction open for that account)
      if (v.account && v.account.toLowerCase() !== mine)
        throw new GameError('receipt_other_account', 'receipt_other_account', 409);
      let res;
      try {
        res = await cityIntent(ctx, req, (a, now, tx): Promise<PurchaseResultBody> =>
          grantPurchase(tx, a, now, p, v),
        );
      } catch (e) {
        // the same transaction granted at the same moment to another account
        if (isUniqueViolation(e)) throw new GameError('receipt_used', 'receipt_used', 409);
        throw e;
      }
      if (v.platform === 'google') await finish('google', v.txId);
      return res;
    });

    /** The first top-up gift: items, the Ember Lord outfit and the Ember Hound. */
    auth.post('/firsttopup/claim', async (req) =>
      cityIntent(ctx, req, (a, _now, tx) =>
        idempotent(tx, req, 'firsttopup/claim', (): FirstTopUpResultBody => {
          const s = perkState(a);
          const g = claimFirstTopUp(s);
          setPerks(a, s);
          grant(a, g.reward, 'firsttopup', '');
          if (!a.army.skins.includes(g.skin as never)) a.army.skins.push(g.skin as never);
          const pet = PET_IDS.find((x) => x === g.pet);
          if (pet && !a.army.pets[pet]) a.army.pets[pet] = { lv: 1, readyAt: 0 };
          a.audits.push({ reason: 'firsttopup.gift', delta: { skin: g.skin, pet: g.pet } });
          return g;
        }),
      ),
    );

    /** Growth Fund (M10): one milestone's gems, once the fund is bought and the furnace is there. */
    auth.post('/fund/claim', async (req) => {
      const b = z.object({ i: z.number().int().min(0).max(99) }).parse(req.body ?? {});
      const key = req.headers['idempotency-key'];
      if (typeof key !== 'string' || !key) throw badRequest('idempotency_required');
      return cityIntent(ctx, req, (a, _now, tx) =>
        idempotent(tx, req, 'fund/claim', (): ClaimResultBody<FundBody> => {
          const reward = claimFund(a.live, a.city.furnaceLvl, b.i);
          grant(a, reward, 'fund.claim', String(b.i));
          return { reward, view: fundBody(a) };
        }),
      );
    });

    /** A moment that may show an offer (the server checks it and paces offers). */
    auth.post('/offers/trigger', async (req) => {
      const b = z
        .object({ trigger: z.enum(Object.keys(OFFER_TRIGGERS) as [OfferTrigger, ...OfferTrigger[]]) })
        .parse(req.body ?? {});
      const on = (await ctx.live.get()).offers.enabled;
      return cityIntent(ctx, req, (a, now): OfferResultBody => {
        if (!on || !plausible(a, now, b.trigger)) return { offer: null };
        const offer = triggerOffer(a.live, now, b.trigger, pacing(a), { builder2: a.meta.builder2 });
        if (offer) a.audits.push({ reason: 'offer.shown', ref: offer.id, delta: { trigger: b.trigger } });
        return { offer };
      });
    });
  });
}
