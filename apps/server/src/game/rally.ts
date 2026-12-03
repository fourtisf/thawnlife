/**
 * Titan rallies (M5). A member starts a rally on the state's Ice Titan; others join while it
 * gathers (`pacing.rallyGatherSec`); everyone's troops reach the titan together at the leader's
 * travel time. The battle is computed once, by whichever member's transaction reaches the arrival
 * first (lazy tick or march job), under the `Rally` row lock and then the titan's object lock.
 * Every member's city then applies the stored `RallyResult` to its own march (shared
 * `settleWorld`): its share of the losses, the report mail and the reward on the way home.
 */
import { randomUUID } from 'node:crypto';
import type { Prisma, Rally } from '@prisma/client';
import { ALLIANCE } from '@thawline/content';
import {
  AllianceError,
  cloneTroops,
  countsOf,
  joinRallyMarch,
  leaveRallyMarch,
  rallyBattle,
  ralliesLeft,
  titanMaxHp,
  travelFromHome,
  troopPow,
  worldBonus,
  type Bonus,
  type HeroId,
  type March,
  type MarchWire,
  type RallyResult,
  type RallyResultBody,
  type RallyView,
  type RallyWire,
  type Troops,
  type TypeCounts,
} from '@thawline/shared';
import type { Tx } from '../db';
import { grantGifts, lockAlliance, memberIds, needAlly, systemLine, tell } from './alliance';
import { pacing } from './model';
import { rallyDay } from './social';
import type { CityAgg } from './types';
import { useObjects, worldCtx, worldOf } from './worldplay';

const fail = (code: string): never => {
  throw new AllianceError(code);
};
const json = (v: unknown) => v as Prisma.InputJsonValue;

/** A rally member as stored in `Rally.members` (leader first). */
interface RallyMember {
  pid: string;
  name: string;
  marchId: string;
  tr: Troops;
  power: number;
}

const membersOf = (r: Rally): RallyMember[] => (r.members ?? []) as unknown as RallyMember[];
const resultOf = (r: Rally): RallyResult | null => (r.result ?? null) as unknown as RallyResult | null;
const marchWire = ({ seed: _s, ...m }: March): MarchWire => m;

/** `gather` turns into `march` when the gather ends (the row changes only when it resolves). */
const statusOf = (r: Rally, now: number): RallyWire['status'] =>
  r.status === 'gather' && now >= r.gatherEndsAt.getTime() ? 'march' : (r.status as RallyWire['status']);

export function rallyWire(r: Rally, now: number): RallyWire {
  const ms = membersOf(r);
  const res = resultOf(r);
  return {
    id: r.id,
    leaderId: r.leaderId,
    leaderName: ms.find((m) => m.pid === r.leaderId)?.name ?? '',
    tid: r.tid,
    x: r.x,
    y: r.y,
    titanLv: r.titanLv,
    startAt: r.startAt.getTime(),
    gatherEndsAt: r.gatherEndsAt.getTime(),
    arriveAt: r.arriveAt.getTime(),
    status: statusOf(r, now),
    members: ms.map((m) => ({ id: m.pid, name: m.name, power: m.power })),
    result: res
      ? { dmg: res.dmg, tier: res.tier, kill: res.kill, hpLeft: res.hpLeft, maxHp: res.maxHp }
      : null,
  };
}

/** Rallies the ALLIANCE screen lists: running ones and those resolved in the last 10 minutes. */
export async function ralliesWire(tx: Tx, allianceId: string, now: number): Promise<RallyWire[]> {
  const rows = await tx.rally.findMany({
    where: {
      allianceId,
      OR: [
        { status: { in: ['gather', 'march'] } },
        { status: 'done', arriveAt: { gt: new Date(now - 10 * 60_000) } },
      ],
    },
    orderBy: { startAt: 'desc' },
    take: 10,
  });
  return rows.map((r) => rallyWire(r, now));
}

async function lockRally(tx: Tx, id: string): Promise<Rally | null> {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Rally" WHERE id = ${id}::uuid FOR UPDATE`;
  return rows.length ? tx.rally.findUnique({ where: { id } }) : null;
}

function checkLimit(a: CityAgg, now: number): void {
  if (ralliesLeft(pacing(a), rallyDay(a.social, now), now) === 0) fail('rally_limit');
}

export interface RallyInput {
  n: TypeCounts;
  hero?: HeroId | null;
}

/** Start a rally on the state's Ice Titan (prototype `sendMarch('rally')`). */
export async function startRally(
  tx: Tx,
  a: CityAgg,
  now: number,
  b: RallyInput & { tid: string },
  seed: number,
): Promise<RallyResultBody> {
  const ally = needAlly(a);
  if (!/\.titan$/.test(b.tid)) fail('not_titan');
  checkLimit(a, now);
  if (!(await lockAlliance(tx, ally.id))) fail('alliance_gone');
  const open = await tx.rally.findFirst({
    where: { allianceId: ally.id, tid: b.tid, status: 'gather', gatherEndsAt: { gt: new Date(now) } },
    select: { id: true },
  });
  if (open) fail('rally_exists');
  const o = (await useObjects(tx, a, [b.tid])).get(b.tid);
  if (!o || o.k !== 'titan') return fail('not_titan');
  const w = worldOf(a);
  const ctx = worldCtx(a, now);
  const tg = now + pacing(a).rallyGatherSec * 1000;
  const ta = tg + travelFromHome(ctx, a.army, w.data, o.x, o.y);
  const rid = randomUUID();
  const m = joinRallyMarch(
    ctx,
    a.army,
    w.data,
    { rid, tid: o.id, x: o.x, y: o.y, tg, ta, n: b.n, hero: b.hero ?? null },
    randomUUID(),
    seed,
  );
  // the leader's bonus (hero, artifacts, Iron Discipline, a War Cry) leads the whole rally
  const bonus: Bonus = worldBonus(ctx, a.army, w.data, m.hero);
  a.army.warcry = false;
  a.social.rallyN += 1;
  const member: RallyMember = {
    pid: a.playerId,
    name: a.player.name,
    marchId: m.id,
    tr: cloneTroops(m.tr),
    power: Math.round(troopPow(m.tr)),
  };
  const row = await tx.rally.create({
    data: {
      id: rid,
      allianceId: ally.id,
      stateId: w.state.id,
      leaderId: a.playerId,
      tid: o.id,
      x: Math.round(o.x),
      y: Math.round(o.y),
      titanLv: o.lv,
      startAt: new Date(now),
      gatherEndsAt: new Date(tg),
      arriveAt: new Date(ta),
      status: 'gather',
      bonus: json(bonus),
      members: json([member]),
    },
  });
  a.rallies.set(rid, { id: rid, status: 'gather', result: null });
  a.audits.push({
    reason: 'rally.start',
    ref: rid,
    delta: { seed, tid: o.id, march: m.id, tr: countsOf(m.tr), hero: m.hero },
  });
  a.events.push({ type: 'march.updated', id: m.id, k: m.k, st: m.st });
  const to = await memberIds(tx, ally.id);
  await systemLine(tx, a, ally.id, 'ally.sys.rally', { name: a.player.name, lv: o.lv, id: rid }, now, to);
  const wire = rallyWire(row, now);
  tell(
    a,
    to.filter((x) => x !== a.playerId),
    { type: 'rally.updated', rally: wire },
    { cat: 'alliance', key: 'push.alliance', params: { name: a.player.name } },
  );
  return { rally: wire, march: marchWire(m) };
}

/** Join a rally of my alliance while it gathers. */
export async function joinRally(
  tx: Tx,
  a: CityAgg,
  now: number,
  b: RallyInput & { id: string },
  seed: number,
): Promise<RallyResultBody> {
  const ally = needAlly(a);
  const r = await lockRally(tx, b.id);
  if (!r || r.allianceId !== ally.id) return fail('rally_gone');
  if (r.status !== 'gather' || now >= r.gatherEndsAt.getTime()) fail('rally_closed');
  checkLimit(a, now);
  const w = worldOf(a);
  const m = joinRallyMarch(
    worldCtx(a, now),
    a.army,
    w.data,
    {
      rid: r.id,
      tid: r.tid,
      x: r.x,
      y: r.y,
      tg: r.gatherEndsAt.getTime(),
      ta: r.arriveAt.getTime(),
      n: b.n,
      hero: b.hero ?? null,
    },
    randomUUID(),
    seed,
  );
  a.social.rallyN += 1;
  const members = [
    ...membersOf(r),
    {
      pid: a.playerId,
      name: a.player.name,
      marchId: m.id,
      tr: cloneTroops(m.tr),
      power: Math.round(troopPow(m.tr)),
    },
  ];
  const row = await tx.rally.update({ where: { id: r.id }, data: { members: json(members) } });
  a.rallies.set(r.id, { id: r.id, status: 'gather', result: null });
  a.audits.push({
    reason: 'rally.join',
    ref: r.id,
    delta: { seed, march: m.id, tr: countsOf(m.tr), hero: m.hero },
  });
  a.events.push({ type: 'march.updated', id: m.id, k: m.k, st: m.st });
  const wire = rallyWire(row, now);
  tell(
    a,
    (await memberIds(tx, ally.id)).filter((x) => x !== a.playerId),
    { type: 'rally.updated', rally: wire },
  );
  return { rally: wire, march: marchWire(m) };
}

/**
 * Recall of a rally march while it gathers: the troops come home; the leader's recall cancels the
 * rally for everyone (prototype: recalling during a rally cancels it).
 */
export async function leaveRally(tx: Tx, a: CityAgg, now: number, m: March): Promise<March> {
  if (m.st !== 'rally' || !m.rid) return fail('rally_marching');
  const r = await lockRally(tx, m.rid);
  if (r && r.status === 'gather') {
    const ms = membersOf(r);
    let row: Rally;
    if (r.leaderId === a.playerId) {
      row = await tx.rally.update({ where: { id: r.id }, data: { status: 'cancelled' } });
      for (const x of ms)
        if (x.pid !== a.playerId) a.pokes.push({ playerId: x.pid, ref: 'm:' + x.marchId, at: now });
    } else {
      row = await tx.rally.update({
        where: { id: r.id },
        data: { members: json(ms.filter((x) => x.pid !== a.playerId)) },
      });
    }
    tell(
      a,
      (await memberIds(tx, r.allianceId)).filter((x) => x !== a.playerId),
      { type: 'rally.updated', rally: rallyWire(row, now) },
    );
    // leaving the same day gives the rally back
    if (a.social.rallyDay === new Date(now).toISOString().slice(0, 10))
      a.social.rallyN = Math.max(0, a.social.rallyN - 1);
  }
  const w = worldOf(a);
  leaveRallyMarch(a.army, w.data, m.id);
  a.rallies.delete(m.rid);
  a.audits.push({ reason: 'rally.leave', ref: m.rid, delta: { march: m.id, tr: countsOf(m.tr) } });
  a.events.push({ type: 'march.done', id: m.id, k: m.k, res: null, art: null });
  return m;
}

/** Fight the titan with every member's troops and store the shared result. */
async function resolveRally(tx: Tx, a: CityAgg, r: Rally, now: number): Promise<Rally> {
  const ms = membersOf(r);
  if (!ms.length) return tx.rally.update({ where: { id: r.id }, data: { status: 'cancelled' } });
  const o = (await useObjects(tx, a, [r.tid])).get(r.tid);
  const lv = o?.lv ?? r.titanLv;
  const at = r.arriveAt.getTime();
  const { result, titan } = rallyBattle(
    ms.map((m) => m.tr),
    r.bonus as unknown as Bonus,
    { lv, hp: o?.hp ?? titanMaxHp(lv) },
    at,
  );
  if (o) {
    // a kill brings the next titan level at full HP (prototype); flushWorld saves the object
    o.lv = titan.lv;
    o.hp = titan.hp;
  }
  const row = await tx.rally.update({
    where: { id: r.id },
    data: { status: 'done', result: json(result) },
  });
  const to = await memberIds(tx, r.allianceId);
  if (to.length) {
    await systemLine(
      tx,
      a,
      r.allianceId,
      'ally.sys.rallyDone',
      { dmg: result.dmg, tier: result.tier },
      now,
      to,
    );
    if (result.kill) {
      await systemLine(tx, a, r.allianceId, 'ally.sys.titanDown', { lv: result.titanLv }, now, to);
      const leader = ms.find((m) => m.pid === r.leaderId)?.name ?? '';
      await grantGifts(tx, a, to, leader, 'titan', now, ALLIANCE.rally.killGifts);
    }
    tell(a, to, { type: 'rally.updated', rally: rallyWire(row, now) });
  }
  // the other members' marches settle on their own city's next tick; wake them now
  for (const m of ms)
    if (m.pid !== a.playerId) a.pokes.push({ playerId: m.pid, ref: 'm:' + m.marchId, at: now });
  return row;
}

/**
 * Before marches settle: what this city's rally marches need to know (resolving any rally that has
 * arrived). A rally that is gone, cancelled or no longer lists this player reads as cancelled.
 */
export async function loadRallies(tx: Tx, a: CityAgg, now: number): Promise<void> {
  const w = a.world;
  if (!w) return;
  const rids = [
    ...new Set(w.data.marches.filter((m) => m.k === 'rally' && m.st !== 'back' && m.rid).map((m) => m.rid!)),
  ].sort();
  for (const rid of rids) {
    let r = await tx.rally.findUnique({ where: { id: rid } });
    if (r && (r.status === 'gather' || r.status === 'march') && now >= r.arriveAt.getTime()) {
      r = await lockRally(tx, rid);
      if (r && (r.status === 'gather' || r.status === 'march')) r = await resolveRally(tx, a, r, now);
    }
    const mine = !!r && membersOf(r).some((m) => m.pid === a.playerId);
    const view: RallyView =
      !r || !mine || r.status === 'cancelled'
        ? { id: rid, status: 'cancelled', result: null }
        : { id: rid, status: statusOf(r, now), result: resultOf(r) };
    a.rallies.set(rid, view);
  }
}
