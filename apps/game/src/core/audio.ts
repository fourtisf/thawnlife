/**
 * Game audio (prototype `Snd` + `Music`): recorded sound effects, music and a blizzard bed from
 * `public/audio` (see `audio-bank.ts` for which file plays for which id), with the original Web
 * Audio synthesizer as the fallback for any id whose file is missing, still loading or failed to
 * decode. Nothing is created or fetched before the first user gesture (`init`); the files load in
 * the background after it, so boot and the first frame never wait on audio. Game state is passed
 * in explicitly (`update`, `Music.tick`); this module never reads game globals or storage. The
 * caller persists the mute/music flags.
 */
import {
  AUDIO_DIR,
  MUSIC_BANK,
  MUSIC_XFADE,
  SFX_BANK,
  SampleCache,
  SfxRouter,
  WIND_LOOP,
  loadOrder,
  type LoopSpec,
  type MusicTrack,
  type SfxName,
  type Voice,
} from './audio-bank';

export { SFX_NAMES, type SfxName } from './audio-bank';

/** World state the ambience layer reacts to (prototype `Snd.update` read these globals). */
export interface Ambience {
  /** Blizzard intensity 0..1 (`S.bliz.intensity`). */
  storm: number;
  /** Night amount 0..1 (`nightAmt()`). */
  night: number;
  /** Furnace has fuel (`S.fuel > 0`). */
  fireOn: boolean;
  /** Overdrive skill active (`S.overdrive > 0`). */
  overdrive: boolean;
  /** Chief stands on frozen ground (`!isWarm(P.x,P.y)`). */
  playerCold: boolean;
  /** Distance from the Chief to the furnace in world px (`hypot(P.x-HX,P.y-HY)`). */
  furnaceDist: number;
}

/** Inputs for the music (prototype `Music.tick` read these globals). */
export interface MusicState {
  /** Player's music setting (`S.music`). */
  enabled: boolean;
  /** Game has started (`S.started`). */
  started: boolean;
  /** Page hidden (`document.hidden`). */
  hidden: boolean;
  /** Storm, raid or hostile march in progress — the synthesized score adds drums and a busier melody. */
  tense: boolean;
  /** A fight is on (the battle screen, or a raid in the town): the battle music plays. */
  battle: boolean;
  /** Night amount 0..1. */
  night: number;
}

type WindowWithWebkit = Window & { webkitAudioContext?: typeof AudioContext };

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

/** Fetch and decode one file (the callback form of decodeAudioData too, for older WebKit). */
async function fetchDecode(c: AudioContext, file: string): Promise<AudioBuffer> {
  const res = await fetch(AUDIO_DIR + file);
  if (!res.ok) throw new Error(`audio ${file}: HTTP ${res.status}`);
  const data = await res.arrayBuffer();
  return new Promise<AudioBuffer>((resolve, reject) => {
    const p = c.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
    // the promise form rejects as well as calling `reject`: handle it so nothing goes unhandled
    if (p && typeof p.then === 'function') p.then(resolve, reject);
  });
}

class SoundEngine {
  c: AudioContext | null = null;
  /** Master gain. */
  m: GainNode | null = null;
  /** Music bus into the master (dipped under fanfares). */
  musicBus: GainNode | null = null;
  /** Looping white-noise buffer used by bursts and drums. */
  white: AudioBuffer | null = null;
  /** Decoded files (loaded after the first gesture). */
  readonly samples = new SampleCache<AudioBuffer>((file) =>
    this.c ? fetchDecode(this.c, file) : Promise.reject(new Error('no audio context')),
  );
  /** Cooldown, variation and file-or-synth choice per sound id. */
  readonly router = new SfxRouter(SFX_BANK, (file) => this.samples.has(file));
  private on = true;
  private wg: GainNode | null = null;
  private wf: BiquadFilterNode | null = null;
  /** The synthesized wind (replaced by the recorded blizzard bed once it has loaded). */
  private windSynth: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private windRec = false;
  private loading = false;
  private hissT = 0;
  private crackT = 0;
  private howlT = 8;

  get muted(): boolean {
    return !this.on;
  }

  get enabled(): boolean {
    return this.on;
  }

  setMuted(muted: boolean): void {
    this.on = !muted;
    if (this.on) {
      this.init();
      this.resume();
    }
  }

  /** Create the audio graph. Must run inside a user gesture on iOS/Android. */
  init(): void {
    if (this.c) return;
    const AC = window.AudioContext ?? (window as WindowWithWebkit).webkitAudioContext;
    if (!AC) return;
    try {
      this.c = new AC();
    } catch {
      return;
    }
    const c = this.c;
    this.m = c.createGain();
    this.m.gain.value = 0.7;
    this.m.connect(c.destination);
    this.musicBus = c.createGain();
    this.musicBus.connect(this.m);
    // Wind: brown-ish noise through a moving lowpass.
    const sr = c.sampleRate;
    const len = sr * 3;
    const buf = c.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.4;
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 500;
    const gn = c.createGain();
    gn.gain.value = 0;
    const sg = c.createGain();
    src.connect(sg);
    sg.connect(f);
    f.connect(gn);
    gn.connect(this.m);
    src.start();
    this.windSynth = { src, gain: sg };
    this.wg = gn;
    this.wf = f;
    const b2 = c.createBuffer(1, Math.floor(sr * 0.6), sr);
    const d2 = b2.getChannelData(0);
    for (let i = 0; i < d2.length; i++) d2[i] = Math.random() * 2 - 1;
    this.white = b2;
    this.loadFiles();
  }

  /**
   * Fetch and decode the recorded audio in the background (after the gesture's handler returns).
   * The single-file PC test page opens from disk, where fetch cannot read files: it keeps the
   * synthesizer.
   */
  private loadFiles(): void {
    if (this.loading || location.protocol === 'file:') return;
    this.loading = true;
    setTimeout(() => void this.samples.requestAll(loadOrder(), 3), 0);
  }

  resume(): void {
    if (this.c && this.c.state === 'suspended') void this.c.resume().catch(() => undefined);
  }

  /** The decoded loop for a music track, or null (not loaded yet, or failed). */
  musicBuffer(track: MusicTrack): AudioBuffer | null {
    return this.samples.get(MUSIC_BANK[track].file);
  }

  /** Ambience: wind level, furnace crackle and distant howls. */
  update(dt: number, a: Ambience): void {
    if (!this.c || !this.wg || !this.wf) return;
    if (!this.windRec && this.samples.has(WIND_LOOP.file)) this.swapWind();
    const t = this.c.currentTime;
    const ti = a.storm;
    this.wg.gain.setTargetAtTime(this.on ? 0.05 + (a.playerCold ? 0.06 : 0) + ti * 0.32 : 0, t, 0.5);
    // the recording carries its own body: open the filter wider than for the synthesized noise
    const fq = this.windRec
      ? 700 + ti * 5200 + 250 * Math.sin(t * 0.4)
      : 380 + ti * 1100 + 180 * Math.sin(t * 0.4);
    this.wf.frequency.setTargetAtTime(fq, t, 0.5);
    const df = a.furnaceDist;
    this.crackT -= dt;
    if (this.crackT <= 0 && a.fireOn && df < 520) {
      this.crackT = rand(0.05, 0.25);
      this.burst(
        0.05 * (1 - df / 520) * (a.overdrive ? 2 : 1),
        rand(1500, 4000),
        rand(0.02, 0.05),
        'bandpass',
      );
    }
    this.howlT -= dt;
    if (this.howlT <= 0) {
      this.howlT = rand(14, 28);
      if (a.night > 0.4 || ti > 0.3) this.howl();
    }
  }

  /** Crossfade the synthesized wind into the recorded blizzard loop (same filter and level). */
  private swapWind(): void {
    const c = this.c;
    const buf = this.samples.get(WIND_LOOP.file);
    if (!c || !buf || !this.wf) return;
    this.windRec = true;
    const t = c.currentTime;
    try {
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = WIND_LOOP.loopStart;
      src.loopEnd = Math.min(WIND_LOOP.loopEnd, buf.duration);
      const g = c.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(WIND_LOOP.vol, t + 2);
      src.connect(g);
      g.connect(this.wf);
      src.start(t, WIND_LOOP.loopStart + Math.random() * (src.loopEnd - WIND_LOOP.loopStart) * 0.5);
    } catch {
      return; // keep the synthesized wind
    }
    const old = this.windSynth;
    if (old) {
      old.gain.gain.setValueAtTime(old.gain.gain.value, t);
      old.gain.gain.linearRampToValueAtTime(0, t + 2);
      old.src.stop(t + 2.1);
      this.windSynth = null;
    }
  }

  howl(): void {
    const f = rand(380, 460);
    this.tone(f, 1.6, 0.03, 'sawtooth', f * 1.35);
    this.tone(f * 1.5, 1.2, 0.015, 'triangle', f * 1.9, 0.2);
  }

  /** Thaw hiss; rate-limited to one every 0.25 s of audio time. */
  hiss(v: number): void {
    if (!this.c) return;
    const now = this.c.currentTime;
    if (this.hissT > now) return;
    this.hissT = now + 0.25;
    this.burst(0.05 * v + 0.015, 5200, 0.25, 'highpass');
  }

  burst(vol: number, freq: number, dur: number, type: BiquadFilterType = 'lowpass'): void {
    const c = this.c;
    if (!c || !this.on || !this.white || !this.m) return;
    const s = c.createBufferSource();
    s.buffer = this.white;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = c.createGain();
    const t = c.currentTime;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.m);
    s.start(t);
    s.stop(t + dur + 0.03);
  }

  tone(
    freq: number,
    dur: number,
    vol = 0.06,
    type: OscillatorType = 'sine',
    slide: number | null = null,
    delay = 0,
  ): void {
    const c = this.c;
    if (!c || !this.on || !this.m) return;
    const o = c.createOscillator();
    const g = c.createGain();
    const t = c.currentTime + delay;
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.06, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.m);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private arp(freqs: number[], dur: number, vol: number, type: OscillatorType, gap: number): void {
    freqs.forEach((f, i) => this.tone(f, dur, vol, type, null, i * gap));
  }

  /**
   * Play a sound effect: its recorded file when decoded (a random variant, pitch and level), else
   * the synthesized version. Repeats inside the id's cooldown are dropped either way.
   */
  sfx(n: SfxName): void {
    const c = this.c;
    if (!c || !this.on) return;
    const plan = this.router.plan(n, c.currentTime);
    if (plan.kind === 'skip') return;
    if (plan.kind === 'file' && this.playFile(plan.voice)) {
      if (plan.duck) this.duck(plan.duck);
      return;
    }
    this.synth(n);
  }

  private playFile(v: Voice): boolean {
    const c = this.c;
    const buf = this.samples.get(v.file);
    if (!c || !this.m || !buf) return false;
    try {
      const s = c.createBufferSource();
      s.buffer = buf;
      s.playbackRate.value = v.rate;
      const g = c.createGain();
      g.gain.value = v.gain;
      s.connect(g);
      g.connect(this.m);
      s.onended = () => g.disconnect();
      s.start();
      return true;
    } catch {
      return false;
    }
  }

  /** Hold the music down for `sec` seconds (a fanfare plays over it). */
  private duck(sec: number): void {
    const c = this.c;
    const b = this.musicBus;
    if (!c || !b) return;
    const t = c.currentTime;
    b.gain.cancelScheduledValues(t);
    b.gain.setTargetAtTime(0.25, t, 0.08);
    b.gain.setTargetAtTime(1, t + sec, 0.6);
  }

  /** The synthesized sound for an id (no file, or it is not decoded). */
  private synth(n: SfxName): void {
    switch (n) {
      case 'chop':
        this.burst(0.26, 700 + Math.random() * 300, 0.07);
        this.burst(0.12, 2600, 0.03, 'highpass');
        this.tone(190 + Math.random() * 40, 0.08, 0.07, 'triangle', 110);
        break;
      case 'whoosh':
        this.burst(0.07, 1300 + Math.random() * 400, 0.12, 'bandpass');
        break;
      case 'creak':
        this.tone(140, 0.5, 0.05, 'sawtooth', 90);
        this.burst(0.15, 1800, 0.25, 'bandpass');
        break;
      case 'timber':
        this.burst(0.45, 260, 0.55);
        this.tone(80, 0.45, 0.12, 'triangle', 45);
        this.burst(0.15, 3000, 0.2, 'highpass');
        break;
      case 'mine':
        this.tone(1800 + Math.random() * 400, 0.07, 0.035, 'square', 900);
        this.burst(0.08, 3000, 0.05, 'highpass');
        break;
      case 'feed':
        this.burst(0.12, 700, 0.25);
        this.tone(160, 0.2, 0.04, 'sine', 90);
        break;
      case 'wood':
        this.tone(420, 0.06, 0.03, 'triangle');
        break;
      case 'coin':
        this.tone(1320, 0.08, 0.03);
        break;
      case 'fire':
        this.burst(0.08, 1200, 0.18, 'bandpass');
        break;
      case 'hit':
        this.burst(0.1, 2200, 0.06, 'highpass');
        break;
      case 'arrow':
        this.burst(0.06, 3200, 0.05, 'highpass');
        this.tone(900, 0.07, 0.025, 'triangle', 320);
        break;
      case 'hurt':
        this.tone(200, 0.2, 0.1, 'sawtooth', 90);
        break;
      case 'rescue':
        this.arp([392, 523.25, 659.25, 783.99], 0.5, 0.05, 'triangle', 0.08);
        break;
      case 'crack':
        this.burst(0.3, 2500, 0.2, 'highpass');
        this.tone(1200, 0.15, 0.03, 'square', 300);
        break;
      case 'chest':
        this.arp([783.99, 987.77, 1318.5, 1567.98], 0.35, 0.045, 'sine', 0.06);
        break;
      case 'found':
        this.tone(880, 0.2, 0.04, 'sine', 1320);
        break;
      case 'build':
        this.arp([392, 523.25, 659.25, 783.99], 0.3, 0.06, 'triangle', 0.07);
        this.burst(0.15, 600, 0.2);
        break;
      case 'quest':
        this.arp([659.25, 783.99, 1046.5], 0.24, 0.05, 'sine', 0.08);
        break;
      case 'upgrade':
        this.arp([261.63, 392, 523.25, 659.25, 783.99], 0.45, 0.06, 'triangle', 0.09);
        this.burst(0.3, 500, 0.6);
        break;
      case 'storm':
        for (let i = 0; i < 2; i++) this.tone(130, 1.2, 0.07, 'sawtooth', 98, i * 0.8);
        this.burst(0.3, 800, 1.6);
        break;
      case 'flare':
        this.burst(0.35, 1400, 0.35, 'bandpass');
        this.tone(300, 0.3, 0.06, 'sawtooth', 120);
        break;
      case 'over':
        this.burst(0.4, 500, 0.8);
        this.tone(90, 0.8, 0.12, 'sawtooth', 60);
        break;
      case 'ult':
        this.burst(0.4, 1800, 0.6, 'bandpass');
        this.arp([523.25, 659.25, 987.77], 0.5, 0.05, 'triangle', 0.06);
        break;
      case 'win':
      case 'legend':
        this.arp([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.38, 0.055, 'triangle', 0.1);
        break;
      case 'victory':
        this.arp([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.45, 0.06, 'triangle', 0.11);
        this.tone(261.63, 1.2, 0.05, 'triangle', null, 0.44);
        break;
      case 'defeat':
        this.arp([392, 349.23, 311.13, 261.63], 0.5, 0.05, 'triangle', 0.16);
        this.tone(200, 0.6, 0.06, 'sawtooth', 90, 0.5);
        break;
      case 'gacha':
        this.arp([440, 554.37, 659.25, 880, 1108.73], 0.4, 0.05, 'sine', 0.07);
        break;
      case 'rare':
        this.arp([659.25, 830.61, 987.77, 1318.5], 0.4, 0.045, 'sine', 0.06);
        break;
      case 'ui':
        this.tone(880, 0.05, 0.03, 'sine', 1200);
        break;
      case 'open':
        this.tone(520, 0.09, 0.02, 'sine', 780);
        this.burst(0.03, 2400, 0.08, 'bandpass');
        break;
      case 'close':
        this.tone(700, 0.09, 0.02, 'sine', 460);
        break;
      case 'deny':
        this.tone(220, 0.09, 0.04, 'square', 190);
        this.tone(170, 0.12, 0.04, 'square', 150, 0.09);
        break;
      case 'done':
        this.arp([523.25, 783.99, 1046.5], 0.3, 0.05, 'triangle', 0.06);
        break;
      case 'slam':
        this.burst(0.5, 300, 0.6);
        this.tone(70, 0.6, 0.15, 'sawtooth', 40);
        break;
      case 'zap':
        this.burst(0.2, 5000, 0.12, 'highpass');
        this.tone(1600, 0.1, 0.03, 'square', 500);
        break;
    }
  }
}

/** Chord progression (MIDI roots + triads), one chord per bar of 8 steps. */
const PROG: readonly (readonly number[])[] = [
  [50, 53, 57],
  [46, 50, 53],
  [53, 57, 60],
  [48, 52, 55],
  [50, 53, 57],
  [46, 50, 53],
  [43, 46, 50],
  [45, 49, 52],
];
const PENT = [62, 65, 67, 69, 72, 74, 77] as const;

/** One recorded music track: its gain, the playing source and where it was when stopped. */
interface Deck {
  readonly track: MusicTrack;
  readonly spec: LoopSpec;
  readonly gain: GainNode;
  src: AudioBufferSourceNode | null;
  /** Audio time at which the source was at `loopStart`. */
  t0: number;
  /** Where to resume, seconds into the buffer. */
  pos: number;
  /** Audio time after which a faded-out deck stops its source. */
  stopAt: number;
}

/**
 * Music: the recorded town and battle loops, crossfaded when a fight starts or ends; the
 * generative ambient score (pads, bass, a sparse pentatonic melody, drums when tense) plays
 * whenever no recorded track is ready.
 */
class MusicEngine {
  private started = false;
  private next = 0;
  private step = 0;
  private g: GainNode | null = null;
  private dl: DelayNode | null = null;
  private pf: BiquadFilterNode | null = null;
  private readonly decks: Partial<Record<MusicTrack, Deck>> = {};
  /** The recorded track playing (null: the synthesized score). */
  private active: MusicTrack | null = null;
  /** Audio time the music went off (−1 while on). */
  private offAt = -1;

  constructor(private readonly snd: SoundEngine) {}

  private static mf(m: number): number {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  /** The recorded track playing, if any (for tests and the debug handle). */
  get track(): MusicTrack | null {
    return this.active;
  }

  private start(): void {
    const c = this.snd.c;
    const out = this.snd.musicBus ?? this.snd.m;
    if (!c || !out || this.started) return;
    this.started = true;
    this.g = c.createGain();
    this.g.gain.value = 0;
    this.g.connect(out);
    this.dl = c.createDelay(1.5);
    this.dl.delayTime.value = 0.43;
    const fb = c.createGain();
    fb.gain.value = 0.34;
    const df = c.createBiquadFilter();
    df.type = 'lowpass';
    df.frequency.value = 2400;
    this.dl.connect(df);
    df.connect(fb);
    fb.connect(this.dl);
    df.connect(this.g);
    this.pf = c.createBiquadFilter();
    this.pf.type = 'lowpass';
    this.pf.frequency.value = 950;
    this.pf.Q.value = 0.6;
    this.pf.connect(this.g);
    this.next = c.currentTime + 0.3;
  }

  /** Pick and crossfade the recorded track, or schedule the synthesized notes ~0.3 s ahead. Call every frame. */
  tick(s: MusicState): void {
    const c = this.snd.c;
    if (!c) return;
    if (!this.started) this.start();
    if (!this.g) return;
    const t = c.currentTime;
    const on = this.snd.enabled && s.enabled && s.started && !s.hidden;
    this.g.gain.setTargetAtTime(on ? 0.5 : 0, t, 0.9);
    if (!on) {
      if (this.offAt < 0) this.offAt = t;
      // off for a while (muted, music off, app in the background): stop the sources, keep their place
      else if (t - this.offAt > 4 && this.active) {
        for (const d of Object.values(this.decks)) if (d) this.stopDeck(d, t);
        this.active = null;
      }
      this.next = t + 0.3;
      return;
    }
    this.offAt = -1;
    this.pickTrack(s.battle ? 'battle' : 'town', t);
    for (const d of Object.values(this.decks))
      if (d && d.src && d.track !== this.active && t >= d.stopAt) this.stopDeck(d, t);
    if (this.active) {
      this.next = t + 0.3;
      return;
    }
    const spb = 60 / 72 / 2;
    while (this.next < t + 0.3) {
      this.play(this.step, this.next, spb, s);
      this.next += spb;
      this.step++;
    }
  }

  /** Play `want` once it has loaded (crossfading from the other track); until then keep what plays. */
  private pickTrack(want: MusicTrack, t: number): void {
    if (want === this.active) return;
    const buf = this.snd.musicBuffer(want);
    if (!buf) return;
    const d = this.deck(want);
    if (!d || !this.startDeck(d, buf, t)) return;
    if (this.active) {
      const old = this.decks[this.active];
      if (old) {
        this.fade(old, 0, t);
        old.stopAt = t + MUSIC_XFADE + 0.5;
      }
    }
    this.fade(d, d.spec.vol, t);
    d.stopAt = Infinity;
    this.active = want;
  }

  private deck(track: MusicTrack): Deck | null {
    const have = this.decks[track];
    if (have) return have;
    const c = this.snd.c;
    if (!c || !this.g) return null;
    const gain = c.createGain();
    gain.gain.value = 0;
    gain.connect(this.g);
    const spec = MUSIC_BANK[track];
    const d: Deck = { track, spec, gain, src: null, t0: 0, pos: spec.loopStart, stopAt: Infinity };
    this.decks[track] = d;
    return d;
  }

  private startDeck(d: Deck, buf: AudioBuffer, t: number): boolean {
    if (d.src) return true;
    const c = this.snd.c;
    if (!c) return false;
    const { loopStart } = d.spec;
    const loopEnd = Math.min(d.spec.loopEnd, buf.duration);
    if (loopEnd - loopStart < 1) return false;
    try {
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = loopStart;
      src.loopEnd = loopEnd;
      const pos = d.pos >= loopStart && d.pos < loopEnd ? d.pos : loopStart;
      src.connect(d.gain);
      src.start(t, pos);
      d.src = src;
      d.t0 = t - (pos - loopStart);
      return true;
    } catch {
      return false;
    }
  }

  private stopDeck(d: Deck, t: number): void {
    const src = d.src;
    if (!src) return;
    const L = Math.min(d.spec.loopEnd, src.buffer?.duration ?? d.spec.loopEnd) - d.spec.loopStart;
    d.pos = d.spec.loopStart + ((((t - d.t0) % L) + L) % L);
    d.src = null;
    d.gain.gain.cancelScheduledValues(t);
    d.gain.gain.setValueAtTime(0, t);
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
    src.disconnect();
  }

  private fade(d: Deck, to: number, t: number): void {
    const g = d.gain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(to, t + MUSIC_XFADE);
  }

  private voice(
    f: number,
    t0: number,
    dur: number,
    vol: number,
    type: OscillatorType,
    dest: AudioNode,
    att: number,
    rel: number,
  ): OscillatorNode {
    const c = this.snd.c!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + att);
    g.gain.setValueAtTime(vol, t0 + Math.max(att, dur - rel));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
    return o;
  }

  private play(step: number, t: number, spb: number, s: MusicState): void {
    const c = this.snd.c;
    const g = this.g;
    const pf = this.pf;
    const dl = this.dl;
    if (!c || !g || !pf || !dl) return;
    const mf = MusicEngine.mf;
    const bar = Math.floor(step / 8) % 8;
    const b = step % 8;
    const ch = PROG[bar]!;
    const tense = s.tense;
    if (b === 0) {
      const dur = spb * 8 + 1.2;
      for (const n of ch) {
        const f = mf(n + 12);
        this.voice(f, t, dur, 0.022, 'sawtooth', pf, 1.4, 1.6);
        this.voice(f * 1.004, t, dur, 0.018, 'triangle', pf, 1.6, 1.6);
      }
      this.voice(mf(ch[0]! - 12), t, spb * 7, 0.09, 'sine', g, 0.05, 1.8);
    }
    if (b === 4) this.voice(mf(ch[0]! - 12), t, spb * 4, 0.06, 'sine', g, 0.05, 1.2);
    const pr = (b % 2 === 0 ? 0.38 : 0.14) * (tense ? 1.3 : 1) * (s.night > 0.5 ? 0.8 : 1);
    if (Math.random() < pr) {
      const pool = PENT.filter((n) => ch.some((cn) => (n - cn) % 12 === 0));
      const n =
        Math.random() < 0.65 && pool.length
          ? pool[Math.floor(Math.random() * pool.length)]!
          : PENT[Math.floor(Math.random() * PENT.length)]!;
      const f = mf(n);
      this.voice(f, t, 1.1, 0.05, 'triangle', dl, 0.005, 1.0);
      this.voice(f, t, 1.1, 0.035, 'triangle', g, 0.005, 1.0);
      this.voice(f * 2, t, 0.6, 0.012, 'sine', g, 0.005, 0.55);
    }
    if (Math.random() < 0.05) {
      const f = mf(81 + [0, 3, 5, 7][Math.floor(Math.random() * 4)]!);
      this.voice(f, t, 2.4, 0.018, 'sine', dl, 0.01, 2.3);
    }
    if (tense && (b === 0 || b === 3 || b === 6) && this.snd.white) {
      const src = c.createBufferSource();
      src.buffer = this.snd.white;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 140;
      const dg = c.createGain();
      dg.gain.setValueAtTime(0.28, t);
      dg.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      src.connect(f);
      f.connect(dg);
      dg.connect(g);
      src.start(t);
      src.stop(t + 0.4);
      this.voice(55, t, 0.3, 0.12, 'sine', g, 0.005, 0.28);
    }
  }
}

/** Sound effects + ambience singleton (prototype `Snd`). */
export const Snd = new SoundEngine();
/** Music singleton (prototype `Music`). */
export const Music = new MusicEngine(Snd);

export type { SoundEngine, MusicEngine };
