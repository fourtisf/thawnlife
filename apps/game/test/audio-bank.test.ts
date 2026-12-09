import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  Cooldowns,
  DEFAULT_COOLDOWN,
  MUSIC_BANK,
  SFX_BANK,
  SFX_NAMES,
  SampleCache,
  SfxRouter,
  WIND_LOOP,
  loadOrder,
  pickVoice,
  type SfxSpec,
} from '../src/core/audio-bank';

const PUBLIC_AUDIO = fileURLToPath(new URL('../public/audio', import.meta.url));

const listFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });

/** Seconds of audio in a constant-bitrate MP3, from a frame header and the file size. */
function mp3Seconds(buf: Buffer): number {
  let i = 0;
  if (buf.toString('latin1', 0, 3) === 'ID3')
    i = 10 + ((buf[6]! << 21) | (buf[7]! << 14) | (buf[8]! << 7) | buf[9]!);
  while (i < buf.length - 4 && !(buf[i] === 0xff && (buf[i + 1]! & 0xe0) === 0xe0)) i++;
  const head = (at: number) => {
    const mpeg1 = ((buf[at + 1]! >> 3) & 3) === 3;
    const bi = buf[at + 2]! >> 4;
    const kbps = mpeg1
      ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320][bi]!
      : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160][bi]!;
    const v = (buf[at + 1]! >> 3) & 3;
    const rate = [[11025, 12000, 8000], [], [22050, 24000, 16000], [44100, 48000, 32000]][v]![
      (buf[at + 2]! >> 2) & 3
    ]!;
    const pad = (buf[at + 2]! >> 1) & 1;
    return { kbps, size: Math.floor(((mpeg1 ? 144 : 72) * kbps * 1000) / rate) + pad };
  };
  let h = head(i);
  // the encoder's Xing/Info tag frame may use another bitrate: measure from the first audio frame
  const tag = buf.toString('latin1', i, i + h.size);
  if (tag.includes('Xing') || tag.includes('Info')) {
    i += h.size;
    h = head(i);
  }
  return ((buf.length - i) * 8) / (h.kbps * 1000);
}

const spec = (files: string[], over: Partial<SfxSpec> = {}): SfxSpec => ({
  files,
  vol: 0.5,
  cooldown: 0.1,
  pitch: 0.1,
  volVar: 0.2,
  ...over,
});

describe('audio bank: files', () => {
  it('maps every sound id the game plays', () => {
    expect(new Set(SFX_NAMES).size).toBe(SFX_NAMES.length);
    expect(Object.keys(SFX_BANK).sort()).toEqual([...SFX_NAMES].sort());
  });

  it('every mapped file is an MP3 in public/audio, and nothing else is there', () => {
    const want = loadOrder();
    for (const f of want) {
      const buf = readFileSync(join(PUBLIC_AUDIO, f));
      expect(buf.length, f).toBeGreaterThan(500);
      const id3 = buf.toString('latin1', 0, 3) === 'ID3';
      const sync = buf[0] === 0xff && (buf[1]! & 0xe0) === 0xe0;
      expect(id3 || sync, `${f} is not an MP3`).toBe(true);
    }
    const have = listFiles(PUBLIC_AUDIO).map((p) => relative(PUBLIC_AUDIO, p).split('\\').join('/'));
    expect(have.sort()).toEqual([...want].sort());
  });

  it('stays within the 3 MB audio budget', () => {
    const total = listFiles(PUBLIC_AUDIO).reduce((n, p) => n + statSync(p).size, 0);
    expect(total).toBeLessThanOrEqual(3 * 1024 * 1024);
  });

  it('loop points sit inside each loop file, with wrapped audio on both sides', () => {
    for (const l of [MUSIC_BANK.town, MUSIC_BANK.battle, WIND_LOOP]) {
      const secs = mp3Seconds(readFileSync(join(PUBLIC_AUDIO, l.file)));
      expect(l.loopStart, l.file).toBeGreaterThanOrEqual(0.25);
      expect(l.loopEnd - l.loopStart, l.file).toBeGreaterThan(10);
      // the file holds loopStart seconds after the loop too (± the MP3 framing)
      expect(Math.abs(secs - (l.loopEnd + l.loopStart)), l.file).toBeLessThan(0.3);
    }
  });

  it('loads the effects first, then the wind, the town music and the battle music', () => {
    const order = loadOrder();
    expect(new Set(order).size).toBe(order.length);
    expect(order.slice(-3)).toEqual([WIND_LOOP.file, MUSIC_BANK.town.file, MUSIC_BANK.battle.file]);
    expect(order.slice(0, -3).every((f) => f.startsWith('sfx/'))).toBe(true);
  });

  it('volumes, cooldowns and variation stay in sane ranges', () => {
    for (const id of SFX_NAMES) {
      const s = SFX_BANK[id];
      if (!s) continue;
      expect(s.files.length, id).toBeGreaterThan(0);
      expect(s.vol, id).toBeGreaterThan(0);
      expect(s.vol, id).toBeLessThanOrEqual(1);
      expect(s.cooldown, id).toBeGreaterThan(0);
      expect(s.pitch, id).toBeLessThan(0.15);
      expect(s.volVar, id).toBeLessThan(0.5);
    }
  });
});

describe('audio bank: cooldowns', () => {
  it('drops a repeat inside the gap and lets it through after', () => {
    const cd = new Cooldowns(() => 0.1);
    expect(cd.take('coin', 1)).toBe(true);
    expect(cd.take('coin', 1.05)).toBe(false);
    expect(cd.take('coin', 1.099)).toBe(false);
    expect(cd.take('coin', 1.1)).toBe(true);
  });

  it('keeps ids apart and resets when the clock goes back (a new audio context)', () => {
    const cd = new Cooldowns((id) => (id === 'win' ? 1 : 0.05));
    expect(cd.take('win', 5)).toBe(true);
    expect(cd.take('hit', 5)).toBe(true);
    expect(cd.take('win', 5.5)).toBe(false);
    expect(cd.take('hit', 5.06)).toBe(true);
    expect(cd.take('win', 0.2)).toBe(true);
  });
});

describe('audio bank: variation', () => {
  it('pitch and volume vary only within the id spread', () => {
    const s = spec(['a', 'b', 'c'], { vol: 0.6, pitch: 0.08, volVar: 0.25 });
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const v = pickVoice(s, () => true)!;
      seen.add(v.file);
      expect(v.rate).toBeGreaterThanOrEqual(0.92);
      expect(v.rate).toBeLessThanOrEqual(1.08);
      expect(v.gain).toBeGreaterThanOrEqual(0.6 * 0.75 - 1e-9);
      expect(v.gain).toBeLessThanOrEqual(0.6);
    }
    expect([...seen].sort()).toEqual(['a', 'b', 'c']);
  });

  it('never repeats the last variant when another is ready', () => {
    const s = spec(['a', 'b']);
    for (let i = 0; i < 50; i++) expect(pickVoice(s, () => true, Math.random, 'a')!.file).toBe('b');
    expect(pickVoice(spec(['a']), () => true, Math.random, 'a')!.file).toBe('a');
  });

  it('only picks decoded files, and none when none is ready', () => {
    const s = spec(['a', 'b', 'c']);
    for (let i = 0; i < 30; i++) expect(pickVoice(s, (f) => f === 'c')!.file).toBe('c');
    expect(pickVoice(s, () => false)).toBeNull();
  });

  it('a fixed generator gives a fixed voice (rnd 0 → first file, lowest pitch, full volume)', () => {
    const v = pickVoice(
      spec(['a', 'b'], { vol: 0.5, pitch: 0.1, volVar: 0.2 }),
      () => true,
      () => 0,
    );
    expect(v).toEqual({ file: 'a', rate: 0.9, gain: 0.5 });
  });
});

describe('audio bank: file or synthesizer', () => {
  const bank = {
    coin: spec(['coin-1', 'coin-2'], { cooldown: 0.07 }),
    win: spec(['win'], { cooldown: 0.8, duck: 1.6 }),
    storm: null,
  };

  it('uses the synthesizer until a file has decoded, then the file', () => {
    const ready = new Set<string>();
    const r = new SfxRouter(bank, (f) => ready.has(f));
    expect(r.plan('coin', 1)).toEqual({ kind: 'synth' });
    ready.add('coin-2');
    const p = r.plan('coin', 2);
    expect(p.kind).toBe('file');
    if (p.kind === 'file') expect(p.voice.file).toBe('coin-2');
  });

  it('keeps the synthesizer for ids without a file and for files that failed', () => {
    const r = new SfxRouter(bank, (f) => f !== 'win');
    expect(r.plan('storm', 1)).toEqual({ kind: 'synth' });
    expect(r.plan('win', 1)).toEqual({ kind: 'synth' });
    expect(r.plan('nope', 1)).toEqual({ kind: 'synth' });
  });

  it('applies the cooldown to both paths and passes the music duck on', () => {
    const r = new SfxRouter(bank, () => true);
    expect(r.plan('win', 1).kind).toBe('file');
    expect(r.plan('win', 1.5)).toEqual({ kind: 'skip' });
    const again = r.plan('win', 2);
    expect(again.kind === 'file' && again.duck).toBe(1.6);
    const synth = new SfxRouter(bank, () => false);
    expect(synth.plan('storm', 1)).toEqual({ kind: 'synth' });
    expect(synth.plan('storm', 1 + DEFAULT_COOLDOWN / 2)).toEqual({ kind: 'skip' });
  });

  it('alternates variants of a repeated sound', () => {
    const r = new SfxRouter(bank, () => true);
    const files: string[] = [];
    for (let i = 0; i < 6; i++) {
      const p = r.plan('coin', i);
      if (p.kind === 'file') files.push(p.voice.file);
    }
    expect(files).toHaveLength(6);
    expect(new Set(files)).toEqual(new Set(['coin-1', 'coin-2']));
    for (let i = 1; i < files.length; i++) expect(files[i]).not.toBe(files[i - 1]);
  });
});

describe('audio bank: loading', () => {
  it('fetches each file once, even when asked twice at the same time', async () => {
    const load = vi.fn((f: string) => Promise.resolve(`buf:${f}`));
    const cache = new SampleCache(load);
    expect(cache.status('a')).toBe('idle');
    const [x, y] = await Promise.all([cache.request('a'), cache.request('a')]);
    expect(x).toBe('buf:a');
    expect(y).toBe('buf:a');
    expect(await cache.request('a')).toBe('buf:a');
    expect(load).toHaveBeenCalledTimes(1);
    expect(cache.status('a')).toBe('ready');
    expect(cache.get('a')).toBe('buf:a');
  });

  it('a failed file resolves null, is remembered and never rejects', async () => {
    const load = vi.fn((f: string): Promise<string> => {
      if (f === 'boom') throw new Error('sync');
      return Promise.reject(new Error(`404 ${f}`));
    });
    const cache = new SampleCache<string>(load);
    await expect(cache.request('missing')).resolves.toBeNull();
    await expect(cache.request('boom')).resolves.toBeNull();
    expect(cache.status('missing')).toBe('failed');
    expect(cache.has('missing')).toBe(false);
    expect(cache.get('missing')).toBeNull();
    await expect(cache.request('missing')).resolves.toBeNull();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('loads a list in order with a bounded number in flight, through failures', async () => {
    let inFlight = 0;
    let peak = 0;
    const started: string[] = [];
    const cache = new SampleCache<string>(async (f) => {
      started.push(f);
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 2));
      inFlight--;
      if (f.startsWith('bad')) throw new Error('decode');
      return f;
    });
    const files = ['a', 'bad1', 'b', 'c', 'bad2', 'd', 'e'];
    await cache.requestAll(files, 3);
    expect(started).toEqual(files);
    expect(peak).toBe(3);
    expect(files.filter((f) => cache.status(f) === 'ready')).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(files.filter((f) => cache.status(f) === 'failed')).toEqual(['bad1', 'bad2']);
  });

  it('a router over the cache plays files that loaded and synthesizes the one that failed', async () => {
    const cache = new SampleCache<string>((f) =>
      f === 'sfx/coin-2.mp3' ? Promise.reject(new Error('x')) : Promise.resolve(f),
    );
    await cache.requestAll(SFX_BANK.coin!.files);
    const r = new SfxRouter(
      SFX_BANK,
      (f) => cache.has(f),
      () => 0.99,
    );
    const files = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const p = r.plan('coin', i);
      expect(p.kind).toBe('file');
      if (p.kind === 'file') files.add(p.voice.file);
    }
    expect(files.has('sfx/coin-2.mp3')).toBe(false);
    const none = new SfxRouter(SFX_BANK, () => false);
    expect(none.plan('coin', 0)).toEqual({ kind: 'synth' });
  });
});
