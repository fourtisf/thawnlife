/**
 * Synthesized audio (prototype `Snd` + `Music`). Every sound is generated with Web Audio at
 * runtime — no asset files. Game state is passed in explicitly (`update`, `Music.tick`); this
 * module never reads game globals or storage. The caller persists the mute/music flags.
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
  | 'gacha'
  | 'ui'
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
  'gacha',
  'ui',
  'done',
  'slam',
  'zap',
];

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

/** Inputs for the music sequencer (prototype `Music.tick` read these globals). */
export interface MusicState {
  /** Player's music setting (`S.music`). */
  enabled: boolean;
  /** Game has started (`S.started`). */
  started: boolean;
  /** Page hidden (`document.hidden`). */
  hidden: boolean;
  /** Storm, raid or hostile march in progress — adds drums and busier melody. */
  tense: boolean;
  /** Night amount 0..1. */
  night: number;
}

type WindowWithWebkit = Window & { webkitAudioContext?: typeof AudioContext };

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

class SoundEngine {
  c: AudioContext | null = null;
  /** Master gain. */
  m: GainNode | null = null;
  /** Looping white-noise buffer used by bursts and drums. */
  white: AudioBuffer | null = null;
  private on = true;
  private wg: GainNode | null = null;
  private wf: BiquadFilterNode | null = null;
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
    src.connect(f);
    f.connect(gn);
    gn.connect(this.m);
    src.start();
    this.wg = gn;
    this.wf = f;
    const b2 = c.createBuffer(1, Math.floor(sr * 0.6), sr);
    const d2 = b2.getChannelData(0);
    for (let i = 0; i < d2.length; i++) d2[i] = Math.random() * 2 - 1;
    this.white = b2;
  }

  resume(): void {
    if (this.c && this.c.state === 'suspended') void this.c.resume();
  }

  /** Ambience: wind level, furnace crackle and distant howls. */
  update(dt: number, a: Ambience): void {
    if (!this.c || !this.wg || !this.wf) return;
    const t = this.c.currentTime;
    const ti = a.storm;
    this.wg.gain.setTargetAtTime(this.on ? 0.05 + (a.playerCold ? 0.06 : 0) + ti * 0.32 : 0, t, 0.5);
    this.wf.frequency.setTargetAtTime(380 + ti * 1100 + 180 * Math.sin(t * 0.4), t, 0.5);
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

  sfx(n: SfxName): void {
    if (!this.c || !this.on) return;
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
        this.arp([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.38, 0.055, 'triangle', 0.1);
        break;
      case 'gacha':
        this.arp([440, 554.37, 659.25, 880, 1108.73], 0.4, 0.05, 'sine', 0.07);
        break;
      case 'ui':
        this.tone(880, 0.05, 0.03, 'sine', 1200);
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

/** Generative ambient score: pads, bass, a sparse pentatonic melody, and drums when tense. */
class MusicEngine {
  private started = false;
  private next = 0;
  private step = 0;
  private g: GainNode | null = null;
  private dl: DelayNode | null = null;
  private pf: BiquadFilterNode | null = null;

  constructor(private readonly snd: SoundEngine) {}

  private static mf(m: number): number {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  private start(): void {
    const c = this.snd.c;
    if (!c || !this.snd.m || this.started) return;
    this.started = true;
    this.g = c.createGain();
    this.g.gain.value = 0;
    this.g.connect(this.snd.m);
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

  /** Schedule notes ~0.3 s ahead. Call every frame. */
  tick(s: MusicState): void {
    const c = this.snd.c;
    if (!c) return;
    if (!this.started) this.start();
    if (!this.g) return;
    const t = c.currentTime;
    const on = this.snd.enabled && s.enabled && s.started && !s.hidden;
    this.g.gain.setTargetAtTime(on ? 0.5 : 0, t, 0.9);
    if (!on) {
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
/** Music sequencer singleton (prototype `Music`). */
export const Music = new MusicEngine(Snd);

export type { SoundEngine, MusicEngine };
