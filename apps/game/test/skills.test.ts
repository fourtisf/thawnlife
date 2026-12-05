import { describe, expect, it } from 'vitest';
import {
  FIGHT_CROWD,
  STORM_SOON_SEC,
  skillHints,
  skillInfo,
  ultUse,
  type SkillCtx,
} from '../src/hud/skill-model';

/** A quiet moment: every skill ready, nothing going on. */
const calm = (o: Partial<SkillCtx> = {}): SkillCtx => ({
  ready: { flare: true, over: true, ult: true },
  hero: 'sera',
  near: 0,
  around: 0,
  colossus: false,
  storm: false,
  stormIn: 300,
  overdrive: false,
  coal: 200,
  fuel: 20,
  fuelMax: 30,
  hp: 1,
  sick: 0,
  building: false,
  ...o,
});
const ids = (s: SkillCtx) => skillHints(s).map((h) => h.id);

describe('skill hints', () => {
  it('say nothing when nothing is going on', () => {
    expect(skillHints(calm())).toEqual([]);
  });

  it('BLAST when an enemy is in reach, first of all, and only when ready', () => {
    const h = skillHints(calm({ near: 1, around: 1 }));
    expect(h[0]).toEqual({ id: 'flare', why: 'Enemies close — tap BLAST!' });
    expect(ids(calm({ near: 1, ready: { flare: false, over: true, ult: true } }))).toEqual([]);
  });

  it('HEAT UP in a blizzard or just before one, with coal, not while it is already on', () => {
    expect(skillHints(calm({ storm: true, stormIn: 0 }))).toEqual([
      { id: 'over', why: 'Blizzard! Tap HEAT UP to keep the city warm' },
    ]);
    expect(ids(calm({ stormIn: STORM_SOON_SEC }))).toEqual(['over']);
    expect(ids(calm({ stormIn: STORM_SOON_SEC + 5 }))).toEqual([]);
    expect(ids(calm({ storm: true, overdrive: true }))).toEqual([]);
    expect(ids(calm({ storm: true, coal: 0, fuel: 0 }))).toEqual([]);
  });

  it('the hero skill when it fits the hero: a crowd, low HP or sickness, an empty furnace, builds', () => {
    expect(ids(calm({ around: FIGHT_CROWD - 1 }))).toEqual([]);
    expect(skillHints(calm({ around: FIGHT_CROWD }))).toEqual([
      { id: 'ult', why: 'Lots of enemies — use FIRESTORM!' },
    ]);
    expect(ids(calm({ colossus: true }))).toEqual(['ult']);
    expect(ids(calm({ hero: 'lyra', around: 9 }))).toEqual([]);
    expect(ids(calm({ hero: 'lyra', hp: 0.4 }))).toEqual(['ult']);
    expect(ids(calm({ hero: 'lyra', sick: 2 }))).toEqual(['ult']);
    expect(ids(calm({ hero: 'oren', fuel: 5 }))).toEqual(['ult']);
    expect(ids(calm({ hero: 'oren', fuel: 25 }))).toEqual([]);
    expect(ids(calm({ hero: 'dax', building: true }))).toEqual(['ult']);
    expect(ids(calm({ hero: null, around: 9, colossus: true }))).toEqual([]);
  });

  it('most urgent first when several fit', () => {
    expect(ids(calm({ near: 4, around: 4, storm: true }))).toEqual(['flare', 'ult', 'over']);
  });
});

describe('skill info', () => {
  it('says what each skill does and when to use it, with its cooldown now', () => {
    const b = skillInfo('flare', null, 7);
    expect(b.title).toBe('BLAST');
    expect(b.what).toContain('Ready again after 7s');
    expect(b.when).toMatch(/get close/);
    expect(skillInfo('over', null, 25).when).toMatch(/blizzard/);
    const ult = skillInfo('ult', 'oren', 18);
    expect(ult.title).toBe('FUEL');
    expect(ult.what).toMatch(/^Fuel: /);
    expect(ult.when).toMatch(/out of fuel/);
    expect(skillInfo('ult', null, 18)).toMatchObject({ title: 'HERO', when: '' });
    expect(['sera', 'kaia', 'bram', 'nika'].map(ultUse)).toEqual(['fight', 'fight', 'fight', 'fight']);
  });
});
