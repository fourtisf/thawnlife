import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '@thawline/content';
import { SIGNIN_DAYS } from '@thawline/shared';
import { guideCard, guideSeen, type GuideStep } from '../src/hud/screens/guide';
import { heroGuide, signinHero } from '../src/hud/screens/heroes';
import type { KeyValueStore } from '../src/net/storage';

const memStore = (): KeyValueStore => {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
};

describe('how-it-works card', () => {
  const steps: GuideStep[] = [
    { ic: '1', text: 'Recruit <b>now</b>', go: 'rec' },
    { ic: '2', text: 'Sign in', go: 'sign', done: true },
    { ic: '3', text: 'Read this' },
  ];

  it('shows numbered steps, GO only where there is one to take, and escapes the text', () => {
    const html = guideCard('t1', 'How', steps, memStore());
    expect(html).toContain('data-gd="t1"');
    expect(html).toContain('data-gd-go="rec"');
    // a step already done shows a tick and no GO
    expect(html).not.toContain('data-gd-go="sign"');
    expect(html).toContain('✓');
    expect(html).toContain('Recruit &lt;b&gt;now&lt;/b&gt;');
    expect(html).toContain('data-gd-ok="t1"');
  });

  it('folds into a bar once seen', () => {
    const store = memStore();
    expect(guideSeen('t2', store)).toBe(false);
    store.set('thawline.guide.t2', '1');
    expect(guideSeen('t2', store)).toBe(true);
    const html = guideCard('t2', 'How', steps, store);
    expect(html).toContain('data-gd-open="t2"');
    expect(html).not.toContain('<ol>');
  });
});

describe('how to get heroes', () => {
  it('names the sign-in hero and ticks that step once the 7 days are claimed', () => {
    const sh = signinHero();
    expect(sh).not.toBeNull();
    const fresh = heroGuide(0);
    expect(fresh[0]?.go).toBe('rec');
    const sign = fresh.find((s) => s.go === 'sign')!;
    expect(sign.text).toContain(GAME_DATA.heroes[sh!].name);
    expect(sign.done).toBe(false);
    expect(heroGuide(SIGNIN_DAYS()).find((s) => s.go === 'sign')?.done).toBe(true);
  });
});
