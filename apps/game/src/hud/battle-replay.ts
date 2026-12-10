/**
 * The battle replay with skills. The rules decide the winner before the fight (`win`); the
 * battle plays the seeded script of blows (`battleScript`) and lets each hero and their troops
 * use a skill in it, by a tap or on AUTO. A damage skill lands blows from further down the
 * script at once with a little extra on top, a heal lifts your squads, a guard halves the next
 * blows, a stun pushes the foe's next blows to the end. So skills make a won fight quicker and
 * kinder to your side and a lost one closer, while the result stays the one the rules decided:
 * the losers always fall in the end and the winners always stand.
 *
 * A fixed-length fight (the alliance boss, `endure`) has no fall: the script plays out in full and
 * the losing side stops at the `endure` HP, so skills only land its damage sooner.
 *
 * Pure and headless (unit-tested): the battle sheet animates what it returns.
 */
import type { HeroId, TroopType } from '@thawline/shared';
import type { BattleHit } from './army-model';

export type Side = 'ally' | 'enemy';
export const other = (s: Side): Side => (s === 'ally' ? 'enemy' : 'ally');

/** What a skill looks like on the battle stage. */
export type SkillFx =
  | 'slam'
  | 'quake'
  | 'heal'
  | 'meteor'
  | 'thunder'
  | 'arrows'
  | 'bomb'
  | 'wall'
  | 'charge'
  | 'volley'
  | 'blades'
  | 'sunburst'
  | 'pack'
  | 'roots'
  | 'flare'
  | 'chop'
  | 'stew'
  | 'potion';
export type SkillKind = 'dmg' | 'stun' | 'guard' | 'heal';

export interface SkillDef {
  /** i18n key part: `army.skill.<id>` (name) and `army.skill.<id>.d` (what it does). */
  id: string;
  fx: SkillFx;
  kind: SkillKind;
  /** Seconds to charge from empty. */
  charge: number;
  /** Blows on the foe pulled forward from the script. */
  take: number;
  /** Extra damage on every standing foe (HP %, before a ±30% spread). */
  extra: number;
  /** Heal: HP % on every standing squad of your side. Guard: blows halved. Stun: blows delayed. */
  power: number;
}

/** Each hero's battle skill (the ultimate they use in the city, fought out on the battle stage). */
export const HERO_SKILLS: Readonly<Record<HeroId, SkillDef>> = {
  sera: { id: 'firestorm', fx: 'meteor', kind: 'dmg', charge: 6, take: 4, extra: 8, power: 0 },
  kaia: { id: 'thunder', fx: 'thunder', kind: 'dmg', charge: 6, take: 4, extra: 8, power: 0 },
  bram: { id: 'shieldSlam', fx: 'slam', kind: 'stun', charge: 5, take: 2, extra: 5, power: 2 },
  nika: { id: 'arrowStorm', fx: 'arrows', kind: 'dmg', charge: 5, take: 3, extra: 6, power: 0 },
  lyra: { id: 'healAll', fx: 'heal', kind: 'heal', charge: 6, take: 0, extra: 0, power: 30 },
  oren: { id: 'coalBomb', fx: 'bomb', kind: 'dmg', charge: 5, take: 3, extra: 7, power: 0 },
  dax: { id: 'ironWall', fx: 'quake', kind: 'guard', charge: 5, take: 1, extra: 4, power: 3 },
  kenji: { id: 'ashCyclone', fx: 'blades', kind: 'dmg', charge: 6, take: 5, extra: 9, power: 0 },
  solenne: { id: 'solarFlare', fx: 'sunburst', kind: 'stun', charge: 6, take: 3, extra: 7, power: 2 },
  torvin: { id: 'wolfPack', fx: 'pack', kind: 'stun', charge: 5, take: 2, extra: 5, power: 2 },
  zara: { id: 'firebomb', fx: 'potion', kind: 'dmg', charge: 5, take: 3, extra: 7, power: 0 },
  ivy: { id: 'thornRoots', fx: 'roots', kind: 'stun', charge: 5, take: 2, extra: 4, power: 3 },
  pip: { id: 'hotStew', fx: 'stew', kind: 'heal', charge: 6, take: 0, extra: 0, power: 20 },
  hal: { id: 'timber', fx: 'chop', kind: 'dmg', charge: 5, take: 3, extra: 5, power: 0 },
  finn: { id: 'flareShot', fx: 'flare', kind: 'stun', charge: 5, take: 1, extra: 3, power: 2 },
};

/** The troops' own skill, by troop type (the army a hero leads). */
export const ARMY_SKILLS: Readonly<Record<TroopType, SkillDef>> = {
  shield: { id: 'shieldWall', fx: 'wall', kind: 'guard', charge: 4, take: 0, extra: 0, power: 2 },
  lance: { id: 'charge', fx: 'charge', kind: 'dmg', charge: 4, take: 2, extra: 0, power: 0 },
  bow: { id: 'volley', fx: 'volley', kind: 'dmg', charge: 4, take: 1, extra: 4, power: 0 },
};

/** A blow on screen: who drops to what HP, and by how much (HP %; negative for a heal). */
export interface Blow {
  side: Side;
  idx: number;
  hp: number;
  dmg: number;
}

/** The winners never drop below this in a fight (the script's own floor). */
export const WIN_FLOOR = 12;

export class BattleReplay {
  /** HP on screen per squad (0..100). */
  readonly hp: { ally: number[]; enemy: number[] };
  readonly loser: Side;
  readonly winner: Side;
  /** The script's own HP, to turn its absolute HP into blows. */
  private readonly track: { ally: number[]; enemy: number[] };
  private queue: (BattleHit | null)[];
  private guard: Record<Side, number> = { ally: 0, enemy: 0 };

  constructor(
    hits: readonly (BattleHit | null)[],
    readonly win: boolean,
    allies: number,
    enemies: number,
    /** Fixed-length fight: the losers end at this HP instead of falling (the alliance boss). */
    readonly endure: number | null = null,
  ) {
    this.hp = { ally: Array<number>(allies).fill(100), enemy: Array<number>(enemies).fill(100) };
    this.track = { ally: Array<number>(allies).fill(100), enemy: Array<number>(enemies).fill(100) };
    this.queue = hits.slice();
    this.loser = win ? 'enemy' : 'ally';
    this.winner = win ? 'ally' : 'enemy';
  }

  /** Squads of `side` still standing. */
  alive(side: Side): number[] {
    return this.hp[side].map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
  }

  /** Blows left in the script. */
  get left(): number {
    return this.queue.length;
  }

  /** Over: the script is played out, or the losing side is down already. */
  get done(): boolean {
    return !this.queue.length || (this.endure === null && !this.alive(this.loser).length);
  }

  /** Guarded blows left for `side`. */
  guarded(side: Side): number {
    return this.guard[side];
  }

  /** The next blow of the script; null for a quiet tick. */
  next(): Blow | null {
    const h = this.queue.shift();
    return h ? this.apply(h) : null;
  }

  /**
   * `side` uses a skill. Returns the blows it lands (one per squad hit, summed) and its heals;
   * the battle sheet shows them when the skill's picture lands.
   */
  cast(side: Side, sk: SkillDef, rnd: () => number): { blows: Blow[]; heals: Blow[] } {
    const foe = other(side);
    const blows: Blow[] = [];
    let n = sk.take;
    for (let i = 0; i < this.queue.length && n > 0;) {
      const h = this.queue[i];
      if (h && h.side === foe) {
        this.queue.splice(i, 1);
        const b = this.apply(h);
        if (b) blows.push(b);
        n--;
      } else i++;
    }
    if (sk.extra > 0)
      for (const idx of this.alive(foe)) blows.push(this.hurt(foe, idx, sk.extra * (0.7 + rnd() * 0.6)));
    if (sk.kind === 'stun') {
      // the foe's next blows on this side come at the end instead
      let k = sk.power;
      const later: (BattleHit | null)[] = [];
      for (let i = 0; i < this.queue.length && k > 0;) {
        const h = this.queue[i];
        if (h && h.side === side) {
          later.push(...this.queue.splice(i, 1));
          k--;
        } else i++;
      }
      this.queue.push(...later);
    }
    if (sk.kind === 'guard') this.guard[side] += sk.power;
    const heals: Blow[] = [];
    if (sk.kind === 'heal')
      for (const idx of this.alive(side)) {
        const before = this.hp[side][idx]!;
        const after = Math.min(100, before + sk.power);
        this.hp[side][idx] = after;
        heals.push({ side, idx, hp: after, dmg: before - after });
      }
    return { blows: merge(blows), heals };
  }

  /** The end: the losers fall (or stop at the `endure` HP), everyone else keeps their HP. */
  final(): { ally: number[]; enemy: number[] } {
    const o = { ally: this.hp.ally.slice(), enemy: this.hp.enemy.slice() };
    o[this.loser].fill(this.endure ?? 0);
    return o;
  }

  private apply(h: BattleHit): Blow | null {
    const prev = this.track[h.side][h.idx] ?? 100;
    this.track[h.side][h.idx] = h.hp;
    let d = Math.max(0, prev - h.hp);
    let idx = h.idx;
    if ((this.hp[h.side][idx] ?? 0) <= 0) {
      // down on screen already (a skill got there first): the blow lands on someone standing
      const alive = this.alive(h.side);
      if (!alive.length) return null;
      idx = alive[h.idx % alive.length]!;
    }
    if (this.guard[h.side] > 0) {
      this.guard[h.side]--;
      d *= 0.5;
    }
    return this.hurt(h.side, idx, d);
  }

  private hurt(side: Side, idx: number, d: number): Blow {
    const before = this.hp[side][idx]!;
    const floor =
      side === this.winner
        ? Math.min(before, WIN_FLOOR)
        : this.endure !== null
          ? Math.min(before, this.endure)
          : 0;
    const after = Math.max(floor, Math.round((before - d) * 10) / 10);
    this.hp[side][idx] = after;
    return { side, idx, hp: after, dmg: before - after };
  }
}

/** One blow per squad: the last HP and the summed damage. */
function merge(bs: Blow[]): Blow[] {
  const m = new Map<string, Blow>();
  for (const b of bs) {
    const k = b.side + b.idx;
    const o = m.get(k);
    if (o) {
      o.hp = b.hp;
      o.dmg += b.dmg;
    } else m.set(k, { ...b });
  }
  return [...m.values()];
}
