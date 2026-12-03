/**
 * Titan rally battle (M5). Every member's troops fight the titan together with the leader's bonus
 * (prototype `arrive` for `kind === 'rally'`). The outcome is computed once, under the rally's
 * lock, and every member's city applies the same result (`RallyResult`) to its own march.
 */
import {
  addTroops,
  cloneTroops,
  cutTroops,
  emptyTroops,
  fight,
  troopPow,
  type Bonus,
  type Troops,
} from '../army/rules';
import { titanArmy, titanMaxHp } from '../world/rules';
import type { RallyResult } from '../world/state';
import { rallyDamage, rallyReward, rallyTier } from './rules';

export interface TitanState {
  lv: number;
  hp: number;
}

export interface RallyBattle {
  result: RallyResult;
  /** The titan after the hit: a kill levels it up at full HP (prototype). */
  titan: TitanState;
}

export function rallyBattle(members: Troops[], bonus: Bonus, titan: TitanState, at: number): RallyBattle {
  const mine = emptyTroops();
  for (const t of members) addTroops(mine, t);
  const enemy = titanArmy(titan.lv);
  const r = fight(cloneTroops(mine), enemy, bonus, { atk: 1, hp: 1 });
  const dmg = rallyDamage(r);
  const maxHp = titanMaxHp(titan.lv);
  const hpLeft = Math.max(0, titan.hp - dmg);
  const kill = hpLeft <= 0;
  const tier = rallyTier(dmg);
  const result: RallyResult = {
    at,
    win: r.win,
    dmg,
    tier,
    kill,
    lossA: r.lossA,
    titanLv: titan.lv,
    hpLeft,
    maxHp,
    enemy,
    lostEnemy: cutTroops(cloneTroops(enemy), r.lossD),
    totalPow: troopPow(mine),
    enemyPow: troopPow(enemy),
    members: members.length,
    reward: rallyReward(tier, kill),
  };
  return {
    result,
    titan: kill ? { lv: titan.lv + 1, hp: titanMaxHp(titan.lv + 1) } : { lv: titan.lv, hp: hpLeft },
  };
}
