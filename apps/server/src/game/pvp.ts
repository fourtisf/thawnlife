/**
 * M6 PvP on the server: protection (Peace Shield, newbie protection), scouting and raids.
 *
 * A raid never locks two cities. `/raid/send` writes the attacker's march and a `Raid` row and
 * pokes the defender's city at the arrival time. The defender's own transaction (that timer job,
 * or any request of theirs after the arrival) resolves the raid against the troops at home and
 * stores the result on the row; then it pokes the attacker, whose march reads the result the way
 * a rally march reads its rally. Lock order everywhere: City → Raid rows (by id).
 */
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { PVP, pacingFor } from '@thawline/content';
import {
  addWounded,
  cloneTroops,
  countsOf,
  cutTroops,
  defenceBonus,
  defenceReplay,
  newbieUntil,
  protectedUntil,
  raidableStock,
  raidBattle,
  raidBonus,
  raiseShield,
  scoutFresh,
  sendRaidMarch,
  troopCount,
  troopPow,
  worldBonus,
  type BattleReport,
  type HeroId,
  type IncomingRaid,
  type March,
  type MarchWire,
  type PvpSync,
  type RaidResult,
  type RaidSendResultBody,
  type RaidView,
  type ScoutReport,
  type Troops,
  type TypeCounts,
} from '@thawline/shared';
import type { Tx } from '../db';
import { GameError, notFound } from '../errors';
import { sendMail } from './mail';
import { kindLvl, pacing } from './model';
import { slotHome } from './states';
import type { CityAgg, PvpData, RaidRow } from './types';
import { sectorOfSlot, worldCtx, worldOf } from './worldplay';

const json = (v: unknown) => v as Prisma.InputJsonValue;
const marchWire = ({ seed: _s, ...m }: March): MarchWire => m;

export function pvpData(raw: unknown): PvpData {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<PvpData>;
  return { givenUp: !!r.givenUp, scouts: { ...(r.scouts ?? {}) } };
}

export const newbieOf = (a: CityAgg): number => newbieUntil(a.player.createdAt, a.pvp.givenUp, pacing(a));
/** No scouting or raiding this city before this time. */
export const protectedOf = (a: CityAgg): number => protectedUntil(a.city.shieldUntil, newbieOf(a));

/** Watchtower levels standing in the city (prototype `resolveRaid`). */
export const towersOf = (a: CityAgg): number =>
  [...a.buildings.values()].filter((b) => b.kind === 'tower' && b.built).reduce((s, b) => s + b.lvl, 0);

interface Who {
  name: string;
  tag: string | null;
}

const whoOf = (raw: unknown): Who => {
  const r = (raw ?? {}) as Partial<Who>;
  return { name: String(r.name ?? ''), tag: r.tag ?? null };
};

const viewOf = (r: RaidRow): RaidView => ({
  id: r.id,
  status:
    r.status === 'march'
      ? 'march'
      : r.status === 'done'
        ? 'done'
        : r.status === 'shielded'
          ? 'shielded'
          : 'cancelled',
  result: r.status === 'done' ? (r.result as RaidResult) : null,
});

export const incomingOf = (r: RaidRow): IncomingRaid => {
  const w = whoOf(r.attacker);
  return {
    id: r.id,
    from: { id: r.attackerId, name: w.name, tag: w.tag },
    x: r.fromX,
    y: r.fromY,
    t0: r.sentAt.getTime(),
    ta: r.arriveAt.getTime(),
    n: troopCount(r.troops as Troops),
  };
};

// ------------------------------------------------------------------ load and resolve

/**
 * Lock this city's raid rows (before marches settle): the ones its raid marches wait on, and the
 * ones marching on it (resolved by `defendRaids` once its own marches are home).
 */
export async function loadRaids(tx: Tx, a: CityAgg): Promise<void> {
  const w = a.world;
  if (!w) return;
  const mine = w.data.marches.filter((m) => m.k === 'pvp' && m.st === 'out' && m.rid).map((m) => m.rid!);
  const rows = await tx.$queryRaw<RaidRow[]>`
    SELECT * FROM "Raid"
    WHERE id = ANY(${mine}::uuid[]) OR ("defenderId" = ${a.playerId}::uuid AND status = 'march')
    ORDER BY id FOR UPDATE`;
  for (const r of rows) {
    if (r.attackerId === a.playerId && mine.includes(r.id)) a.raids.set(r.id, viewOf(r));
    if (r.defenderId === a.playerId && r.status === 'march') a.defend.push(r);
  }
}

/** Resolve every raid that has reached this city (in arrival order); list the rest as incoming. */
export async function defendRaids(tx: Tx, a: CityAgg, now: number): Promise<void> {
  const w = a.world;
  a.incoming = [];
  if (!w) return;
  for (const r of [...a.defend].sort((x, y) => x.arriveAt.getTime() - y.arriveAt.getTime())) {
    const at = r.arriveAt.getTime();
    if (at > now) {
      a.incoming.push(incomingOf(r));
      continue;
    }
    const from = whoOf(r.attacker);
    if (protectedOf(a) > at) {
      await tx.raid.update({ where: { id: r.id }, data: { status: 'shielded' } });
      a.audits.push({ reason: 'raid.shielded', ref: r.id, delta: { from: r.attackerId } });
    } else await defend(tx, a, r, at, from);
    a.pokes.push({ playerId: r.attackerId, ref: 'raid:' + r.id, at: now });
  }
  a.defend = [];
}

async function defend(tx: Tx, a: CityAgg, r: RaidRow, at: number, from: Who): Promise<void> {
  const w = worldOf(a);
  const A = a.army;
  const C = a.city;
  const towers = towersOf(a);
  const hero = (A.leader ?? null) as HeroId | null;
  const base = worldBonus(worldCtx(a, at), A, w.data, hero);
  const res = raidBattle(
    r.troops as Troops,
    r.bonus as { atk: number; hp: number },
    {
      troops: cloneTroops(A.troops),
      // the Palisade stiffens the defence
      bonus: defenceBonus(base, towers, kindLvl(a, 'palisade')),
      // the Storehouse keeps its share out of reach
      stock: raidableStock({ w: C.wood, c: C.coal, m: C.meat }, kindLvl(a, 'storehouse')),
      towers,
      hero,
      fl: C.furnaceLvl,
    },
    at,
  );
  cutTroops(A.troops, res.lossD);
  const wounded = addWounded(A, infirmaryLv(a), res.lostDef, PVP.raid.woundedDefend);
  C.wood = Math.max(0, C.wood - res.plunder.w);
  C.coal = Math.max(0, C.coal - res.plunder.c);
  C.meat = Math.max(0, C.meat - res.plunder.m);
  await tx.raid.update({ where: { id: r.id }, data: { status: 'done', result: json(res) } });

  const rep: BattleReport = {
    id: `${r.id}:d`,
    kind: 'def',
    at,
    win: !res.win,
    target: { t: 'city', lv: C.furnaceLvl, x: w.home.x, y: w.home.y },
    hero,
    mine: res.def,
    lostMine: res.lostDef,
    wounded,
    enemy: res.att,
    lostEnemy: res.lostAtt,
    minePow: res.defPow,
    enemyPow: res.attPow,
    reward: null,
    replay: defenceReplay(res),
    city: { name: from.name, tag: from.tag },
    pvp: { plunder: res.plunder, towers, lost: res.plunder },
  };
  w.outbox.push({
    mail: {
      cat: 'report',
      title: res.win ? 'mail.report.def.raided.title' : 'mail.report.def.held.title',
      body: 'mail.report.body',
      data: { params: { name: from.name, tag: from.tag ?? '@pvp.noTag' }, report: rep },
    },
    report: rep,
  });
  a.events.push({ type: 'raid.defended', id: r.id, raided: res.win, from, lost: res.plunder });
  a.audits.push({
    reason: 'raid.defend',
    ref: r.id,
    delta: {
      from: r.attackerId,
      seed: r.seed,
      raided: res.win,
      lost: res.plunder,
      lostTroops: countsOf(res.lostDef),
      wounded: countsOf(wounded),
      towers,
    },
  });
}

const infirmaryLv = (a: CityAgg): number => {
  const b = a.buildings.get('infirmary');
  return b && b.built ? b.lvl : 0;
};

// ------------------------------------------------------------------ targets

export interface Target {
  id: string;
  stateId: number;
  slot: number;
  name: string;
  tag: string | null;
  allianceId: string | null;
}

/** The other city for a scout or a raid: same state, not mine, not my alliance, not protected. */
export async function targetOf(tx: Tx, a: CityAgg, playerId: string, now: number): Promise<Target> {
  if (playerId === a.playerId) throw new GameError('cannot_attack_self');
  const w = worldOf(a);
  const t = await tx.city.findUnique({
    where: { playerId },
    select: {
      stateId: true,
      slot: true,
      shieldUntil: true,
      profile: true,
      pvp: true,
      player: {
        select: {
          name: true,
          createdAt: true,
          member: { select: { allianceId: true, alliance: { select: { tag: true } } } },
        },
      },
    },
  });
  if (!t || t.slot === null || t.stateId === null) throw notFound('target_not_found');
  if (t.stateId !== w.state.id) throw new GameError('other_state');
  const allianceId = t.player.member?.allianceId ?? null;
  if (a.ally && allianceId === a.ally.id) throw new GameError('same_alliance');
  const P = pacingFor(t.profile === 'demo' ? 'demo' : 'production');
  const prot = protectedUntil(
    t.shieldUntil.getTime(),
    newbieUntil(t.player.createdAt.getTime(), pvpData(t.pvp).givenUp, P),
  );
  if (prot > now) throw new GameError('target_protected');
  return {
    id: playerId,
    stateId: t.stateId,
    slot: t.slot,
    name: t.player.name,
    tag: t.player.member?.alliance.tag ?? null,
    allianceId,
  };
}

/** My city's tile shows its protection: drop the cached map view around it. */
function dirtyMine(a: CityAgg): void {
  const w = a.world;
  if (w) w.dirtySectors.add(sectorOfSlot(w.state, w.slot));
}

/** Attacking gives up the attacker's own Peace Shield and newbie protection. */
function giveUpProtection(a: CityAgg, now: number): void {
  if (a.city.shieldUntil > now) a.city.shieldUntil = now;
  a.pvp.givenUp = true;
  dirtyMine(a);
}

// ------------------------------------------------------------------ raids

export interface RaidInput {
  playerId: string;
  n: TypeCounts;
  hero: HeroId | null;
}

export async function sendRaid(
  tx: Tx,
  a: CityAgg,
  now: number,
  input: RaidInput,
  seed: number,
): Promise<RaidSendResultBody> {
  const w = worldOf(a);
  const t = await targetOf(tx, a, input.playerId, now);
  const pos = slotHome(w.state, t.slot);
  const rid = randomUUID();
  const ctx = worldCtx(a, now);
  const m = sendRaidMarch(
    ctx,
    a.army,
    w.data,
    {
      rid,
      tid: `city:${t.slot}`,
      x: pos.x,
      y: pos.y,
      who: { name: t.name, tag: t.tag },
      n: input.n,
      hero: input.hero,
    },
    randomUUID(),
    seed,
  );
  const bonus = raidBonus(ctx, a.army, w.data, m.hero);
  // Warcry is spent on the raid it was sent with
  a.army.warcry = false;
  const attacker: Who = { name: a.player.name, tag: a.ally?.tag ?? null };
  const row = await tx.raid.create({
    data: {
      id: rid,
      stateId: w.state.id,
      attackerId: a.playerId,
      defenderId: t.id,
      marchId: m.id,
      troops: json(m.tr),
      hero: m.hero,
      bonus: json(bonus),
      attacker: json(attacker),
      fromX: Math.round(w.home.x),
      fromY: Math.round(w.home.y),
      sentAt: new Date(now),
      arriveAt: new Date(m.ta),
      seed,
    },
  });
  a.raids.set(rid, { id: rid, status: 'march', result: null });
  giveUpProtection(a, now);
  const raid = incomingOf(row as RaidRow);
  a.fanout.push({
    to: [t.id],
    msg: { type: 'raid.incoming', raid },
    push: {
      cat: 'raid',
      key: 'push.raid',
      params: { who: raid.from.tag ? `[${raid.from.tag}] ${raid.from.name}` : raid.from.name },
    },
  });
  a.pokes.push({ playerId: t.id, ref: 'raid:' + rid, at: m.ta });
  a.audits.push({
    reason: 'raid.send',
    ref: rid,
    delta: { seed, to: t.id, march: m.id, tr: countsOf(m.tr), hero: m.hero, ta: m.ta },
  });
  a.events.push({ type: 'march.updated', id: m.id, k: m.k, st: m.st });
  return { march: marchWire(m), raidId: rid };
}

/** A recalled raid on its way: the defender's warning goes away. */
export async function recallRaid(tx: Tx, a: CityAgg, m: March): Promise<void> {
  if (!m.rid) return;
  const r = await tx.raid.updateMany({ where: { id: m.rid, status: 'march' }, data: { status: 'recalled' } });
  if (!r.count) return;
  const row = await tx.raid.findUnique({ where: { id: m.rid }, select: { defenderId: true } });
  if (row) a.fanout.push({ to: [row.defenderId], msg: { type: 'raid.cancelled', id: m.rid } });
  a.audits.push({ reason: 'raid.recall', ref: m.rid, delta: { march: m.id } });
}

/**
 * Account deletion: raids on the way to or from this city end. Attackers' marches waiting on a
 * raid here turn back (their city is poked), defenders lose the warning.
 */
export async function forfeitRaids(tx: Tx, a: CityAgg, now: number): Promise<void> {
  const rows = await tx.raid.findMany({
    where: { OR: [{ attackerId: a.playerId }, { defenderId: a.playerId }], status: 'march' },
    select: { id: true, attackerId: true, defenderId: true },
    orderBy: { id: 'asc' },
  });
  if (!rows.length) return;
  await tx.raid.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { status: 'gone' } });
  for (const r of rows)
    if (r.attackerId === a.playerId)
      a.fanout.push({ to: [r.defenderId], msg: { type: 'raid.cancelled', id: r.id } });
    else a.pokes.push({ playerId: r.attackerId, ref: 'raid:' + r.id, at: now });
}

// ------------------------------------------------------------------ scouting

/** What scouts see of a city (its lazy tick already run, in memory only). */
export function scoutReport(t: CityAgg, tag: string | null, power: number, now: number): ScoutReport {
  const tr = cloneTroops(t.army.troops);
  return {
    id: t.playerId,
    name: t.player.name,
    tag,
    at: now,
    fl: t.city.furnaceLvl,
    power,
    troops: tr,
    armyPow: troopPow(tr),
    stock: raidableStock({ w: t.city.wood, c: t.city.coal, m: t.city.meat }, kindLvl(t, 'storehouse')),
    towers: towersOf(t),
  };
}

/** Pay for the scouts and send both mails (the report to me, a warning to them). */
export async function finishScout(
  tx: Tx,
  a: CityAgg,
  now: number,
  rep: ScoutReport,
): Promise<{ report: ScoutReport; mailId: string }> {
  if (a.city.meat < PVP.scout.meat) throw new GameError('not_enough_resources');
  a.city.meat -= PVP.scout.meat;
  const params = { name: rep.name, tag: rep.tag ?? '@pvp.noTag' };
  const mailId = await sendMail(tx, a.playerId, now, {
    cat: 'report',
    title: 'mail.scout.title',
    body: 'mail.scout.body',
    data: { params, scout: rep },
  });
  a.events.push({ type: 'mail.new', id: mailId, cat: 'report' });
  const by = { name: a.player.name, tag: a.ally?.tag ?? null };
  await sendMail(tx, rep.id, now, {
    cat: 'report',
    title: 'mail.scouted.title',
    body: 'mail.scouted.body',
    data: { params: { name: by.name, tag: by.tag ?? '@pvp.noTag' } },
  });
  a.fanout.push({ to: [rep.id], msg: { type: 'city.scouted', by } });
  for (const [id, at] of Object.entries(a.pvp.scouts)) if (!scoutFresh(at, now)) delete a.pvp.scouts[id];
  a.pvp.scouts[rep.id] = now;
  a.audits.push({
    reason: 'pvp.scout',
    ref: rep.id,
    delta: { m: -PVP.scout.meat, armyPow: rep.armyPow, stock: rep.stock },
  });
  return { report: rep, mailId };
}

// ------------------------------------------------------------------ shield and sync

/** Peace Shield for gems (prototype world map: 120 gems, 2 h), stacking on one already up. */
export function activateShield(a: CityAgg, now: number): number {
  if (a.player.gems < PVP.shield.gems) throw new GameError('not_enough_gems');
  a.player.gems -= PVP.shield.gems;
  const before = a.city.shieldUntil;
  a.city.shieldUntil = raiseShield(before, now, PVP.shield.sec);
  dirtyMine(a);
  a.audits.push({
    reason: 'pvp.shield',
    delta: { g: -PVP.shield.gems, from: before, until: a.city.shieldUntil },
  });
  return a.city.shieldUntil;
}

export function pvpSync(a: CityAgg, now: number): PvpSync {
  const scouts: Record<string, number> = {};
  for (const [id, at] of Object.entries(a.pvp.scouts)) if (scoutFresh(at, now)) scouts[id] = at;
  const nb = newbieOf(a);
  return {
    shieldUntil: a.city.shieldUntil,
    newbieUntil: nb > now ? nb : 0,
    incoming: a.incoming,
    scouts,
  };
}
