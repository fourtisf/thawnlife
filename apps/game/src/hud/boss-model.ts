/**
 * Pure view-models for the Ice Wyrm, the weekly alliance boss: its tab on the ALLIANCE screen, the
 * Events row, the HUD dot, the prep sheet's estimate and the boss fight's script. Derived from the
 * shared `BossSummary` / `BossAttackResult` and the army; no DOM, unit-tested headless.
 */
import { ALLIANCE, ARMY, t } from '@thawline/content';
import {
  BOSS_PHASES,
  TROOP_TYPES,
  bossPhaseHp,
  bossPhaseReward,
  bossPower,
  bossWeak,
  bossWeakBonus,
  heroTroop,
  mulberry32,
  typeCount,
  type ArmyData,
  type Bonus,
  type BossAttackResult,
  type BossRankRow,
  type BossReward,
  type BossSummary,
  type HeroId,
  type TroopType,
  type WireReward,
} from '@thawline/shared';
import { BATTLE_TICKS, SQUAD_HP, troopName, withLineup, type BattleHit, type SquadSpec } from './army-model';
import { fmtN, fmtT } from './format';

const B = ALLIANCE.boss;
const DAY_S = 86_400;

/** A long countdown: "3d 4h" from a day up, else the usual "5h 03m" / "4:59". */
export function fmtWeek(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  if (s < DAY_S) return fmtT(s);
  return t('fmt.dh', { d: Math.floor(s / DAY_S), h: Math.floor((s % DAY_S) / 3600) });
}

/** The summary as of `now`: a new UTC day refills the attacks before the next sync arrives. */
export const bossLive = (s: BossSummary, now: number): BossSummary =>
  now >= s.refillAt && s.left < s.max ? { ...s, left: s.max } : s;

/** A boss reward as a wire reward (for the reward chips). */
export const bossWire = (r: BossReward): WireReward => {
  const { sh, ...rest } = r;
  return { ...rest, ...(sh ? { sh: sh as Record<string, number> } : {}) };
};

export interface BossSegment {
  /** Width in % of the whole bar, and how full it still is (0..1). */
  w: number;
  fill: number;
  state: 'done' | 'now' | 'next';
}

export interface BossPhaseRow {
  n: number;
  title: string;
  reward: WireReward;
  state: 'done' | 'now' | 'next';
  note: string;
}

export interface BossRankView {
  n: number;
  name: string;
  dmg: string;
  sub: string;
  you: boolean;
}

export interface BossView {
  title: string;
  phase: string;
  defeated: boolean;
  /** HP left in the pool, as a value and in %. */
  hp: string;
  hpPct: number;
  segments: BossSegment[];
  endsAt: number;
  left: number;
  max: number;
  attacks: string;
  canAttack: boolean;
  attackLabel: string;
  weak: TroopType;
  weakText: string;
  mine: string;
  best: string;
  rank: string;
  phases: BossPhaseRow[];
  perAttack: WireReward;
  ranking: BossRankView[];
  lastWeek: string | null;
}

/** The Boss tab: pool, phases, attacks, my numbers, phase rewards and the weekly ranking. */
export function bossView(
  s: BossSummary,
  ranking: readonly BossRankRow[],
  myId: string,
  now: number,
  banner: HeroId,
): BossView {
  const live = bossLive(s, now);
  const hp = bossPhaseHp(s.lv);
  const defeated = s.broken >= BOSS_PHASES;
  let acc = 0;
  const segments = hp.map((h, i): BossSegment => {
    const from = acc;
    acc += h;
    const fill = Math.max(0, Math.min(1, (acc - s.dmg) / h));
    return {
      w: (h / s.total) * 100,
      fill: s.dmg <= from ? 1 : fill,
      state: i < s.broken ? 'done' : i === s.broken ? 'now' : 'next',
    };
  });
  let cum = 0;
  const phases = hp.map((h, i): BossPhaseRow => {
    cum += h;
    const n = i + 1;
    const state = i < s.broken ? 'done' : i === s.broken ? 'now' : 'next';
    return {
      n,
      title: t('boss.phaseRow', { n }),
      reward: bossWire(bossPhaseReward(n, s.lv, banner)),
      state,
      note:
        state === 'done'
          ? t('boss.phaseDone')
          : state === 'now'
            ? t('boss.phaseLeft', { hp: fmtN(cum - s.dmg) })
            : t('boss.phaseLocked'),
    };
  });
  const rows = ranking.map((r, i): BossRankView => ({
    n: i + 1,
    name: r.id === myId ? t('boss.you') : r.name,
    dmg: fmtN(r.dmg),
    sub: t('boss.rankRow', { n: r.hits, b: fmtN(r.best) }),
    you: r.id === myId,
  }));
  const myRank = ranking.findIndex((r) => r.id === myId);
  const weak = bossWeak(s.phase);
  return {
    title: t('boss.title', { lv: s.lv }),
    phase: defeated ? t('boss.defeated') : t('boss.phase', { n: s.phase, max: BOSS_PHASES }),
    defeated,
    hp: t('boss.hpVal', { hp: fmtN(Math.max(0, s.total - s.dmg)), max: fmtN(s.total) }),
    hpPct: Math.max(0, Math.min(100, ((s.total - s.dmg) / s.total) * 100)),
    segments,
    endsAt: s.endsAt,
    left: live.left,
    max: live.max,
    attacks: t('boss.attacksVal', { n: live.left, max: live.max }),
    canAttack: !defeated && live.left > 0,
    attackLabel: defeated
      ? t('boss.defeated')
      : live.left > 0
        ? t('boss.attackN', { n: live.left })
        : t('boss.noAttacks'),
    weak,
    weakText: t('boss.weak', { troop: troopName(weak), p: Math.round(bossWeakBonus() * 100) }),
    mine: fmtN(s.mine),
    best: fmtN(s.best),
    rank: myRank >= 0 ? `#${myRank + 1}` : '—',
    phases,
    perAttack: bossWire(B.attackReward),
    ranking: rows,
    lastWeek: s.prev > 0 ? t('boss.lastWeek', { n: s.prev }) : null,
  };
}

/** The HUD nudge: attacks left today and a lineup to send (a member, or local play). */
export const bossDotOn = (s: BossSummary | null, hasTeam: boolean, now: number): boolean =>
  !!s && hasTeam && s.broken < BOSS_PHASES && bossLive(s, now).left > 0;

/** The Events row. `null` summary: not in an alliance (online). */
export interface BossEventRow {
  id: 'boss';
  title: string;
  desc: string;
  icon: { kind: 'beast'; v: 'wyrm' };
  btn: string | null;
}

export function bossEventRow(s: BossSummary | null, now: number): BossEventRow {
  const row: BossEventRow = {
    id: 'boss',
    title: t('events.boss'),
    desc: '',
    icon: { kind: 'beast', v: 'wyrm' },
    btn: null,
  };
  if (!s) {
    row.desc = t('events.bossJoin');
    row.btn = t('events.go');
    return row;
  }
  const live = bossLive(s, now);
  const left = fmtWeek((s.endsAt - now) / 1000);
  if (s.broken >= BOSS_PHASES) row.desc = t('events.bossDone', { t: left });
  else {
    row.desc = t('events.bossDesc', { n: s.phase, max: BOSS_PHASES, a: live.left, t: left });
    row.btn = t('events.go');
  }
  return row;
}

// ------------------------------------------------------------------ the prep sheet

/**
 * The lineup's one-tap pick against the boss: one hero leads the troops that beat this phase (a
 * hero whose own troops they are first), the others the other types with soldiers at home, so
 * every soldier joins in; a hero with nothing to lead takes the biggest type.
 */
export function bossBestTroops(
  A: ArmyData,
  team: readonly HeroId[],
  phase: number,
): Partial<Record<HeroId, TroopType>> {
  const weak = bossWeak(phase);
  const count = (k: TroopType) => typeCount(A.troops, k);
  const order = [weak, ...TROOP_TYPES.filter((k) => k !== weak).sort((a, b) => count(b) - count(a))].filter(
    (k) => count(k) > 0,
  );
  const out: Partial<Record<HeroId, TroopType>> = {};
  const free = team.slice();
  for (const k of order) {
    const id =
      free.find((h) => ARMY.lineup.natural[h] === k) ?? free.find((h) => heroTroop(A, h) === k) ?? free[0];
    if (!id) break;
    out[id] = k;
    free.splice(free.indexOf(id), 1);
  }
  const biggest = [...TROOP_TYPES].sort((a, b) => count(b) - count(a))[0]!;
  for (const id of free) out[id] = count(heroTroop(A, id)) > 0 ? heroTroop(A, id) : biggest;
  return out;
}

/** The damage one attack would deal with the picks on the prep sheet (before the ±5% roll). */
export const bossEstimate = (
  A: ArmyData,
  team: readonly HeroId[],
  troops: Partial<Record<HeroId, TroopType>>,
  bonus: Bonus,
  phase: number,
): number => (team.length ? bossPower(withLineup(A, troops), team, bonus, phase).base : 0);

/** Lineup slots whose troops beat this phase. */
export const bossCounters = (A: ArmyData, team: readonly HeroId[], phase: number): HeroId[] =>
  team.filter((id) => heroTroop(A, id) === bossWeak(phase) && typeCount(A.troops, heroTroop(A, id)) > 0);

// ------------------------------------------------------------------ the boss fight

/** The boss on the battle stage: the wyrm with a few ice golems. */
export const wyrmSquad = (): SquadSpec => ({
  lead: { kind: 'beast', beast: 'wyrm' },
  troop: 'golem',
  tier: 0,
  size: 3,
});

/** How far the boss's bar on the stage drops in one fight (HP %), at least / at most. */
export const BOSS_DROP = { min: 10, max: 72 } as const;

export interface BossFightPlan {
  /** The stage HP the boss ends at (it never falls), and how far it drops. */
  end: number;
  drop: number;
  /** The enemy power that makes the damage numbers on the stage add up to the damage dealt. */
  enemyPow: number;
}

/**
 * The fight's picture for an attack: the boss's stage bar drops by its share of the phase it was
 * fighting (10–72%), and its damage numbers add up to the damage the rules gave.
 */
export function bossFightPlan(r: Pick<BossAttackResult, 'dmg' | 'lv' | 'phase'>): BossFightPlan {
  const hp = bossPhaseHp(r.lv)[r.phase - 1] ?? 1;
  const drop = Math.round(Math.max(BOSS_DROP.min, Math.min(BOSS_DROP.max, (r.dmg / hp) * 100)));
  return { end: 100 - drop, drop, enemyPow: (Math.max(1, r.dmg) * 100) / (drop * SQUAD_HP) };
}

/**
 * The boss fight's script (seeded, the same on every device): `BATTLE_TICKS` blows, most of them on
 * the boss, whose stage HP falls from 100 to `end` in uneven chunks, and some from it on the lineup
 * (which never drops below the winners' floor). The fight always runs its full length.
 */
export function bossScript(anim: number, allies: number, end: number): BattleHit[] {
  const rng = mulberry32(anim >>> 0);
  const sides: ('ally' | 'enemy')[] = [];
  for (let i = 0; i < BATTLE_TICKS; i++)
    sides.push(allies <= 0 || i >= BATTLE_TICKS - 4 || rng() < 0.68 ? 'enemy' : 'ally');
  const onBoss = sides.filter((s) => s === 'enemy').length;
  const w = Array.from({ length: onBoss }, () => 0.6 + rng());
  const sum = w.reduce((a, b) => a + b, 0);
  const drop = 100 - end;
  let bossHp = 100;
  let k = 0;
  const hp = Array<number>(allies).fill(100);
  return sides.map((side): BattleHit => {
    if (side === 'enemy') {
      k++;
      bossHp = k === onBoss ? end : Math.max(end, bossHp - (drop * w[k - 1]!) / sum);
      return { side, idx: 0, hp: Math.round(bossHp * 10) / 10 };
    }
    const idx = Math.floor(rng() * allies);
    hp[idx] = Math.max(14, (hp[idx] ?? 100) - (6 + rng() * 10));
    return { side, idx, hp: Math.round(hp[idx]! * 10) / 10 };
  });
}
