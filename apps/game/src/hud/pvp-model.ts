/**
 * Pure view-models for PvP (M6): the world map cards of my city, other cities and the prototype's
 * rivals, the incoming-raid warning, scout reports, the Rankings screen and the arena tab.
 * Online every number comes from the server (tiles, sync, `/rank`, `/arena`); local play derives
 * rivals from the shared rules. No DOM, unit-tested headless.
 */
import { PVP, t, type RankBoard, type RankReward } from '@thawline/content';
import {
  armyPower,
  protectedUntil,
  scoutFresh,
  threat,
  troopCount,
  type ArenaBody,
  type ArenaOppWire,
  type CityTile,
  type IncomingRaid,
  type PvpSync,
  type RankBody,
  type RankRow,
  type RivalDef,
  type ScoutReport,
  type Troops,
  type WireReward,
} from '@thawline/shared';
import type { City } from '../sim/city';
import { rivalNow } from '../sim/pvp';
import { fmtN, fmtT } from './format';
import type { CardAction, CardView } from './world-model';

// ------------------------------------------------------------------ names

/** "[TAG] Name", or the bare name without an alliance. */
export const whoName = (w: { name: string; tag: string | null }): string =>
  w.tag ? t('pvp.target', { tag: w.tag, name: w.name }) : w.name;

// ------------------------------------------------------------------ my protection and raids

/** The soonest raid on its way to my city, if any. */
export const nextRaid = (p: PvpSync): IncomingRaid | null =>
  p.incoming.reduce<IncomingRaid | null>((a, r) => (!a || r.ta < a.ta ? r : a), null);

export interface HomePvpView {
  status: { text: string; cls: 'good' | 'bad' };
  /** A raid on its way, or the reminder that attacking ends protection. */
  tip: string | null;
  protectedNow: boolean;
}

/** My city's card: shield / newbie protection / none, and the raid on its way (prototype `WM.card`). */
export function homePvp(p: PvpSync, now: number): HomePvpView {
  const shield = p.shieldUntil > now;
  const newbie = p.newbieUntil > now;
  const until = protectedUntil(p.shieldUntil, p.newbieUntil);
  const status = shield
    ? { text: t('pvp.home.shield', { t: fmtT((p.shieldUntil - now) / 1000) }), cls: 'good' as const }
    : newbie
      ? { text: t('pvp.home.newbie', { t: fmtT((p.newbieUntil - now) / 1000) }), cls: 'good' as const }
      : { text: t('pvp.home.noShield'), cls: 'bad' as const };
  const r = nextRaid(p);
  const tip = r
    ? until >= r.ta
      ? t('pvp.home.incomingShielded', { who: whoName(r.from) })
      : t('pvp.home.incoming', { who: whoName(r.from), t: fmtT((r.ta - now) / 1000) })
    : shield || newbie
      ? t('pvp.home.tip')
      : null;
  return { status, tip, protectedNow: shield || newbie };
}

/** The Peace Shield button (prototype `PEACE SHIELD 2h · 💎 120`); it stacks on a shield already up. */
export const shieldAction = (): CardAction => ({
  a: 'shield',
  label: t('pvp.shield.btn', { h: Math.round(PVP.shield.sec / 3600) }),
  cls: 'ice',
  cost: { ic: 'gem', n: PVP.shield.gems },
});

const scoutAction = (): CardAction => ({
  a: 'scout',
  label: t('pvp.card.scout'),
  cls: 'ghost',
  cost: { ic: 'meat', n: PVP.scout.meat },
});
const raidAction = (): CardAction => ({ a: 'raid', label: t('pvp.card.raid'), cls: 'ember' });

const scoutedLine = (troops: Troops, armyPow: number, myPow: number): string =>
  t('pvp.card.scouted', {
    n: fmtN(troopCount(troops)),
    p: fmtN(armyPow),
    threat: t(`world.threat.${threat(myPow, armyPow)}`),
  });

export interface TargetCardInput {
  now: number;
  /** Troops at home (the threat word), as the beast card. */
  myArmyPow: number;
  away: string;
}

/**
 * Another chief's city (online): SCOUT and RAID unless it is protected or in my alliance; its army
 * and stock show while my scout report is fresh (10 minutes).
 */
export function cityCard(
  x: TargetCardInput & {
    tile: CityTile;
    myTag: string | null;
    scoutAt: number | undefined;
    report: ScoutReport | null;
  },
): Omit<CardView, 'icon' | 'kicker'> {
  const tl = x.tile;
  const ally = !!x.myTag && tl.tag === x.myTag;
  const prot = tl.protectedUntil > x.now;
  const fresh = scoutFresh(x.scoutAt ?? x.report?.at, x.now);
  const rep = fresh && x.report && scoutFresh(x.report.at, x.now) ? x.report : null;
  const base = {
    title: whoName(tl),
    info: t('world.city.info', { power: fmtN(tl.power), lv: tl.chiefLv }) + ' · ' + x.away,
    target: tl.id,
  };
  if (ally) return { ...base, tip: t('pvp.card.ally'), actions: [] };
  if (prot)
    return {
      ...base,
      tip: t('pvp.card.protected', { t: fmtT((tl.protectedUntil - x.now) / 1000) }),
      actions: [],
    };
  return {
    ...base,
    tip: rep
      ? scoutedLine(rep.troops, rep.armyPow, x.myArmyPow)
      : fresh
        ? t('pvp.card.scoutedMail')
        : t('pvp.card.scoutFirst'),
    loot: rep ? { w: rep.stock.w, c: rep.stock.c, m: rep.stock.m } : null,
    actions: [scoutAction(), raidAction()],
  };
}

/** A prototype rival (local play): power, shield, loot, and its army once scouted (prototype card). */
export function rivalCard(
  c: City,
  r: RivalDef,
  x: TargetCardInput & { scoutAt: number | undefined },
): Omit<CardView, 'icon' | 'kicker'> {
  const v = rivalNow(c, r, x.now);
  const base = {
    title: whoName(r),
    info: t('pvp.card.info', { power: fmtN(v.pow) }) + ' · ' + x.away,
    target: r.id,
  };
  if (v.shield) return { ...base, tip: t('pvp.card.shielded'), actions: [] };
  const sc = scoutFresh(x.scoutAt, x.now);
  return {
    ...base,
    tip: sc ? scoutedLine(v.army, armyPower(v.army), x.myArmyPow) : t('pvp.card.scoutFirst'),
    loot: { w: v.loot.w, c: v.loot.c, m: v.loot.m },
    actions: [scoutAction(), raidAction()],
  };
}

/** Enemy power the raid dialog shows: only from a fresh scout (prototype: "Unknown — scout first"). */
export function raidEnemyPower(
  c: City,
  target: { kind: 'city'; tile: CityTile; report: ScoutReport | null } | { kind: 'rival'; r: RivalDef },
  now: number,
): number | null {
  if (target.kind === 'rival') {
    if (!scoutFresh(c.pvp.scouts[target.r.id], now)) return null;
    return armyPower(rivalNow(c, target.r, now).army);
  }
  const rep = target.report;
  return rep && scoutFresh(rep.at, now) ? rep.armyPow : null;
}

// ------------------------------------------------------------------ scout report mail

export interface ScoutView {
  head: string;
  sub: string;
  armyPow: string;
  troops: Troops;
  loot: WireReward;
  towers: string | null;
  fresh: string;
}

export function scoutView(r: ScoutReport, now: number): ScoutView {
  const fresh = scoutFresh(r.at, now);
  return {
    head: t('scout.head'),
    sub: `${whoName(r)} · ${t('scout.sub', { p: fmtN(r.power), fl: r.fl })}`,
    armyPow: t('scout.armyPow', { n: fmtN(r.armyPow) }),
    troops: r.troops,
    loot: { w: r.stock.w, c: r.stock.c, m: r.stock.m },
    towers: r.towers ? t('scout.towers', { n: Math.round(r.towers * PVP.raid.towerPerLvl * 100) }) : null,
    fresh: fresh
      ? t('scout.fresh', { t: fmtT((r.at + PVP.scout.freshSec * 1000 - now) / 1000) })
      : t('scout.stale', { t: fmtT(PVP.scout.freshSec) }),
  };
}

// ------------------------------------------------------------------ rankings

export const RANK_TABS: readonly RankBoard[] = ['power', 'alliance', 'arena'];

export interface RankRowView {
  rank: number;
  cls: string;
  tag: string;
  name: string;
  sub: string;
  value: string;
  me: boolean;
}

export interface RankView {
  kicker: string;
  sub: string;
  me: string;
  rows: RankRowView[];
  /** My row when I am outside the rows shown (prototype: pinned under the top 50). */
  pinned: RankRowView | null;
  rewards: { rank: string; g: number }[];
}

const rankValue = (board: RankBoard, v: number): string =>
  board === 'arena' ? t('rank.pts', { v: fmtN(v) }) : t('rank.power', { v: fmtN(v) });

const rankSub = (board: RankBoard, r: RankRow): string =>
  board === 'alliance'
    ? t('rank.members', { n: r.lv })
    : board === 'arena'
      ? r.state !== null
        ? t('rank.state', { n: r.state })
        : t('rank.wins', { n: r.lv })
      : t('rank.lv', { lv: r.lv });

function rankRow(board: RankBoard, r: RankRow): RankRowView {
  return {
    rank: r.rank,
    cls: r.rank <= 3 ? `top${r.rank - 1}` : '',
    tag: r.tag ?? t('pvp.noTag'),
    name: r.name,
    sub: rankSub(board, r),
    value: rankValue(board, r.value),
    me: r.me,
  };
}

export const rewardRank = (b: RankReward): string =>
  b.from === b.to
    ? t('rank.reward.one', { from: b.from })
    : t('rank.reward.band', { from: b.from, to: b.to });

/** The Rankings screen (prototype `openRank`): top 50, my row pinned below when outside them. */
export function rankView(body: RankBody, now: number, myName: string): RankView {
  const board = body.board;
  const left = fmtT(Math.max(0, body.endsAt - now) / 1000);
  const rows = body.rows.map((r) => rankRow(board, r));
  const me = body.me;
  const shown = !!me && rows.some((r) => r.rank === me.rank && r.me);
  return {
    kicker:
      body.stateId !== null ? t('rank.kicker', { n: body.stateId, t: left }) : t('rank.kickerX', { t: left }),
    sub: t(`rank.sub.${board}`),
    me: me
      ? t('rank.me', { rank: me.rank, name: whoName(me), v: rankValue(board, me.value) })
      : t('rank.meNone', { name: myName }),
    rows,
    pinned: me && !shown ? { ...rankRow(board, me), me: true } : null,
    rewards: body.rewards.map((b) => ({ rank: rewardRank(b), g: b.g })),
  };
}

// ------------------------------------------------------------------ arena

export interface ArenaOppView {
  i: number;
  name: string;
  info: string;
  hero: string | null;
  /** Prototype: FIGHT is ember when my team is at least as strong, ghost otherwise. */
  cls: 'ember' | 'ghost';
}

export interface ArenaView {
  rank: string;
  points: string;
  tickets: string;
  refill: string | null;
  record: string;
  teamPow: string;
  canFight: boolean;
  noTeam: boolean;
  opps: ArenaOppView[];
  /** Seconds until REFRESH LIST works again (0: now). */
  refreshIn: number;
}

/** Tickets now (the server regenerates them the same way; this keeps the countdown live). */
export function arenaTickets(a: ArenaBody, now: number): { n: number; next: number | null } {
  const step = a.regenSec * 1000;
  if (a.tickets >= a.ticketMax || step <= 0) return { n: a.tickets, next: null };
  const k = Math.min(a.ticketMax - a.tickets, Math.floor(Math.max(0, now - a.ticketsAt) / step));
  const n = a.tickets + k;
  return { n, next: n >= a.ticketMax ? null : a.ticketsAt + (k + 1) * step };
}

export const oppView = (o: ArenaOppWire, i: number, teamPow: number): ArenaOppView => ({
  i,
  name: t('arena.opp', { state: o.state, name: o.name }),
  info: t('arena.oppInfo', { pow: fmtN(o.pow), pts: fmtN(o.pts) }),
  hero: o.heroes[0]?.id ?? null,
  cls: o.pow <= teamPow ? 'ember' : 'ghost',
});

export function arenaView(a: ArenaBody, now: number): ArenaView {
  const tk = arenaTickets(a, now);
  const noTeam = a.team.length === 0;
  return {
    rank: a.rank !== null ? `#${a.rank.toLocaleString('en-US')}` : t('arena.unranked'),
    points: fmtN(a.points),
    tickets: t('arena.ticketsN', { n: tk.n, max: a.ticketMax }),
    refill: tk.next !== null ? t('arena.refill', { t: fmtT((tk.next - now) / 1000) }) : null,
    record: t('arena.record', { w: a.wins, l: a.losses }),
    teamPow: fmtN(a.teamPow),
    canFight: !noTeam && tk.n > 0,
    noTeam,
    opps: a.opps.map((o, i) => oppView(o, i, a.teamPow)),
    refreshIn: Math.max(0, (a.refreshAt - now) / 1000),
  };
}
