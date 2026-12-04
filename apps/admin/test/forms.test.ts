import { describe, expect, it } from 'vitest';
import { FormError, parseMail, parseReward, parseState, parseUtc } from '../lib/forms';

const form = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });

describe('forms', () => {
  it('reads attachments, skipping blanks and zeros', () => {
    expect(parseReward(form({ r_g: '1,000', r_w: '', r_c: '0', r_s5: ' 3 ' }))).toEqual({ g: 1000, s5: 3 });
    expect(parseReward(form({}))).toBeNull();
    expect(() => parseReward(form({ r_g: '-5' }))).toThrow(FormError);
    expect(() => parseReward(form({ r_g: '1.5' }))).toThrow('whole numbers');
    expect(() => parseReward(form({ r_g: '100001' }))).toThrow('at most 100000');
  });

  it('checks mail text, the state and UTC times', () => {
    expect(parseMail(form({ title: ' Hi ', body: 'There', r_g: '5' }))).toEqual({
      title: 'Hi',
      body: 'There',
      reward: { g: 5 },
    });
    expect(() => parseMail(form({ title: '', body: 'x' }))).toThrow('Title');
    expect(() => parseMail(form({ title: 'x', body: 'y'.repeat(2001) }))).toThrow('Message');
    expect(parseState(form({ stateId: '' }))).toBeNull();
    expect(parseState(form({ stateId: '12' }))).toBe(12);
    expect(() => parseState(form({ stateId: '0' }))).toThrow(FormError);
    expect(parseUtc(form({ until: '2031-06-12T09:30' }), 'until')).toBe(Date.UTC(2031, 5, 12, 9, 30));
    expect(parseUtc(form({ until: '' }), 'until')).toBeNull();
    expect(() => parseUtc(form({ until: 'soon' }), 'until')).toThrow(FormError);
  });
});
