/**
 * Recorded audio: which file plays for each sound id, the music and ambience loops, and the pure
 * rules around them (per-id cooldown, variation, a loader that remembers failures, the choice
 * between a file and the synthesizer). No DOM or Web Audio here, so it is unit-tested in node;
 * `core/audio.ts` plays what this decides and synthesizes any id whose file is missing, still
 * loading or failed to decode. The files live in `public/audio` (served next to index.html and
 * copied into the native apps by `cap sync`); sources and licenses are in docs/AUDIO_CREDITS.md.
 */

export type SfxName =
  | 'chop'
  | 'whoosh'
  | 'creak'
  | 'timber'
  | 'mine'
  | 'feed'
  | 'wood'
  | 'coin'
  | 'fire'
  | 'hit'
  | 'arrow'
  | 'hurt'
  | 'rescue'
  | 'crack'
  | 'chest'
  | 'found'
  | 'build'
  | 'quest'
  | 'upgrade'
  | 'storm'
  | 'flare'
  | 'over'
  | 'ult'
  | 'win'
  | 'victory'
  | 'defeat'
  | 'gacha'
  | 'rare'
  | 'legend'
  | 'ui'
  | 'open'
  | 'close'
  | 'deny'
  | 'done'
  | 'slam'
  | 'zap';

export const SFX_NAMES: readonly SfxName[] = [
  'chop',
  'whoosh',
  'creak',
  'timber',
  'mine',
  'feed',
  'wood',
  'coin',
  'fire',
  'hit',
  'arrow',
  'hurt',
  'rescue',
  'crack',
  'chest',
  'found',
  'build',
  'quest',
  'upgrade',
  'storm',
  'flare',
  'over',
  'ult',
  'win',
  'victory',
  'defeat',
  'gacha',
  'rare',
  'legend',
  'ui',
  'open',
  'close',
  'deny',
  'done',
  'slam',
  'zap',
];

/** Where the files are, relative to index.html (Vite `base: './'`). */
export const AUDIO_DIR = 'audio/';

/** How one sound id plays from files. */
export interface SfxSpec {
  /** Files under `audio/`; one is picked per play (not the same one twice running). */
  readonly files: readonly string[];
  /** Gain 0..1 on top of the master volume. */
  readonly vol: number;
  /** Seconds before this id may sound again; a repeat inside the window is dropped. */
  readonly cooldown: number;
  /** Random playback-rate spread, 1 ± pitch (0 for music-like stings). */
  readonly pitch: number;
  /** Random volume drop, vol × (1 − volVar × r). */
  readonly volVar: number;
  /** Seconds to hold the music down under it (fanfares). */
  readonly duck?: number;
}

const sfx = (
  files: readonly string[],
  vol: number,
  cooldown: number,
  pitch = 0,
  volVar = 0,
  duck?: number,
): SfxSpec => ({ files: files.map((f) => `sfx/${f}.mp3`), vol, cooldown, pitch, volVar, duck });

/**
 * Every id → its recorded sound, or null to keep the synthesizer for it. Variants of one id rotate
 * with a little random pitch and volume so repeated sounds (chops, coins, blows) do not machine-gun.
 */
export const SFX_BANK: Readonly<Record<SfxName, SfxSpec | null>> = {
  ui: sfx(['ui'], 0.55, 0.05, 0.04, 0.1),
  open: sfx(['open'], 0.32, 0.12, 0.03),
  close: sfx(['close'], 0.28, 0.12, 0.03),
  deny: sfx(['deny'], 0.45, 0.25, 0.02),
  chop: sfx(['chop-1', 'chop-2'], 0.6, 0.06, 0.07, 0.15),
  whoosh: sfx(['whoosh-1', 'whoosh-2'], 0.4, 0.06, 0.08, 0.2),
  creak: sfx(['creak'], 0.5, 0.5, 0.05),
  timber: sfx(['timber'], 0.75, 0.4, 0.05),
  mine: sfx(['mine-1', 'mine-2'], 0.55, 0.06, 0.08, 0.15),
  feed: sfx(['feed'], 0.55, 0.1, 0.05, 0.1),
  wood: sfx(['wood'], 0.5, 0.08, 0.06, 0.1),
  coin: sfx(['coin-1', 'coin-2', 'coin-3'], 0.42, 0.07, 0.06, 0.2),
  fire: sfx(['fire'], 0.5, 0.08, 0.06, 0.1),
  hit: sfx(['hit-1', 'hit-2', 'hit-3'], 0.55, 0.05, 0.07, 0.15),
  arrow: sfx(['arrow'], 0.5, 0.05, 0.06, 0.15),
  hurt: sfx(['hurt'], 0.6, 0.15, 0.05),
  rescue: sfx(['rescue'], 0.6, 0.4),
  crack: sfx(['crack-1', 'crack-2'], 0.6, 0.15, 0.05, 0.1),
  chest: sfx(['chest'], 0.62, 0.25, 0.03),
  found: sfx(['found'], 0.5, 0.12, 0.04),
  build: sfx(['build'], 0.6, 0.3, 0.03),
  done: sfx(['done'], 0.6, 0.3),
  quest: sfx(['quest'], 0.6, 0.5),
  upgrade: sfx(['upgrade'], 0.7, 1.5, 0, 0, 4.2),
  storm: sfx(['storm'], 0.6, 2),
  flare: sfx(['flare'], 0.62, 0.3, 0.04),
  over: sfx(['over'], 0.62, 0.5),
  ult: sfx(['ult'], 0.62, 0.3, 0.03),
  win: sfx(['win'], 0.62, 0.8, 0, 0, 1.6),
  victory: sfx(['victory'], 0.72, 2, 0, 0, 5.5),
  defeat: sfx(['defeat'], 0.68, 2, 0, 0, 4.5),
  gacha: sfx(['gacha'], 0.6, 0.5),
  rare: sfx(['rare'], 0.62, 0.5),
  legend: sfx(['legend'], 0.7, 1, 0, 0, 1.5),
  slam: sfx(['slam'], 0.72, 0.25, 0.04),
  zap: sfx(['zap'], 0.55, 0.2, 0.04),
};

/** A looping file with sample-accurate loop points (seconds into the decoded buffer). */
export interface LoopSpec {
  readonly file: string;
  /**
   * The files hold `loopStart` s of wrapped audio before the loop and as much after it, so any
   * window of the loop's length repeats seamlessly whether or not the decoder trims the MP3
   * encoder delay.
   */
  readonly loopStart: number;
  readonly loopEnd: number;
  /** Gain at full volume. */
  readonly vol: number;
}

export type MusicTrack = 'town' | 'battle';

export const MUSIC_BANK: Readonly<Record<MusicTrack, LoopSpec>> = {
  town: { file: 'music/town.mp3', loopStart: 0.5, loopEnd: 73.9135, vol: 0.85 },
  battle: { file: 'music/battle.mp3', loopStart: 0.5, loopEnd: 70.3182, vol: 0.75 },
};

/** The blizzard bed under the wind layer (its level follows the storm, see `SoundEngine.update`). */
export const WIND_LOOP: LoopSpec = { file: 'ambient/blizzard.mp3', loopStart: 0.5, loopEnd: 28.5, vol: 1.25 };

/** Seconds of the crossfade between the town and battle music. */
export const MUSIC_XFADE = 1.6;

/**
 * What to fetch after the first tap, in order: the sound effects (small, heard at once), then the
 * wind, the town music and last the battle music.
 */
export function loadOrder(bank: Readonly<Record<string, SfxSpec | null>> = SFX_BANK): string[] {
  const files = new Set<string>();
  for (const spec of Object.values(bank)) for (const f of spec?.files ?? []) files.add(f);
  return [...files, WIND_LOOP.file, MUSIC_BANK.town.file, MUSIC_BANK.battle.file];
}

/** Per-id rate limit, on the audio clock (seconds). */
export class Cooldowns {
  private readonly last = new Map<string, number>();

  constructor(private readonly gap: (id: string) => number) {}

  /** True (and remembers `now`) when `id` may sound at `now`; a clock that went back resets it. */
  take(id: string, now: number): boolean {
    const t = this.last.get(id);
    if (t !== undefined && now >= t && now - t < this.gap(id)) return false;
    this.last.set(id, now);
    return true;
  }
}

/** One play of a recorded sound. */
export interface Voice {
  file: string;
  /** Playback rate (pitch). */
  rate: number;
  /** Gain before the master. */
  gain: number;
}

/**
 * Pick a variant among the files that are ready (`ready`), avoiding `last` when there is a choice,
 * with the id's random pitch and volume. Null when none of its files can play.
 */
export function pickVoice(
  spec: SfxSpec,
  ready: (file: string) => boolean,
  rnd: () => number = Math.random,
  last?: string,
): Voice | null {
  const ok = spec.files.filter(ready);
  if (!ok.length) return null;
  const pool = ok.length > 1 && last !== undefined ? ok.filter((f) => f !== last) : ok;
  const file = pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))]!;
  const rate = 1 + (rnd() * 2 - 1) * spec.pitch;
  const gain = spec.vol * (1 - spec.volVar * rnd());
  return { file, rate, gain };
}

export type SfxPlan = { kind: 'file'; voice: Voice; duck?: number } | { kind: 'synth' } | { kind: 'skip' };

/**
 * The decision for one `sfx(id)` call: skip it inside the id's cooldown, play a decoded file when
 * one is ready, otherwise the synthesizer (no file for the id, not loaded yet, or it failed).
 */
export class SfxRouter {
  private readonly lastFile = new Map<string, string>();
  readonly cooldowns: Cooldowns;

  constructor(
    private readonly bank: Readonly<Record<string, SfxSpec | null | undefined>>,
    private readonly ready: (file: string) => boolean,
    private readonly rnd: () => number = Math.random,
  ) {
    this.cooldowns = new Cooldowns((id) => this.bank[id]?.cooldown ?? DEFAULT_COOLDOWN);
  }

  plan(id: string, now: number): SfxPlan {
    if (!this.cooldowns.take(id, now)) return { kind: 'skip' };
    const spec = this.bank[id];
    if (!spec) return { kind: 'synth' };
    const voice = pickVoice(spec, this.ready, this.rnd, this.lastFile.get(id));
    if (!voice) return { kind: 'synth' };
    this.lastFile.set(id, voice.file);
    return spec.duck ? { kind: 'file', voice, duck: spec.duck } : { kind: 'file', voice };
  }
}

/** Cooldown for an id the bank does not list. */
export const DEFAULT_COOLDOWN = 0.04;

export type LoadState = 'idle' | 'loading' | 'ready' | 'failed';

/**
 * Fetches and decodes each file once. `request` never rejects: a failure resolves null and is
 * remembered (that file stays on the synthesizer), so nothing leaks an unhandled rejection.
 */
export class SampleCache<B> {
  private readonly state = new Map<string, LoadState>();
  private readonly data = new Map<string, B>();
  private readonly pending = new Map<string, Promise<B | null>>();

  constructor(private readonly load: (file: string) => Promise<B>) {}

  status(file: string): LoadState {
    return this.state.get(file) ?? 'idle';
  }

  get(file: string): B | null {
    return this.data.get(file) ?? null;
  }

  has(file: string): boolean {
    return this.data.has(file);
  }

  request(file: string): Promise<B | null> {
    const p = this.pending.get(file);
    if (p) return p;
    const st = this.state.get(file);
    if (st === 'ready') return Promise.resolve(this.data.get(file)!);
    if (st === 'failed') return Promise.resolve(null);
    this.state.set(file, 'loading');
    let run: Promise<B>;
    try {
      run = this.load(file);
    } catch (e) {
      run = Promise.reject(e instanceof Error ? e : new Error(String(e)));
    }
    const out = run.then(
      (b) => {
        this.data.set(file, b);
        this.state.set(file, 'ready');
        return b;
      },
      () => {
        this.state.set(file, 'failed');
        return null;
      },
    );
    const done = out.finally(() => this.pending.delete(file));
    this.pending.set(file, done);
    return done;
  }

  /** Load `files` in order with at most `n` in flight; resolves when all have settled. */
  async requestAll(files: readonly string[], n = 3): Promise<void> {
    let i = 0;
    const worker = async (): Promise<void> => {
      while (i < files.length) {
        const f = files[i++]!;
        await this.request(f);
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(n, files.length)) }, worker));
  }
}
