/** Account creation and lookup. */
import { randomInt } from 'node:crypto';
import type { PacingProfile } from '@thawline/content';
import type { Db } from '../db';
import { createCity } from './state';
import { sendMail } from './mail';

export interface Identity {
  deviceId?: string;
  appleSub?: string;
  googleSub?: string;
}

export async function createPlayer(
  db: Db,
  id: Identity,
  profile: PacingProfile,
  now: number,
): Promise<string> {
  return db.$transaction(
    async (tx) => {
      const p = await tx.player.create({
        data: {
          deviceId: id.deviceId ?? null,
          appleSub: id.appleSub ?? null,
          googleSub: id.googleSub ?? null,
          createdAt: new Date(now),
          lastSeenAt: new Date(now),
        },
      });
      await createCity(tx, p.id, randomInt(1, 2 ** 31 - 1), profile, now);
      // the install day counts as active (later days: the first request, in `cityTx`)
      await tx.analyticsEvent.create({ data: { playerId: p.id, name: 'day_active', at: new Date(now) } });
      await sendMail(tx, p.id, now, {
        cat: 'system',
        title: 'mail.welcome.title',
        body: 'mail.welcome.body',
        attachments: { g: 50, w: 100, c: 50 },
        dedupeKey: 'welcome',
      });
      return p.id;
    },
    { timeout: 20_000 },
  );
}
