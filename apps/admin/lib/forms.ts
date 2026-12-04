/** Form parsing for the server actions (pure, tested). The API validates again. */

/** Items an admin can attach (same keys and limits as the API's `Attach`). */
export const ATTACH_LIMITS = {
  g: 100_000,
  w: 10_000_000,
  c: 10_000_000,
  m: 10_000_000,
  a: 100_000,
  t: 100_000,
  s5: 1000,
  s60: 1000,
  pf: 100_000,
  tok: 100_000,
  bait: 1000,
} as const;
export type AttachKey = keyof typeof ATTACH_LIMITS;
export const ATTACH_LABELS: Record<AttachKey, string> = {
  g: 'Gems',
  w: 'Wood',
  c: 'Coal',
  m: 'Meat',
  a: 'Alloy',
  t: 'Hero tomes',
  s5: '5-min speedups',
  s60: '60-min speedups',
  pf: 'Pet food',
  tok: 'Festival tokens',
  bait: 'Bait',
};

export class FormError extends Error {}

type Fields = { get(name: string): FormDataEntryValue | null };

const text = (f: Fields, k: string): string => {
  const v = f.get(k);
  return typeof v === 'string' ? v.trim() : '';
};

/** The attachment fields (`r_<key>`), blanks and zeros left out; null when nothing is attached. */
export function parseReward(f: Fields): Partial<Record<AttachKey, number>> | null {
  const out: Partial<Record<AttachKey, number>> = {};
  for (const k of Object.keys(ATTACH_LIMITS) as AttachKey[]) {
    const raw = text(f, 'r_' + k).replace(/[\s,_]/g, '');
    if (!raw) continue;
    if (!/^\d+$/.test(raw)) throw new FormError(`${ATTACH_LABELS[k]}: whole numbers only`);
    const n = Number(raw);
    if (n > ATTACH_LIMITS[k]) throw new FormError(`${ATTACH_LABELS[k]}: at most ${ATTACH_LIMITS[k]}`);
    if (n > 0) out[k] = n;
  }
  return Object.keys(out).length ? out : null;
}

export function parseMail(f: Fields): {
  title: string;
  body: string;
  reward: ReturnType<typeof parseReward>;
} {
  const title = text(f, 'title');
  const body = text(f, 'body');
  if (!title || title.length > 120) throw new FormError('Title: 1 to 120 characters');
  if (!body || body.length > 2000) throw new FormError('Message: 1 to 2000 characters');
  return { title, body, reward: parseReward(f) };
}

/** A state number, or null for every state. */
export function parseState(f: Fields): number | null {
  const s = text(f, 'stateId');
  if (!s) return null;
  if (!/^\d+$/.test(s) || Number(s) < 1) throw new FormError('State: a number from 1');
  return Number(s);
}

/** `datetime-local` (read as UTC) to epoch ms, or null when empty. */
export function parseUtc(f: Fields, k: string): number | null {
  const s = text(f, k);
  if (!s) return null;
  const t = Date.parse(s.length === 16 ? s + ':00Z' : s);
  if (Number.isNaN(t)) throw new FormError('Date: use YYYY-MM-DDTHH:MM (UTC)');
  return t;
}
