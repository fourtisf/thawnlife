import { describe, expect, it } from 'vitest';
import { CITY_PLOTS } from '@thawline/content';
import { buildingAct, buildingActNow } from '../src/hud/model';

describe('building actions', () => {
  it('lets every army building recruit, and the Hero Hall, Medic Tent, Lab and fishing hut act', () => {
    expect(buildingAct('camp')).toBe('recruit');
    expect(buildingAct('yard')).toBe('recruit');
    expect(buildingAct('barracks')).toBe('recruit');
    expect(buildingAct('herohall')).toBe('heroes');
    expect(buildingAct('medtent')).toBe('heal');
    expect(buildingAct('lab')).toBe('research');
    expect(buildingAct('fish')).toBe('fish');
    for (const k of ['sawmill', 'shelter', 'tower', 'palisade', 'hunter']) expect(buildingAct(k)).toBeNull();
    // each kind it names is a real plot
    const kinds = new Set(CITY_PLOTS.map((p) => p.kind as string));
    for (const k of ['camp', 'yard', 'barracks', 'herohall', 'medtent', 'lab', 'fish'])
      expect(kinds.has(k), k).toBe(true);
  });

  it('waits for an army building to stand before it recruits', () => {
    expect(buildingActNow({ kind: 'yard', built: false })).toBeNull();
    expect(buildingActNow({ kind: 'yard', built: true })).toBe('recruit');
    expect(buildingActNow({ kind: 'herohall', built: false })).toBeNull();
    expect(buildingActNow({ kind: 'lab', built: false })).toBe('research');
  });
});
