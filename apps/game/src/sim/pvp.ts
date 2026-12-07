/**
 * PvP in the city sim (M6), local play: the prototype's rivals can be scouted and raided, and they
 * raid the city in turn (prototype `WM.act` scout, `arrive` pvp branch, `updRaids` / `resolveRaid`).
 * Everything runs on the shared rules (`@thawline/shared` pvp module): raids on rivals resolve with
 * `raidRival` (rivals remember the damage and loot, then recover), NPC raids with `npcRaid`, and the
 * Peace Shield stacks with `raiseShield`. Random picks use the city's `rand`.
 *
 * Online the server owns all of it: `City.pvp` is adopted from every sync and nothing here runs.
 */
import { PVP } from '@thawline/content';
import {
  ArmyError,
  addTroops,
  addWounded,
  clamp,
  cloneTroops,
  makeArmy,
  newRivalMemory,
  npcRaid,
  raidableStock,
  npcRaidsOn,
  protectedUntil,
  raidBonus,
  raidRival,
  raidingRivals,
  raiseShield,
  rivalArmy,
  rivalPow,
  rivalRecover,
  rivalRes,
  rivalShield,
  scoutFresh,
  sendRaidMarch,
  troopCount,
  troopPow,
  worldBonus,
  type BattleReport,
  type Bonus,
  type GameEvent,
  type HeroId,
  type IncomingRaid,
  type March,
  type PvpSync,
  type RaidResult,
  type RaidView,
  type Res3,
  type RivalDef,
  type RivalMemory,
  type ScoutResultBody,
  type Troops,
  type TypeCounts,
} from '@thawline/shared';
import { campLv, infirmaryLv } from './army';
import type { City } from './city';
import { addLocalMail, cityPower, ensureLocalWorld, protoMapOf, worldCtx } from './world';

/** A raid on a rival (local play): who, the attack bonus sent with it, and its outcome once there. */
export interface LocalRaid {
  rival: string;
  bonus: Bonus;
  result: RaidResult | null;
  /** The rival's shield was up when the march arrived (it turned back). */
  shielded: boolean;
}

/** Local play's PvP state (saved). */
export interface LocalPvp {
  /** What each rival remembers of my raids (damage and loot taken, both recovering). */
  rivals: Record<string, RivalMemory>;
  /** My raids on rivals by raid id. */
  raids: Record<string, LocalRaid>;
  /** Seconds of play until the next NPC raid sets off (prototype `S.raidT`). */
  raidT: number;
}

/** No shield, no protection, nothing incoming. */
export const noPvp = (): PvpSync => ({ shieldUntil: 0, newbieUntil: 0, incoming: [], scouts: {} });

export function ensureLocalPvp(c: City): LocalPvp {
  c.lpvp ??= { rivals: {}, raids: {}, raidT: c.pacing.npcRaidIntervalSec?.[0] ?? 0 };
  return c.lpvp;
}

/** My city can't be scouted or raided until this time (Peace Shield or newbie protection). */
export const myProtection = (c: City): number => protectedUntil(c.pvp.shieldUntil, c.pvp.newbieUntil);

/** Watchtower levels standing in the city (prototype `resolveRaid`). */
export const towerLevels = (c: City): number =>
  Object.values(c.B).reduce((s, b) => s + (b.kind === 'tower' && b.built ? b.lvl : 0), 0);

export const rivalOf = (c: City, id: string): RivalDef | null =>
  protoMapOf(c.seed).rivals.find((r) => r.id === id) ?? null;

/** What a rival looks like now (a copy of its memory recovers; nothing is saved). */
export function rivalNow(
  c: City,
  r: RivalDef,
  now: number,
): { pow: number; army: Troops; loot: Res3; shield: boolean } {
  const m = c.lpvp?.rivals[r.id];
  const s = m ? rivalRecover({ ...m }, now) : newRivalMemory(now);
  const myPow = cityPower(c);
  return {
    pow: rivalPow(r, myPow, now),
    army: rivalArmy(r, myPow, now, s),
    loot: rivalRes(r, myPow, now, s),
    shield: rivalShield(r, now),
  };
}

/** Scout a rival (prototype `WM.act('scout')`): 30 meat, a report mail, the card shows their army. */
export function scoutRival(c: City, id: string): ScoutResultBody {
  const now = c.now();
  const r = rivalOf(c, id);
  if (!r) throw new ArmyError('target_not_found');
  if (rivalShield(r, now)) throw new ArmyError('target_protected');
  if (c.meat < PVP.scout.meat) throw new ArmyError('not_enough_resources');
  c.meat -= PVP.scout.meat;
  const v = rivalNow(c, r, now);
  const scouts = c.pvp.scouts;
  for (const [k, at] of Object.entries(scouts)) if (!scoutFresh(at, now)) delete scouts[k];
  scouts[r.id] = now;
  const report = {
    id: r.id,
    name: r.name,
    tag: r.tag,
    at: now,
    fl: r.fl,
    power: v.pow,
    troops: v.army,
    armyPow: troopPow(v.army),
    stock: v.loot,
    towers: 0,
  };
  if (!c.lw) ensureLocalWorld(c);
  const mail = addLocalMail(c, {
    cat: 'report',
    title: 'mail.scout.title',
    body: 'mail.scout.body',
    params: { name: r.name, tag: r.tag },
    scene: null,
    attachments: null,
    report: null,
    scout: report,
  });
  return { report, mailId: mail.id };
}

export interface RivalRaidReq {
  id: string;
  n?: TypeCounts;
  hero?: HeroId | null;
}

/**
 * Raid a rival (prototype `openMarch('pvp')`): a `pvp` march that settles with `raidRival` when it
 * arrives. Warcry is spent on it and attacking ends my own Peace Shield (as online).
 */
export function sendRivalRaid(
  c: City,
  req: RivalRaidReq,
  ids: { march: string; raid: string },
  seed: number,
): { march: March; ended: boolean } {
  const now = c.now();
  const r = rivalOf(c, req.id);
  if (!r) throw new ArmyError('target_not_found');
  if (rivalShield(r, now)) throw new ArmyError('target_protected');
  const ctx = worldCtx(c);
  const m = sendRaidMarch(
    ctx,
    c.army,
    c.world,
    {
      rid: ids.raid,
      tid: r.id,
      x: r.x,
      y: r.y,
      who: { name: r.name, tag: r.tag },
      n: req.n,
      hero: req.hero ?? null,
    },
    ids.march,
    seed,
  );
  const bonus = raidBonus(ctx, c.army, c.world, m.hero);
  c.army.warcry = false;
  ensureLocalPvp(c).raids[ids.raid] = { rival: r.id, bonus, result: null, shielded: false };
  const ended = myProtection(c) > now;
  if (c.pvp.shieldUntil > now) c.pvp.shieldUntil = now;
  c.pvp.newbieUntil = 0;
  return { march: m, ended };
}

const cancelled = (id: string): RaidView => ({ id, status: 'cancelled', result: null });

/**
 * The settle's view of a raid on a rival (`WorldCtx.raid`): resolved once, when its march arrives
 * (prototype `arrive`: a rival behind its shield sends the troops home).
 */
export function localRaidView(c: City, rid: string): RaidView | null {
  const R = c.lpvp?.raids[rid];
  if (!R) return null;
  if (R.shielded) return { id: rid, status: 'shielded', result: null };
  if (R.result) return { id: rid, status: 'done', result: R.result };
  const m = c.world.marches.find((x) => x.k === 'pvp' && x.rid === rid);
  const r = rivalOf(c, R.rival);
  if (!m || !r) return cancelled(rid);
  if (rivalShield(r, m.ta)) {
    R.shielded = true;
    return { id: rid, status: 'shielded', result: null };
  }
  const lp = ensureLocalPvp(c);
  const mem = (lp.rivals[r.id] ??= newRivalMemory(m.ta));
  R.result = raidRival(r, mem, cityPower(c), m.tr, R.bonus, Math.max(m.ta, mem.t));
  return { id: rid, status: 'done', result: R.result };
}

/** Forget raids whose march is home (after a settle). */
export function pruneRaids(c: City): void {
  const lp = c.lpvp;
  if (!lp) return;
  const live = new Set(c.world.marches.map((m) => m.rid));
  for (const id of Object.keys(lp.raids)) if (!live.has(id)) delete lp.raids[id];
}

/** Peace Shield for gems (local play): stacks, and an NPC raid on its way turns back (prototype). */
export function raiseLocalShield(c: City): number {
  if (c.gems < PVP.shield.gems) throw new ArmyError('not_enough_gems');
  const now = c.now();
  c.gems -= PVP.shield.gems;
  c.pvp.shieldUntil = raiseShield(c.pvp.shieldUntil, now, PVP.shield.sec);
  const turned = c.pvp.incoming;
  c.pvp.incoming = [];
  for (const r of turned) c.onPvpEvent?.({ type: 'raid.cancelled', id: r.id });
  return c.pvp.shieldUntil;
}

/** The raiders an NPC raid brings (prototype `resolveRaid`; shared `npcRaid` fights with the same). */
const npcArmy = (r: RivalDef, myPow: number, now: number): Troops =>
  makeArmy(
    Math.round(rivalPow(r, myPow, now) * PVP.npcRaid.army),
    r.w,
    clamp(Math.floor(r.f * PVP.rival.tierPerFactor), 0, 3),
  );

/**
 * NPC raids on the city (prototype `updRaids`, local play): once the War Camp stands or the Chief
 * reaches Lv.4, an unshielded rival sets off every 7–12 minutes of play (demo pacing; production
 * pacing has none) with a 45 s warning. Nothing sets off while a shield is up.
 */
export function updRaids(c: City, dt: number): void {
  if (c.serverAuth || !c.lw) return;
  const P = c.pvp;
  const now = c.now();
  if (P.incoming.length) {
    for (const r of [...P.incoming]) if (now >= r.ta) landNpcRaid(c, r);
    return;
  }
  const iv = c.pacing.npcRaidIntervalSec;
  if (!iv || !npcRaidsOn(campLv(c), c.army.chiefLv) || myProtection(c) > now) return;
  const lp = ensureLocalPvp(c);
  lp.raidT -= dt;
  if (lp.raidT > 0) return;
  lp.raidT = iv[0] + c.rand() * (iv[1] - iv[0]);
  const rv = raidingRivals(protoMapOf(c.seed).rivals, now);
  if (!rv.length) return;
  const o = rv[Math.min(rv.length - 1, Math.floor(c.rand() * rv.length))]!;
  const raid: IncomingRaid = {
    id: `npc:${c.lw.seq++}`,
    from: { id: o.id, name: o.name, tag: o.tag },
    x: o.x,
    y: o.y,
    t0: now,
    ta: now + PVP.npcRaid.warnSec * 1000,
    n: troopCount(npcArmy(o, cityPower(c), now)),
  };
  P.incoming = [raid];
  c.onPvpEvent?.({ type: 'raid.incoming', raid });
}

/** An NPC raid lands (prototype `resolveRaid`): the troops at home defend, a report goes to Mail. */
export function landNpcRaid(c: City, raid: IncomingRaid): void {
  c.pvp.incoming = c.pvp.incoming.filter((x) => x.id !== raid.id);
  const r = rivalOf(c, raid.from.id);
  if (!r || !c.lw) return;
  const A = c.army;
  const at = raid.ta;
  const hero = A.leader ?? null;
  const base = worldBonus({ ironLv: c.allyTech().iron, now: at }, A, c.world, hero);
  const towers = towerLevels(c);
  // the Storehouse keeps its share out of reach
  const stock = raidableStock({ w: c.wood, c: c.coal, m: c.meat }, c.kindLvl('storehouse'));
  const res = npcRaid(
    r,
    cityPower(c),
    at,
    cloneTroops(A.troops),
    base,
    towers,
    stock,
    hero,
    c.kindLvl('palisade'),
  );
  addTroops(A.troops, res.lostDef, -1);
  const wounded = addWounded(A, infirmaryLv(c), res.lostDef, PVP.raid.woundedDefend);
  const lost = res.loss ?? { w: 0, c: 0, m: 0 };
  c.wood = Math.max(0, c.wood - lost.w);
  c.coal = Math.max(0, c.coal - lost.c);
  c.meat = Math.max(0, c.meat - lost.m);
  const from = { name: r.name, tag: r.tag };
  const rep: BattleReport = {
    id: `${raid.id}:d`,
    kind: 'def',
    at,
    win: !res.raided,
    target: { t: 'city', lv: c.furnace.lvl, x: c.worldInfo.home.x, y: c.worldInfo.home.y },
    hero,
    mine: res.def,
    lostMine: res.lostDef,
    wounded,
    enemy: res.enemy,
    lostEnemy: res.lostEnemy,
    minePow: troopPow(res.def),
    enemyPow: troopPow(res.enemy),
    reward: null,
    replay: res.replay,
    city: from,
    pvp: { plunder: lost, towers, lost },
  };
  const mail = addLocalMail(c, {
    cat: 'report',
    title: res.raided ? 'mail.report.def.raided.title' : 'mail.report.def.held.title',
    body: 'mail.report.body',
    params: { name: r.name, tag: r.tag },
    scene: null,
    attachments: null,
    report: rep,
  });
  const ev: GameEvent[] = [
    { type: 'raid.defended', id: raid.id, raided: res.raided, from, lost },
    { type: 'report.new', id: rep.id, mailId: mail.id, win: rep.win, replay: rep.replay },
    { type: 'mail.new', id: mail.id, cat: 'report' },
  ];
  c.onWorldEvents?.(ev);
}
