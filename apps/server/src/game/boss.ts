/**
 * The weekly alliance boss, the Ice Wyrm (server side). The shared pool lives on the Alliance row
 * (`boss` JSON, locked with the alliance), each member's attacks and damage in `City.social.boss`.
 * The damage of an attack is computed here from the player's saved lineup, troops and bonuses
 * through the shared battle model; the client never sends a number. Phase rewards are mailed to
 * every member once per phase and week (`boss:<week>:<phase>` mail dedupe key per player).
 */
import type { Prisma } from '@prisma/client';
import {
  armyBonus,
  bannerHero,
  bossAllyOf,
  bossAttack,
  bossMeOf,
  bossPhaseReward,
  bossSummary,
  bossWeekDmg,
  mulberry32,
  sortBossRanking,
  takeBossPhases,
  teamOf,
  worldBonus,
  type ArmyData,
  type BossAttackResultBody,
  type BossRankRow,
  type BossSummary,
  type Bonus,
  type HeroId,
} from '@thawline/shared';
import type { Db, Tx } from '../db';
import { lockAlliance, memberIds, needAlly, systemLine, tell } from './alliance';
import { sendMail } from './mail';
import { pacing } from './model';
import { grant, type Reward } from './rewards';
import type { CityAgg } from './types';
import { worldCtx } from './worldplay';

const json = (v: unknown) => v as Prisma.InputJsonValue;

/** The lineup's troop bonus against the boss: as a world battle, but the Warcry is not spent. */
export function bossBonus(a: CityAgg, team: readonly HeroId[], now: number): Bonus {
  const A: ArmyData = { ...a.army, warcry: false };
  const lead = team[0] ?? null;
  return a.world
    ? worldBonus(worldCtx(a, now), A, a.world.data, lead)
    : armyBonus(A, lead, now, { ironLv: a.ally?.tech.iron ?? 0 });
}

/** The boss as this city sees it (sync payload); null outside an alliance. */
export function bossSync(a: CityAgg, now: number): BossSummary | null {
  if (!a.ally) return null;
  return bossSummary(bossAllyOf(a.ally.boss, now), bossMeOf(a.social.boss), now, a.ally.id);
}

/** Phase rewards as a mail attachment. */
export function phaseMailReward(phase: number, lv: number, now: number, a: CityAgg): Reward {
  const { sh, ...rest } = bossPhaseReward(phase, lv, bannerHero(now, pacing(a).bannerRotationSec));
  return { ...rest, ...(sh ? { sh: sh as Record<string, number> } : {}) };
}

/**
 * One attack with the saved lineup: daily limit, damage from the lineup, the shared pool updated
 * under the alliance lock, the attack reward granted, and broken phases mailed to every member.
 */
export async function attackBoss(
  tx: Tx,
  a: CityAgg,
  now: number,
  seed: number,
): Promise<BossAttackResultBody> {
  const ally = needAlly(a);
  const row = await lockAlliance(tx, ally.id);
  if (!row) throw new Error('alliance_missing');
  const pool = bossAllyOf(row.boss, now);
  const me = bossMeOf(a.social.boss);
  const team = teamOf(a.army);
  const rng = mulberry32(seed);
  const r = bossAttack(pool, me, {
    A: a.army,
    team,
    bonus: bossBonus(a, team, now),
    aid: ally.id,
    now,
    roll: rng(),
    anim: Math.floor(rng() * 2 ** 31),
  });
  const phases = takeBossPhases(pool);
  await tx.alliance.update({ where: { id: ally.id }, data: { boss: json(pool) } });
  ally.boss = pool;
  a.social.boss = me;

  const { sh, ...rest } = r.reward;
  grant(
    a,
    { ...rest, ...(sh ? { sh: sh as Record<string, number> } : {}) },
    'boss.attack',
    `${r.week}:${r.after}`,
  );
  a.audits.push({
    reason: 'boss.damage',
    ref: `${ally.id}:${r.week}`,
    delta: { dmg: r.dmg, phase: r.phase, lv: r.lv, after: r.after, heroPow: r.heroPow, troopDmg: r.troopDmg },
  });

  if (phases.length) {
    const ids = await memberIds(tx, ally.id);
    const others = ids.filter((id) => id !== a.playerId);
    for (const phase of phases) {
      for (const pid of ids) {
        const mailId = await sendMail(tx, pid, now, {
          cat: 'alliance',
          title: 'mail.boss.title',
          body: 'mail.boss.body',
          attachments: phaseMailReward(phase, r.lv, now, a),
          data: { params: { phase, lv: r.lv } },
          dedupeKey: `boss:${r.week}:${phase}`,
        });
        if (pid === a.playerId) a.events.push({ type: 'mail.new', id: mailId, cat: 'alliance' });
        else tell(a, [pid], { type: 'mail.new', id: mailId, cat: 'alliance' });
      }
      const name = a.player.name;
      const down = phase >= 5;
      await systemLine(
        tx,
        a,
        ally.id,
        down ? 'ally.sys.bossDown' : 'ally.sys.bossPhase',
        down ? { name, lv: r.lv } : { name, phase },
        now,
        ids,
      );
    }
    tell(a, others, { type: 'alliance.updated', reason: 'boss' });
  }
  return { ...r, boss: bossSummary(pool, me, now, ally.id) };
}

/** This week's damage ranking of an alliance (members whose record is this week's, for this alliance). */
export async function bossRanking(tx: Tx | Db, allianceId: string, now: number): Promise<BossRankRow[]> {
  const rows = await tx.allianceMember.findMany({
    where: { allianceId },
    select: { playerId: true, player: { select: { name: true, city: { select: { social: true } } } } },
  });
  const out: BossRankRow[] = [];
  for (const m of rows) {
    const raw = (m.player.city?.social as { boss?: unknown } | null)?.boss;
    const wk = bossWeekDmg(bossMeOf(raw), now, allianceId);
    out.push({ id: m.playerId, name: m.player.name, dmg: wk.dmg, hits: wk.hits, best: wk.wbest });
  }
  return sortBossRanking(out);
}

/** The boss block of `GET /alliance/me`: my view of the pool and this week's ranking. */
export async function bossBoard(
  tx: Tx | Db,
  allianceId: string,
  playerId: string,
  now: number,
): Promise<{ summary: BossSummary; ranking: BossRankRow[] }> {
  const [row, ranking, city] = await Promise.all([
    tx.alliance.findUnique({ where: { id: allianceId }, select: { boss: true } }),
    bossRanking(tx, allianceId, now),
    tx.city.findUnique({ where: { playerId }, select: { social: true } }),
  ]);
  const me = bossMeOf((city?.social as { boss?: unknown } | null)?.boss);
  return { summary: bossSummary(bossAllyOf(row?.boss ?? null, now), me, now, allianceId), ranking };
}
