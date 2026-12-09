/** Client error reports (`net/errors.ts`): dedupe, the per-session cap, no recursion, capture. */
import { describe, expect, it } from 'vitest';
import { ANALYTICS } from '@thawline/content';
import type { AnalyticsBatchBody } from '@thawline/shared';
import { Analytics, type AnalyticsProps, type SinkOptions } from '../src/net/analytics';
import { ErrorReporter, describeError, shortUa, type ErrorTarget } from '../src/net/errors';

type Sent = { name: string; props: AnalyticsProps };

function reporter(max?: number) {
  const sent: Sent[] = [];
  const r = new ErrorReporter(max);
  r.bind((name, props) => void sent.push({ name, props }));
  return { r, sent };
}

/** A stand-in for `window`: keeps the listeners so a test can fire them. */
function fakeWindow() {
  const on = new Map<string, ((e: Event) => void)[]>();
  const win: ErrorTarget = {
    addEventListener: (type, fn) => void on.set(type, [...(on.get(type) ?? []), fn]),
  };
  const fire = (type: string, e: object) => {
    for (const fn of on.get(type) ?? []) fn(e as Event);
  };
  return { win, fire };
}

describe('ErrorReporter', () => {
  it('reports each place + message once a session', () => {
    const { r, sent } = reporter();
    expect(r.report('loop', new TypeError('x is undefined'))).toBe(true);
    expect(r.report('loop', new TypeError('x is undefined'))).toBe(false);
    // the same message elsewhere is another report
    expect(r.report('promise', new TypeError('x is undefined'))).toBe(true);
    // the same error object only once, wherever it surfaces again
    const e = new Error('boot failed');
    expect(r.report('boot', e)).toBe(true);
    expect(r.report('promise', e)).toBe(false);
    expect(sent.map((s) => [s.props.where, s.props.msg])).toEqual([
      ['loop', 'TypeError: x is undefined'],
      ['promise', 'TypeError: x is undefined'],
      ['boot', 'Error: boot failed'],
    ]);
    expect(sent.every((s) => s.name === 'error')).toBe(true);
    expect(r.reported).toBe(3);
  });

  it('stops at the per-session cap', () => {
    const { r, sent } = reporter();
    expect(r.max).toBe(ANALYTICS.errorsPerSession);
    for (let i = 0; i < 50; i++) r.report('window', new Error('e' + i));
    expect(sent).toHaveLength(ANALYTICS.errorsPerSession);
    expect(r.reported).toBe(ANALYTICS.errorsPerSession);
    expect(r.report('webgl', 'WebGL context lost')).toBe(false);
  });

  it('never throws and never reports itself when the analytics code fails', () => {
    const r = new ErrorReporter();
    let calls = 0;
    const { win, fire } = fakeWindow();
    r.install(win);
    r.bind(() => {
      if (++calls > 1) return;
      // the analytics code throwing reaches window `error` (and reports again) synchronously
      fire('error', { error: new Error('inside analytics'), message: 'inside analytics' });
      r.report('promise', new Error('nested'));
      throw new Error('analytics broke');
    });
    expect(() => r.report('loop', new Error('first'))).not.toThrow();
    expect(calls).toBe(1);
    // a thrown value whose toString throws is dropped quietly
    const evil = Object.create(Error.prototype, {
      toString: {
        value: () => {
          throw new Error('no');
        },
      },
    }) as Error;
    expect(r.report('window', evil)).toBe(false);
    // reporting still works afterwards
    expect(r.report('loop', new Error('second'))).toBe(true);
    expect(calls).toBe(2);
  });

  it('holds reports made before analytics exists and adds the device context as they go', () => {
    const r = new ErrorReporter();
    r.report('window', new Error('early'));
    r.report('window', new Error('early'));
    const sent: Sent[] = [];
    let ctxCalls = 0;
    r.bind(
      (name, props) => void sent.push({ name, props }),
      () => {
        ctxCalls++;
        return { build: '1.0.0', platform: 'android', mode: 'online', where: 'ignored' };
      },
    );
    expect(sent).toHaveLength(1);
    expect(sent[0]!.props).toMatchObject({
      build: '1.0.0',
      platform: 'android',
      mode: 'online',
      where: 'window',
    });
    r.report('loop', new Error('later'));
    expect(sent).toHaveLength(2);
    expect(ctxCalls).toBe(2);
  });

  it('listens for window errors, failed loads and unhandled rejections', () => {
    const { r, sent } = reporter();
    const { win, fire } = fakeWindow();
    r.install(win);
    fire('error', { error: new RangeError('bad index'), message: 'bad index' });
    // a cross-origin script: no error object
    fire('error', {
      error: null,
      message: 'Script error.',
      filename: 'https://cdn.example/x.js?v=2',
      lineno: 3,
      colno: 9,
    });
    fire('error', { target: { tagName: 'SCRIPT', src: 'https://play.example/assets/index-abc.js?v=1' } });
    fire('error', { target: { tagName: 'LINK', src: '', href: 'https://play.example/assets/main.css' } });
    fire('error', { target: { tagName: 'VIDEO', src: 'https://play.example/intro.mp4' } });
    fire('unhandledrejection', { reason: new Error('Failed to fetch dynamically imported module') });
    fire('unhandledrejection', { reason: 'plain string' });
    fire('unhandledrejection', { reason: { code: 42 } });
    expect(sent.map((s) => [s.props.where, s.props.msg])).toEqual([
      ['window', 'RangeError: bad index'],
      ['window', 'Script error.'],
      ['resource', 'script failed to load: /assets/index-abc.js'],
      ['resource', 'link failed to load: /assets/main.css'],
      ['promise', 'Error: Failed to fetch dynamically imported module'],
      ['promise', 'plain string'],
      ['promise', '{"code":42}'],
    ]);
    expect(sent[1]!.props.stack).toBe('/x.js:3:9');
  });
});

describe('describeError', () => {
  it('trims the message and the stack, dropping origins and the repeated first line', () => {
    const e = new Error('m'.repeat(500));
    e.stack =
      `Error: ${'m'.repeat(500)}\n` +
      Array.from(
        { length: 60 },
        (_, i) => `    at f${i} (https://play.example/assets/index-abc.js:1:${i})`,
      ).join('\n');
    const d = describeError(e);
    expect(d.msg).toBe(('Error: ' + 'm'.repeat(500)).slice(0, ANALYTICS.errorProps.msg));
    expect(d.stack.startsWith('at f0 (/assets/index-abc.js:1:0)\nat f1 (')).toBe(true);
    expect(d.stack).toHaveLength(ANALYTICS.errorProps.stack);
    expect(describeError(undefined)).toEqual({ msg: 'undefined', stack: '' });
    expect(describeError('  two\n lines ')).toEqual({ msg: 'two lines', stack: '' });
    expect(describeError('').msg).toBe('(no message)');
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(describeError(loop).msg).toBe('[object Object]');
  });

  it('shortens user agents to browser, system and web view', () => {
    expect(
      shortUa(
        'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36',
      ),
    ).toBe('Chrome 131 / Android 14 wv');
    expect(
      shortUa(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Safari 18 / iOS 18');
    expect(
      shortUa(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
      ),
    ).toBe('Edge 131 / Windows');
    expect(shortUa('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0')).toBe(
      'Firefox 133 / Linux',
    );
    expect(shortUa('curl/8.5')).toBe('curl/8.5');
  });
});

describe('error reports through Analytics', () => {
  it('sends the longer message and stack of an error event; local play sends nothing', () => {
    const sent: AnalyticsBatchBody[] = [];
    const opts: (SinkOptions | undefined)[] = [];
    const a = new Analytics((b, o) => {
      sent.push(b);
      opts.push(o);
      return Promise.resolve();
    });
    const r = new ErrorReporter();
    r.bind((name, props) => a.track(name, props));
    const e = new Error('x'.repeat(400));
    e.stack = 'y'.repeat(3000);
    r.report('loop', e, { ua: 'u'.repeat(300) });
    a.flush();
    const p = sent[0]!.events[0]!.props!;
    expect((p.msg as string).length).toBe(ANALYTICS.errorProps.msg);
    expect((p.stack as string).length).toBe(ANALYTICS.errorProps.stack);
    expect((p.ua as string).length).toBe(ANALYTICS.propMax);
    expect(opts).toEqual([undefined]);

    const local = new Analytics(null);
    const lr = new ErrorReporter();
    lr.bind((name, props) => local.track(name, props));
    expect(lr.report('window', new Error('offline game'))).toBe(true);
    expect(local.pending).toBe(0);
  });

  it('flushes as the page is hidden, asking the request to outlive the page', () => {
    const opts: (SinkOptions | undefined)[] = [];
    const a = new Analytics((_, o) => {
      opts.push(o);
      return Promise.resolve();
    });
    const listeners: (() => void)[] = [];
    const doc = { hidden: false, addEventListener: (_: string, f: () => void) => void listeners.push(f) };
    a.attach(() => 0, doc as unknown as Pick<Document, 'addEventListener' | 'hidden'>);
    a.track('error', { where: 'loop', msg: 'x' });
    doc.hidden = true;
    listeners[0]!();
    expect(opts).toEqual([{ final: true }]);
  });
});
