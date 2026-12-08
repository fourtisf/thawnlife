import { describe, expect, it } from 'vitest';
import { emptyTroops, grantHero, newArmy, stagePow, type HeroId } from '@thawline/shared';
import {
  SQUAD_HP,
  beastShares,
  beastSquad,
  heroShares,
  lineupView,
  splitTroops,
  squadKey,
  squadNums,
} from '../src/hud/army-model';
import { paintSquadScene, parseSquad, strikeAt } from '../src/render/painters/squad-scene';

const T0 = 1_780_000_000_000;

function army(ids: HeroId[] = ['bram', 'sera', 'nika']) {
  const A = newArmy(T0);
  for (const id of ids) grantHero(A, id);
  A.team = ids.slice();
  A.troops = emptyTroops();
  return A;
}

/** A 2D context that only counts what is drawn. */
function fakeCtx() {
  const log = { ops: 0, lighter: 0 };
  const grad = { addColorStop: () => undefined };
  const state: Record<string | symbol, unknown> = { globalAlpha: 1, globalCompositeOperation: 'source-over' };
  const g = new Proxy(state, {
    get(t, k) {
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
      if (k in t) return t[k];
      return () => {
        log.ops++;
      };
    },
    set(t, k, v) {
      if (k === 'globalCompositeOperation' && v === 'lighter') log.lighter++;
      t[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, log };
}

describe('battle numbers on the prep sheet', () => {
  it('damage and HP grow with power; HP is what the battle stage counts down', () => {
    expect(squadNums(100, 7)).toEqual({ pow: 100, atk: 80, hp: 100 * SQUAD_HP, troops: 7 });
    expect(squadNums(0, 0)).toMatchObject({ atk: 1, hp: 10, troops: 0 });
  });

  it('each squad takes its share of its side: heroes by their power, the titan more than a wolf', () => {
    const A = army();
    const h = heroShares(A, A.team);
    expect(h.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(h[1]).toBeGreaterThan(h[0]!); // Sera (SSR) is stronger than Bram
    const b = beastShares(5); // titan, wraith, wolf
    expect(b.reduce((a, c) => a + c, 0)).toBeCloseTo(1, 9);
    expect(b[0]).toBeGreaterThan(b[1]!);
    expect(b[1]).toBeGreaterThan(b[2]!);
    expect(beastShares(2)).toEqual([1 / 3, 1 / 3, 1 / 3]);
  });

  it('two heroes on the same troops share them out', () => {
    const A = army();
    A.troops.shield[0] = 30;
    A.troops.lance[1] = 13;
    // Bram leads Shieldwall, Sera and Nika Lancers by nature
    expect(splitTroops(A, A.team)).toEqual([30, 7, 6]);
    A.troops.lance[1] = 0;
    expect(splitTroops(A, A.team)).toEqual([30, 0, 0]);
  });

  it('the lineup view carries every squad numbers and its scene', () => {
    const A = army();
    A.troops.shield[0] = 30;
    A.troops.lance[1] = 12;
    const v = lineupView(A, A.team, {}, 5);
    const allyHp = v.slots.reduce((s, x) => s + x.nums.hp, 0);
    expect(Math.abs(allyHp - v.pow * SQUAD_HP)).toBeLessThanOrEqual(3);
    expect(v.slots.map((s) => s.nums.troops)).toEqual([30, 6, 6]);
    const foeHp = v.beasts.reduce((s, x) => s + x.nums.hp, 0);
    expect(Math.abs(foeHp - stagePow(5) * SQUAD_HP)).toBeLessThanOrEqual(3);
    expect(v.beasts.map((b) => b.nums.troops)).toEqual(
      (['titan', 'wraith', 'wolf'] as const).map((k) => beastSquad(k, 5).size),
    );
    expect(v.beasts[0]!.nums.atk).toBeGreaterThan(v.beasts[2]!.nums.atk);
    expect(v.slots[0]!.scene).toMatch(/^ally\|bram\|shield\|0\|\d$/);
    expect(v.beasts[0]!.scene).toMatch(/^enemy\|titan\|golem\|0\|\d$/);
    // a hero leading a type the player has none of stands alone
    const w = lineupView(A, A.team, { nika: 'bow' }, 5);
    expect(w.slots[2]!.nums.troops).toBe(0);
    expect(w.slots[2]!.scene.endsWith('|0')).toBe(true);
  });
});

describe('the squad scenes', () => {
  it('reads its value and caps the soldiers drawn', () => {
    expect(squadKey('enemy', beastSquad('wolf', 3))).toBe('enemy|wolf|wolf|0|3');
    expect(parseSquad('ally|nika|lance|2|9')).toEqual({
      side: 'ally',
      lead: 'nika',
      troop: 'lance',
      tier: 2,
      men: 5,
    });
    expect(parseSquad('???')).toMatchObject({ side: 'ally', lead: 'bram', troop: 'shield', men: 0 });
  });

  it('strikes once a cycle, never in the still pose, soldiers a little after their leader', () => {
    expect(strikeAt(0, 0)).toBe(-1);
    const hits: number[] = [];
    for (let t = 0.05; t < 4.6; t += 0.05) if (strikeAt(t, 0) >= 0) hits.push(t);
    expect(hits.length).toBeGreaterThan(10);
    expect(hits.length).toBeLessThan(25);
    const first = hits[0]!;
    expect(strikeAt(first, 0, 0.3)).toBe(-1);
    expect(strikeAt(first + 0.3, 0, 0.3)).toBeGreaterThanOrEqual(0);
  });

  it('paints a hero with their troops and a beast with its pack, with a blow in mid-strike', () => {
    for (const v of [
      'ally|bram|shield|1|5',
      'ally|sera|bow|3|2',
      'ally|nika|lance|0|0',
      'enemy|wolf|wolf|0|3',
      'enemy|titan|golem|0|4',
      'enemy|wraith|wisp|0|4',
    ]) {
      const s = parseSquad(v);
      const idle = fakeCtx();
      paintSquadScene(idle.g, s, 0, 0);
      expect(idle.log.ops).toBeGreaterThan(40);
      // find a moment mid-strike: the blow's picture adds light
      let t = 0.05;
      while (strikeAt(t, 0) < 0.55) t += 0.02;
      const hit = fakeCtx();
      paintSquadScene(hit.g, s, t, 0);
      expect(hit.log.lighter).toBeGreaterThan(idle.log.lighter);
    }
  });
});
