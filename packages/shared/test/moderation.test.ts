import { describe, expect, it } from 'vitest';
import { MODERATION } from '@thawline/content';
import { DEFAULT_WORDS, compileWords, isCleanText, maskText, withExtra } from '../src/moderation/filter';

describe('chat filter', () => {
  it('masks listed words, one asterisk per character, and leaves the rest alone', () => {
    expect(maskText('what the fuck is this')).toBe('what the **** is this');
    expect(maskText('dasar goblok kau')).toBe('dasar ****** kau');
    expect(maskText('nice shot, chief!')).toBe('nice shot, chief!');
  });

  it('sees through case, accents, look-alikes, repeats and spelled-out letters', () => {
    expect(maskText('FUCK')).toBe('****');
    expect(maskText('fúck')).toBe('****');
    expect(maskText('sh!t happens')).toBe('**** happens');
    expect(maskText('$h1t')).toBe('****');
    expect(maskText('fuuuuck')).toBe('*******');
    expect(maskText('f.u.c.k off')).toBe('******* off');
    expect(maskText('a n j i n g')).toBe('* * * * * *');
    expect(maskText('motherfuckers')).toBe('*************');
    expect(maskText('k0nt0l')).toBe('******');
  });

  it('matches short words only as whole words', () => {
    // `ass` and `tai` sit inside innocent words in both languages
    expect(maskText('a classic assassin pass')).toBe('a classic assassin pass');
    expect(maskText('detail retail tail')).toBe('detail retail tail');
    expect(maskText('asuransi')).toBe('asuransi');
    expect(maskText('kick his ass')).toBe('kick his ***');
    expect(maskText('asss')).toBe('****');
    // `as` is not `ass` with its repeat dropped
    expect(maskText('as good as it gets')).toBe('as good as it gets');
    // a word of 4+ letters is still caught with repeats
    expect(maskText('diiick')).toBe('******');
  });

  it('keeps allowed words that contain a stem', () => {
    expect(maskText('Scunthorpe shiitake cocktail at the cockpit')).toBe(
      'Scunthorpe shiitake cocktail at the cockpit',
    );
  });

  it('keeps emoji and other scripts intact', () => {
    const s = 'gg 🔥 ありがとう шикарно';
    expect(maskText(s)).toBe(s);
    expect(maskText('🔥fuck🔥')).toBe('🔥****🔥');
  });
});

describe('names', () => {
  it('refuses names with listed words, run together or not', () => {
    expect(isCleanText('Frost Chief')).toBe(true);
    expect(isCleanText('Bram_42')).toBe(true);
    expect(isCleanText('BigFuckChief')).toBe(false);
    expect(isCleanText('Kontol Raja')).toBe(false);
    expect(isCleanText('n1gg3r')).toBe(false);
    expect(isCleanText('Classy Bass')).toBe(true);
  });
});

describe('word lists', () => {
  it('adds the admin extras: plain entries whole, `*` entries anywhere', () => {
    const list = withExtra(DEFAULT_WORDS, ['grief', 'scam*']);
    expect(maskText('no grief here', list)).toBe('no ***** here');
    expect(maskText('griefer', list)).toBe('griefer');
    expect(maskText('total scammers', list)).toBe('total ********');
    expect(withExtra(DEFAULT_WORDS, [])).toBe(DEFAULT_WORDS);
  });

  it('compiles every content entry (nothing too short to match)', () => {
    expect(DEFAULT_WORDS.words.size).toBe(new Set(MODERATION.words).size);
    expect(DEFAULT_WORDS.stems.length).toBe(new Set(MODERATION.stems).size);
    for (const w of MODERATION.words) expect(isCleanText(w)).toBe(false);
    for (const w of MODERATION.stems) expect(isCleanText(w)).toBe(false);
    for (const w of MODERATION.allow) expect(isCleanText(w)).toBe(true);
    const tiny = compileWords(['a', 'ok'], ['ab']);
    expect([...tiny.words]).toEqual(['ok']);
    expect(tiny.stems).toEqual([]);
  });
});
