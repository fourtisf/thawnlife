import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '@thawline/content';

describe('game package', () => {
  it('resolves content', () => {
    expect(GAME_DATA.meta.grid).toEqual({ tile: 24, cols: 104, rows: 78 });
  });
});
