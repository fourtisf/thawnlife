import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GAME_DATA } from '../src';
import { GameDataSchema } from '../src/schema';

describe('GAME_DATA', () => {
  it('matches docs/GAME_DATA.json exactly', () => {
    const raw = JSON.parse(readFileSync(resolve(__dirname, '../../../docs/GAME_DATA.json'), 'utf8'));
    expect(GAME_DATA).toEqual(raw);
  });
  it('validates against the schema', () => {
    expect(GameDataSchema.safeParse(GAME_DATA).success).toBe(true);
  });
  it('has 43 quests, 15 heroes, 6 troop tiers, 8 laws, 5 story chapters', () => {
    expect(GAME_DATA.quests).toHaveLength(43);
    expect(Object.keys(GAME_DATA.heroes)).toHaveLength(15);
    expect(GAME_DATA.troops.tiers).toHaveLength(6);
    expect(GAME_DATA.laws).toHaveLength(8);
    expect(GAME_DATA.story).toHaveLength(5);
  });
  it('gacha odds sum to 1', () => {
    const g = GAME_DATA.heroRules.gacha;
    expect(g.SSR + g.SR + g.R).toBeCloseTo(1, 10);
  });
});
