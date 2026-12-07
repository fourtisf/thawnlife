import { describe, expect, it } from 'vitest';
import { ARMY, t } from '@thawline/content';
import { emptyTroops, grantHero, mulberry32, newArmy, type HeroId } from '@thawline/shared';
import { battleScript, bestTroops, heroSquad, lineupView, troopTier } from '../src/hud/army-model';
import { ARMY_SKILLS, BattleReplay, HERO_SKILLS, WIN_FLOOR, type SkillDef } from '../src/hud/battle-replay';

const T0 = 1_780_000_000_000;

function army(ids: HeroId[] = ['bram', 'sera', 'nika']) {
  const A = newArmy(T0);
  for (const id of ids) grantHero(A, id);
  A.team = ids.slice();
  A.troops = emptyTroops();
  return A;
}

/** Plays a replay to the end, casting `skills` (by the ally side) every `every` blows. */
function play(r: BattleReplay, skills: SkillDef[] = [], every = 3, seed = 5) {
  const rnd = mulberry32(seed);
  let n = 0;
  let k = 0;
  while (!r.done) {
    if (skills.length && ++n % every === 0) r.cast('ally', skills[k++ % skills.length]!, rnd);
    r.next();
  }
  return r.final();
}

describe('the prep sheet', () => {
  it('shows the beasts, what beats each, and the counter bonus of the picked troops', () => {
    const A = army();
    A.troops.shield[0] = 30;
    A.troops.lance[1] = 12;
    // stage 5: titan, wraith, wolf → Crossbows, Lancers, Shieldwall
    const v = lineupView(A, A.team, {}, 5);
    expect(v.boss).toBe(true);
    expect(v.beasts.map((b) => [b.kind, b.weak])).toEqual([
      ['titan', 'bow'],
      ['wraith', 'lance'],
      ['wolf', 'shield'],
    ]);
    expect(v.counts).toEqual({ shield: 30, lance: 12, bow: 0 });
    // Bram leads Shieldwall, Sera and Nika Lancers by nature
    expect(v.slots.map((s) => [s.id, s.troop, s.counter])).toEqual([
      ['bram', 'shield', true],
      ['sera', 'lance', true],
      ['nika', 'lance', true],
    ]);
    expect(v.beasts.map((b) => b.covered)).toEqual([false, true, true]);
    expect(v.bonus).toBe(Math.round(ARMY.lineup.counterBonus * (2 / 3) * 100));
    // a pick on the sheet (not saved): Nika to Crossbows, but there are none, so it counts for nothing
    const w = lineupView(A, A.team, { nika: 'bow' }, 5);
    expect(w.slots[2]).toMatchObject({ troop: 'bow', has: false, counter: false });
    expect(w.bonus).toBe(v.bonus);
    A.troops.bow[0] = 5;
    const x = lineupView(A, A.team, { nika: 'bow' }, 5);
    expect(x.bonus).toBe(Math.round(ARMY.lineup.counterBonus * 100));
    expect(x.pow).toBeGreaterThan(v.pow);
    expect(x.chance).toBeGreaterThanOrEqual(v.chance);
    // nothing saved yet
    expect(A.lineup).toEqual({});
  });

  it('best pick covers every beast it can, with each hero on their own troops first', () => {
    const A = army();
    A.troops.shield[0] = 10;
    A.troops.lance[0] = 10;
    A.troops.bow[0] = 10;
    const best = bestTroops(A, A.team, 5);
    expect(new Set(Object.values(best))).toEqual(new Set(['shield', 'lance', 'bow']));
    expect(best.bram).toBe('shield');
    expect(lineupView(A, A.team, best, 5).bonus).toBe(Math.round(ARMY.lineup.counterBonus * 100));
    // wolves only: one hero on Shieldwall; a hero whose troops are empty takes the biggest type
    A.troops = emptyTroops();
    A.troops.shield[0] = 4;
    A.troops.bow[0] = 9;
    const b2 = bestTroops(A, A.team, 2);
    expect(b2.bram).toBe('shield');
    expect(b2.sera).toBe('bow');
    expect(b2.nika).toBe('bow');
  });

  it('the squad on the battle stage follows the saved troops, in the best tier owned', () => {
    const A = army();
    A.troops.bow[0] = 3;
    A.troops.bow[2] = 3;
    A.lineup = { sera: 'bow' };
    expect(troopTier(A, 'bow')).toBe(2);
    expect(heroSquad(A, 'sera')).toMatchObject({ troop: 'bow', tier: 2 });
  });
});

describe('battle skills', () => {
  it('every hero and troop type has a skill with a name and a line on what it does', () => {
    for (const sk of [...Object.values(HERO_SKILLS), ...Object.values(ARMY_SKILLS)]) {
      expect(t(`army.skill.${sk.id}` as Parameters<typeof t>[0])).not.toMatch(/^army\./);
      expect(t(`army.skill.${sk.id}.d` as Parameters<typeof t>[0])).not.toMatch(/^army\./);
      expect(sk.charge).toBeGreaterThan(0);
    }
  });

  it('a replay without skills plays the script blow by blow and ends as the rules decided', () => {
    for (const [seed, win] of [
      [11, true],
      [12, false],
      [13, true],
    ] as const) {
      const s = battleScript(seed, win, 3, 3);
      const r = new BattleReplay(s.hits, win, 3, 3);
      const fin = play(r);
      expect(fin[r.loser]).toEqual([0, 0, 0]);
      for (const v of fin[r.winner]) expect(v).toBeGreaterThanOrEqual(WIN_FLOOR);
    }
  });

  it('skills never change the result: the losers fall, the winners stand', () => {
    const all = [...Object.values(HERO_SKILLS), ...Object.values(ARMY_SKILLS)];
    for (let seed = 1; seed <= 40; seed++) {
      const win = seed % 3 !== 0;
      const s = battleScript(seed * 97, win, 3, 3);
      const r = new BattleReplay(s.hits, win, 3, 3);
      const fin = play(r, all, 2, seed);
      expect(fin[r.loser]).toEqual([0, 0, 0]);
      for (const v of fin[r.winner]) expect(v).toBeGreaterThan(0);
      for (const side of ['ally', 'enemy'] as const)
        for (const v of r.hp[side]) expect(v).toBeLessThanOrEqual(100);
    }
  });

  it('a damage skill lands blows from further down the script at once, so a won fight ends sooner', () => {
    const s = battleScript(4242, true, 3, 3);
    const plain = new BattleReplay(s.hits, true, 3, 3);
    let n0 = 0;
    while (!plain.done) {
      plain.next();
      n0++;
    }
    const fast = new BattleReplay(s.hits, true, 3, 3);
    const left = fast.left;
    const res = fast.cast('ally', HERO_SKILLS.sera, mulberry32(1));
    expect(fast.left).toBeLessThan(left);
    expect(res.blows.length).toBeGreaterThan(0);
    for (const b of res.blows) {
      expect(b.side).toBe('enemy');
      expect(b.dmg).toBeGreaterThan(0);
    }
    let n1 = 0;
    while (!fast.done) {
      fast.next();
      n1++;
    }
    expect(n1).toBeLessThan(n0);
  });

  it('a guard halves the next blows, a heal lifts up to full, a stun pushes the foe back', () => {
    const s = battleScript(99, true, 3, 3);
    // the same blows with and without a guard
    const a = new BattleReplay(s.hits, true, 3, 3);
    const b = new BattleReplay(s.hits, true, 3, 3);
    b.cast('ally', ARMY_SKILLS.shield, mulberry32(2));
    expect(b.guarded('ally')).toBe(ARMY_SKILLS.shield.power);
    let hurtA = 0;
    let hurtB = 0;
    while (!a.done && !b.done) {
      const x = a.next();
      const y = b.next();
      if (x?.side === 'ally') hurtA += x.dmg;
      if (y?.side === 'ally') hurtB += y.dmg;
      if (b.guarded('ally') === 0) break;
    }
    expect(hurtB).toBeLessThanOrEqual(hurtA);
    // a heal: never over 100
    const c = new BattleReplay(s.hits, true, 3, 3);
    while (!c.done && c.hp.ally.every((v) => v > 70)) c.next();
    const healed = c.cast('ally', HERO_SKILLS.lyra, mulberry32(3)).heals;
    expect(healed.length).toBe(c.alive('ally').length);
    for (const h of healed) expect(h.hp).toBeLessThanOrEqual(100);
    // a stun: the foe's next blows on the caster's side move to the end of the script
    const d = new BattleReplay(s.hits, true, 3, 3);
    const before = d.left;
    d.cast('ally', HERO_SKILLS.bram, mulberry32(4));
    expect(d.left).toBe(before - (s.hits.slice().filter((h) => h?.side === 'enemy').length >= 2 ? 2 : 0));
  });
});

describe('battle speed', () => {
  it('cycles 1× → 2× → 3× → 4× → 1×, and 1× is slower than the old pace', async () => {
    const { BATTLE_PACE, BATTLE_SPEEDS, nextSpeed } = await import('../src/hud/screens/battle');
    expect([...BATTLE_SPEEDS]).toEqual([1, 2, 3, 4]);
    expect([1, 2, 3, 4].map(nextSpeed)).toEqual([2, 3, 4, 1]);
    expect(nextSpeed(7)).toBe(1);
    expect(BATTLE_PACE).toBeLessThan(1);
    expect(BATTLE_PACE * 4).toBeGreaterThan(2);
  });
});
