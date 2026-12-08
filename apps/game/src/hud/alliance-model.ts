/**
 * Pure view-models for the ALLIANCE screen, the Frost Colossus card and the Events list (M5).
 * Derived from the wire bodies and the city; no DOM, unit-tested headless.
 */
import {
  ALLIANCE,
  ALLIANCE_SHOP,
  ALLIANCE_TECH,
  CITY,
  t,
  type AllianceRank,
  type AllianceShopId,
  type AllianceTechId,
} from '@thawline/content';
import {
  donateWood,
  techNeed,
  type AllianceMeBody,
  type AllianceMemberWire,
  type AllianceSync,
  type AllianceTechWire,
  type ChatWire,
  type ColossusFinish,
  type MarchWire,
  type RallyWire,
  type WireReward,
} from '@thawline/shared';
import type { City } from '../sim/city';
import { colossusIn, type ColossusEnd } from '../sim/colossus';
import { fmtN, fmtT } from './format';
import { resolveParams, tk } from './world-model';

// ------------------------------------------------------------------ members

export const rankText = (r: number): string => t('ally.rank', { n: r });
/** Rank badge class (prototype: R5 SSR, R4 SR, others R). */
export const rankCls = (r: number): 'SSR' | 'SR' | 'R' => (r >= 5 ? 'SSR' : r === 4 ? 'SR' : 'R');

export interface MemberRow {
  id: string;
  name: string;
  rank: AllianceRank;
  badge: { cls: 'SSR' | 'SR' | 'R'; text: string };
  info: string;
  you: boolean;
  canKick: boolean;
  /** R5 only: next rank up (to R4) / down, and the leadership hand-over (rank 5). */
  up: AllianceRank | null;
  down: AllianceRank | null;
  canLead: boolean;
}

/**
 * Members sorted by power. R4+ kicks lower ranks; R5 sets ranks R1–R4 and hands leadership over
 * by setting rank 5.
 */
export function memberRows(members: readonly AllianceMemberWire[], myId: string | null): MemberRow[] {
  const mine = members.find((m) => m.id === myId)?.rank ?? 1;
  return [...members]
    .sort((a, b) => b.power - a.power)
    .map((m) => {
      const you = m.id === myId;
      const lead = mine === 5 && !you;
      return {
        id: m.id,
        name: m.name,
        rank: m.rank,
        badge: { cls: rankCls(m.rank), text: rankText(m.rank) },
        info: t('ally.mem.info', { power: fmtN(m.power), fl: m.furnaceLvl }),
        you,
        canKick: !you && mine >= 4 && m.rank < mine,
        up: lead && m.rank < 4 ? ((m.rank + 1) as AllianceRank) : null,
        down: lead && m.rank > 1 && m.rank < 5 ? ((m.rank - 1) as AllianceRank) : null,
        canLead: lead && m.rank < 5,
      };
    });
}

// ------------------------------------------------------------------ chat

export interface ChatLine {
  id: string;
  cls: '' | 'me' | 'sys';
  name: string;
  text: string;
  /** System rally line whose rally still gathers: show JOIN. */
  rallyId: string | null;
}

const SYS_PARAM: Record<string, (v: string | number) => string> = {
  tech: (v) => tk('ally.tech.' + v),
  rank: (v) => rankText(Number(v)),
  dmg: (v) => fmtN(Number(v)),
};

/** A chat line for display: own lines `me`, system lines `sys` with their i18n text. */
export function chatLine(
  m: ChatWire,
  myId: string | null,
  rallies: readonly RallyWire[],
  marches: readonly Pick<MarchWire, 'rid'>[],
  now: number,
): ChatLine {
  if (!m.from) {
    const p = resolveParams(m.params);
    for (const [k, f] of Object.entries(SYS_PARAM)) if (p[k] !== undefined) p[k] = f(p[k]);
    const id = m.key === 'ally.sys.rally' && m.params?.id != null ? String(m.params.id) : null;
    const open =
      id !== null &&
      rallies.some((r) => r.id === id && r.status === 'gather' && r.gatherEndsAt > now) &&
      !marches.some((x) => x.rid === id);
    return {
      id: m.id,
      cls: 'sys',
      name: t('ally.chat.system'),
      text: m.key ? tk(m.key, p) : (m.text ?? ''),
      rallyId: open ? id : null,
    };
  }
  return {
    id: m.id,
    cls: m.from.id === myId ? 'me' : '',
    name: m.from.name,
    text: m.text ?? '',
    rallyId: null,
  };
}

// ------------------------------------------------------------------ help & gifts

export interface HelpView {
  gifts: number;
  helpable: number;
  /** Seconds until HELP MEMBERS is ready (0: ready). */
  wait: number;
  myHelps: number;
  giftLabel: string;
  helpLabel: string;
  helpDisabled: boolean;
}

export function helpView(a: AllianceSync, now: number): HelpView {
  const wait = Math.max(0, (a.helpReadyAt - now) / 1000);
  const g = a.gifts;
  return {
    gifts: g,
    helpable: a.helpable,
    wait,
    myHelps: a.myHelps,
    giftLabel: g > 1 ? t('ally.help.open', { n: g }) : g === 1 ? t('ally.help.open1') : t('ally.help.open0'),
    helpLabel: wait > 0 ? t('ally.help.wait', { t: fmtT(wait) }) : t('ally.help.all', { n: a.helpable }),
    helpDisabled: wait > 0 || a.helpable <= 0,
  };
}

export interface RallyRow {
  id: string;
  title: string;
  info: string;
  mine: boolean;
  /** Seconds until it sets off. */
  left: number;
}

/** Rallies still gathering, soonest first. */
export function rallyRows(
  rallies: readonly RallyWire[],
  marches: readonly Pick<MarchWire, 'rid'>[],
  myId: string | null,
  now: number,
): RallyRow[] {
  return rallies
    .filter((r) => r.status === 'gather' && r.gatherEndsAt > now)
    .sort((a, b) => a.gatherEndsAt - b.gatherEndsAt)
    .map((r) => {
      const left = (r.gatherEndsAt - now) / 1000;
      return {
        id: r.id,
        title: t('ally.rally.row', { name: r.leaderName, lv: r.titanLv }),
        info: t('ally.rally.info', { n: r.members.length, t: fmtT(left) }),
        mine: marches.some((m) => m.rid === r.id) || r.members.some((m) => m.id === myId),
        left,
      };
    });
}

// ------------------------------------------------------------------ tech & shop

export interface TechRowView {
  id: AllianceTechId;
  name: string;
  desc: string;
  title: string;
  lv: number;
  max: number;
  prog: number;
  need: number;
  pct: number;
  cost: number;
  maxed: boolean;
  canDonate: boolean;
}

/** The 4 techs (prototype `allyTechHtml`), levels from the alliance (or the sync's levels). */
export function techRows(
  techs: readonly AllianceTechWire[] | null,
  levels: Record<AllianceTechId, number>,
  don: number,
): TechRowView[] {
  return ALLIANCE_TECH.map((d) => {
    const w = techs?.find((x) => x.id === d.id);
    const lv = w?.lv ?? levels[d.id] ?? 0;
    const prog = w?.prog ?? 0;
    const need = w?.need ?? techNeed(lv);
    const max = d.max ?? ALLIANCE.tech.max;
    const maxed = lv >= max;
    return {
      id: d.id,
      name: tk('ally.tech.' + d.id),
      desc: tk(`ally.tech.${d.id}.d`),
      title: t('ally.tech.lv', { name: tk('ally.tech.' + d.id), lv, max }),
      lv,
      max,
      prog,
      need,
      pct: Math.min(100, (prog / Math.max(1, need)) * 100),
      cost: donateWood(lv),
      maxed,
      canDonate: !maxed && don >= 1,
    };
  });
}

export const donationsText = (don: number, max: number, regenSec: number): string =>
  t('ally.tech.left', { n: don, max, min: Math.round(regenSec / 60) });

export interface ShopRow {
  id: AllianceShopId;
  name: string;
  /** Peace Shield: a text instead of reward chips. */
  desc: string | null;
  reward: WireReward | null;
  cost: number;
  afford: boolean;
}

export function shopRows(coins: number): ShopRow[] {
  return ALLIANCE_SHOP.map((i) => ({
    id: i.id,
    name: tk('ally.shop.' + i.id),
    desc: i.shield ? t('ally.shop.shD') : null,
    reward: i.r ? (i.r as WireReward) : null,
    cost: i.c,
    afford: coins >= i.c,
  }));
}

// ------------------------------------------------------------------ header & dot

export function allyHead(me: AllianceMeBody | null, a: AllianceSync): { kicker: string; title: string } {
  const al = me?.alliance;
  return {
    kicker: t('ally.head', {
      tag: al?.tag ?? a.tag ?? '',
      lv: al?.lvl ?? 1,
      mem: al?.members ?? me?.members.length ?? 1,
      max: al?.max ?? ALLIANCE.maxMembers,
    }),
    title: al?.name ?? a.name ?? '',
  };
}

/** The ALLIANCE button's dot: gifts to open or members to help. */
export const allyDotOn = (a: AllianceSync | null): boolean => !!a?.id && (a.gifts > 0 || a.helpable > 0);

// ------------------------------------------------------------------ Frost Colossus

export interface ColossusResultView {
  title: string;
  dmg: string;
  total: string;
  tier: number;
  tierText: string;
  pct: number;
  note: string;
  clamped: string | null;
  failed: boolean;
  reward: WireReward | null;
}

/** The result card (prototype `showColResult`), with the damage the server (or local rules) accepted. */
export function colossusResult(
  e: ColossusEnd,
  r: ColossusFinish | null,
  inAlliance: boolean,
): ColossusResultView {
  const dmg = r ? r.dmg : e.dmg;
  const tier = r ? r.tier : e.tier;
  const reward: WireReward | null = r
    ? {
        g: r.reward.g,
        t: r.reward.t,
        s5: r.reward.s5 || undefined,
        ...(r.reward.sh ? { sh: r.reward.sh } : {}),
      }
    : null;
  return {
    title: t(tier >= 3 ? 'col.win' : 'col.lose'),
    dmg: fmtN(dmg),
    total: fmtN(dmg + e.ally),
    tier,
    tierText: t('col.tierN', { n: tier }),
    pct: (tier / CITY.colossus.tiers.length) * 100,
    note:
      t('col.tiers', { list: CITY.colossus.tiers.map((x) => fmtN(x)).join(' · ') }) +
      (inAlliance ? '' : t('col.solo')),
    clamped: r?.clamped ? t('col.clamped', { n: fmtN(r.dmg) }) : null,
    failed: !r,
    reward,
  };
}

// ------------------------------------------------------------------ events

export interface EventRow {
  id: 'col' | 'bliz';
  title: string;
  desc: string;
  icon: { kind: 'beast' | 'ic'; v: string };
  btn: string | null;
}

/** Calendar rows (prototype `openEvents`): the Frost Colossus and the Blizzard. */
export function eventRows(c: City): EventRow[] {
  const inS = colossusIn(c);
  const col: EventRow = {
    id: 'col',
    title: t('events.col'),
    icon: { kind: 'beast', v: 'titan' },
    btn: null,
    desc: '',
  };
  if (c.col.actor) {
    col.desc = t('events.colLive', { n: fmtN(c.col.dmg) });
    col.btn = t('events.go');
  } else if (inS === null || c.quest < CITY.colossus.startQuest) col.desc = t('events.colLocked');
  else if (inS <= 0) col.desc = t('events.colWait', { n: fmtN(c.colossus.best) });
  else col.desc = t('events.colNext', { t: fmtT(inS), n: fmtN(c.colossus.best) });
  const z = c.bliz;
  return [
    // the Colossus is switched off: no row for it (unless a fight is somehow on)
    ...(CITY.colossus.enabled || c.col.actor ? [col] : []),
    {
      id: 'bliz',
      title: t('events.bliz'),
      icon: { kind: 'ic', v: 'coal' },
      btn: null,
      desc:
        z.state === 'storm'
          ? t('events.blizNow')
          : t('events.blizNext', { t: fmtT(Math.max(0, z.t)), n: z.level }),
    },
  ];
}
