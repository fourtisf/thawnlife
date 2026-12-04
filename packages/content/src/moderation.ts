/**
 * Moderation of player text (M8; App Store 1.2 and Play's user-generated content policy): words
 * chat masks and names may not contain, report reasons and limits. English and Indonesian. Ops add
 * words without a deploy in the admin dashboard (live config `words`).
 *
 * Entries are lower case. The filter folds look-alike characters (`0→o`, `1→i`, `@→a`, `$→s`, …),
 * drops accents and repeated letters (`fuuuck`), and joins spelled-out letters (`f.u.c.k`) before
 * matching, so the lists need only the plain spelling.
 */
export const MODERATION = {
  /** Matched as whole words only: short words that also occur inside innocent ones. */
  words: [
    // English
    'ass',
    'arse',
    'cock',
    'cum',
    'dick',
    'fag',
    'kike',
    'kys',
    'nazi',
    'prick',
    'pussy',
    'rape',
    'raping',
    'spic',
    'tit',
    'tits',
    'chink',
    // Indonesian
    'anjing',
    'anjir',
    'asu',
    'bego',
    'goblok',
    'jancok',
    'jancuk',
    'kampret',
    'kontol',
    'lonte',
    'memek',
    'ngentot',
    'pantek',
    'pepek',
    'perek',
    'tai',
    'tahi',
    'tolol',
    'bangsat',
    'bajingan',
    'pelacur',
    'jembut',
    'coli',
    'ngewe',
  ],
  /** Matched anywhere in a word: distinctive enough not to hit innocent words. */
  stems: [
    'fuck',
    'shit',
    'bitch',
    'cunt',
    'asshole',
    'bastard',
    'whore',
    'slut',
    'nigger',
    'nigga',
    'faggot',
    'retard',
    'porn',
    'dildo',
    'twat',
    'wank',
    'tranny',
    'motherf',
    'dickhead',
    'kontol',
    'ngentot',
    'memek',
    'jancok',
    'bangsat',
  ],
  /** Innocent words a stem would hit (the Scunthorpe problem). */
  allow: ['scunthorpe', 'shiitake', 'shitake', 'cocktail', 'cockpit', 'peacock', 'hancock', 'dickens'],
  report: {
    reasons: ['spam', 'abuse', 'hate', 'sexual', 'cheating', 'name', 'other'] as const,
    /** Reports one player may file per UTC day. */
    perDay: 20,
    /** Longest note a reporter may add. */
    noteMax: 300,
  },
  /** Players one player may block. */
  blockMax: 100,
  /** Live-config extra words: at most this many, each at most `extraLen` characters. */
  extraMax: 500,
  extraLen: 32,
} as const;

export type ReportReason = (typeof MODERATION.report.reasons)[number];
export type ReportKind = 'chat' | 'player' | 'alliance';
