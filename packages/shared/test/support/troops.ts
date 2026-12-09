/**
 * The prototype keeps four troop tiers and starts players with 60 / 40 / 40 Recruits; the game
 * has six tiers and a bigger starter army. Parity tests compare in the prototype's shape.
 */
import { fitTroops, type Troops } from '../../src/index';

/** The prototype's four tiers of an army. */
export const four = (tr: Troops): Troops => ({
  shield: tr.shield.slice(0, 4),
  lance: tr.lance.slice(0, 4),
  bow: tr.bow.slice(0, 4),
});

/** The prototype's starter army, in its four-tier shape. */
export const protoStarter = (): Troops => ({
  shield: [60, 0, 0, 0],
  lance: [40, 0, 0, 0],
  bow: [40, 0, 0, 0],
});

/** The prototype's starter army in the game's six-tier shape. */
export const protoStarter6 = (): Troops => fitTroops(protoStarter());
