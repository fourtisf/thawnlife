/**
 * Text filter for player text (M8): chat is masked, names with a listed word are refused. Pure and
 * deterministic; the server is the one that applies it (the client may preview it).
 *
 * Matching works on folded tokens: lower case, accents dropped, look-alike characters mapped
 * (`0→o`, `1→i`, `@→a`, `$→s`, …), and spelled-out letters joined (`f.u.c.k`, `f u c k`).
 * - Whole words match the folded token (runs of 3+ letters cut to 2: `asss` → `ass`), or, for
 *   words of 4+ letters, the token with every repeated letter dropped (`diiick` → `dick`).
 * - Stems match anywhere in the token with repeated letters dropped (`fuuuck`, `fuckers`).
 * - Allowed words (the Scunthorpe problem) never match.
 */
import { MODERATION } from '@thawline/content';

export interface WordList {
  /** Folded whole words. */
  words: ReadonlySet<string>;
  /** Whole words of 4+ letters with repeated letters dropped. */
  wordsC: ReadonlySet<string>;
  /** Stems with repeated letters dropped. */
  stems: readonly string[];
  /** Folded allowed words. */
  allow: ReadonlySet<string>;
}

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '!': 'i',
  '|': 'i',
  '3': 'e',
  '4': 'a',
  '@': 'a',
  '5': 's',
  $: 's',
  '7': 't',
  '+': 't',
  '8': 'b',
  '9': 'g',
};
const TOKEN = /[\p{L}\p{N}!|@$+]/u;
const MARKS = /\p{M}/gu;

function foldChar(c: string): string {
  const l = c.toLowerCase();
  return LEET[l] ?? l.normalize('NFKD').replace(MARKS, '');
}
const fold = (s: string): string => Array.from(s).map(foldChar).join('');
const cut2 = (s: string): string => s.replace(/(.)\1{2,}/gu, '$1$1');
const collapse = (s: string): string => s.replace(/(.)\1+/gu, '$1');

/** Build a word list (see the module comment for how each kind matches). */
export function compileWords(
  words: Iterable<string>,
  stems: Iterable<string>,
  allow: Iterable<string> = [],
): WordList {
  const W = new Set<string>();
  const WC = new Set<string>();
  const S = new Set<string>();
  const A = new Set<string>();
  for (const w of words) {
    const f = fold(w.trim());
    if (f.length < 2) continue;
    W.add(f);
    const c = collapse(f);
    if (c.length >= 4) WC.add(c);
  }
  for (const s of stems) {
    const c = collapse(fold(s.trim()));
    if (c.length >= 3) S.add(c);
  }
  for (const a of allow) A.add(fold(a.trim()));
  return { words: W, wordsC: WC, stems: [...S], allow: A };
}

/** The content lists plus words the admin added (`word` whole, `word*` anywhere). */
export function withExtra(base: WordList, extra: readonly string[]): WordList {
  if (!extra.length) return base;
  const more = compileWords(
    extra.filter((w) => !w.endsWith('*')),
    extra.filter((w) => w.endsWith('*')).map((w) => w.slice(0, -1)),
  );
  return {
    words: new Set([...base.words, ...more.words]),
    wordsC: new Set([...base.wordsC, ...more.wordsC]),
    stems: [...new Set([...base.stems, ...more.stems])],
    allow: base.allow,
  };
}

/** The lists from content (`MODERATION`). */
export const DEFAULT_WORDS: WordList = compileWords(MODERATION.words, MODERATION.stems, MODERATION.allow);

interface Span {
  start: number;
  end: number;
  text: string;
}

/** Tokens of `chars` (code points), with runs of single characters joined (`f.u.c.k`). */
function spans(chars: string[]): Span[] {
  const raw: Span[] = [];
  for (let i = 0; i < chars.length;) {
    if (!TOKEN.test(chars[i]!)) {
      i++;
      continue;
    }
    let j = i;
    while (j < chars.length && TOKEN.test(chars[j]!)) j++;
    // a trailing `!` or `|` is punctuation, not a letter
    let e = j;
    while (e > i && (chars[e - 1] === '!' || chars[e - 1] === '|')) e--;
    if (e > i) raw.push({ start: i, end: e, text: chars.slice(i, e).join('') });
    i = j;
  }
  const out: Span[] = [];
  for (let k = 0; k < raw.length;) {
    let m = k;
    while (
      raw[m]!.end - raw[m]!.start === 1 &&
      m + 1 < raw.length &&
      raw[m + 1]!.end - raw[m + 1]!.start === 1 &&
      raw[m + 1]!.start - raw[m]!.end <= 2
    )
      m++;
    if (m > k) {
      out.push({
        start: raw[k]!.start,
        end: raw[m]!.end,
        text: raw
          .slice(k, m + 1)
          .map((x) => x.text)
          .join(''),
      });
      k = m + 1;
    } else out.push(raw[k++]!);
  }
  return out;
}

function hits(token: string, list: WordList): boolean {
  const f = fold(token);
  if (list.allow.has(f)) return false;
  if (list.words.has(cut2(f))) return true;
  const c = collapse(f);
  if (c.length >= 4 && list.wordsC.has(c)) return true;
  return list.stems.some((s) => c.includes(s));
}

/** `text` with every listed word replaced by asterisks (one per character). */
export function maskText(text: string, list: WordList = DEFAULT_WORDS): string {
  const chars = Array.from(text);
  let changed = false;
  for (const s of spans(chars))
    if (hits(s.text, list)) {
      for (let i = s.start; i < s.end; i++) if (chars[i] !== ' ') chars[i] = '*';
      changed = true;
    }
  return changed ? chars.join('') : text;
}

/** True when `text` holds no listed word (names, tags). */
export function isCleanText(text: string, list: WordList = DEFAULT_WORDS): boolean {
  const chars = Array.from(text);
  // names run words together ("BigFuckChief"): the stems catch those, whole words need a boundary
  return !spans(chars).some((s) => hits(s.text, list));
}
