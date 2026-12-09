/**
 * Client analytics (M7, HANDOFF §5.7): funnel and screen events from `ANALYTICS_EVENTS`, sent in
 * batches of at most 50 to `POST /analytics/batch`, flushed every 30 s and when the page is hidden
 * or closed (those last batches ask to outlive the page: `final`). Best effort: a failed batch is
 * dropped (offline, rate limited), and local play sends nothing. Purchases, claims and spins are
 * logged by the server itself; uncaught errors come from `errors.ts`.
 */
import { ANALYTICS, type AnalyticsEventName } from '@thawline/content';
import type { AnalyticsBatchBody } from '@thawline/shared';

export type AnalyticsProps = Record<string, string | number | boolean>;
type AnalyticsEvent = AnalyticsBatchBody['events'][number];

export interface SinkOptions {
  /** The page is being hidden or closed: the request should outlive it (fetch `keepalive`). */
  final?: boolean;
}

/** Where batches go (null: nowhere, local play). */
export type AnalyticsSink = ((body: AnalyticsBatchBody, o?: SinkOptions) => Promise<unknown>) | null;

export interface AnalyticsOptions {
  now?: () => number;
  flushEveryMs?: number;
  /** Events kept while waiting for a flush (the oldest are dropped first). */
  maxQueue?: number;
}

const ERROR_PROPS: Readonly<Record<string, number>> = ANALYTICS.errorProps;

/**
 * The server takes keys up to 32 characters and strings up to 100 (else the whole batch fails); an
 * `error` event's `msg` and `stack` may be longer (`ANALYTICS.errorProps`).
 */
function clean(name: AnalyticsEventName, p: AnalyticsProps): AnalyticsProps {
  const o: AnalyticsProps = {};
  for (const [k, v] of Object.entries(p)) {
    const max = (name === 'error' ? ERROR_PROPS[k] : undefined) ?? ANALYTICS.propMax;
    o[k.slice(0, 32)] =
      typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' && !Number.isFinite(v) ? 0 : v;
  }
  return o;
}

export class Analytics {
  private q: AnalyticsEvent[] = [];
  private readonly now: () => number;
  private readonly maxQueue: number;
  readonly flushEveryMs: number;

  constructor(
    private readonly sink: AnalyticsSink,
    o: AnalyticsOptions = {},
  ) {
    this.now = o.now ?? (() => Date.now());
    this.flushEveryMs = o.flushEveryMs ?? 30_000;
    this.maxQueue = o.maxQueue ?? 500;
  }

  get enabled(): boolean {
    return !!this.sink;
  }

  /** Events waiting to be sent. */
  get pending(): number {
    return this.q.length;
  }

  track(name: AnalyticsEventName, props?: AnalyticsProps): void {
    if (!this.sink) return;
    const e: AnalyticsEvent = { name, at: Math.round(this.now()) };
    if (props) e.props = clean(name, props);
    this.q.push(e);
    if (this.q.length > this.maxQueue) this.q.splice(0, this.q.length - this.maxQueue);
    if (this.q.length >= ANALYTICS.batchMax) this.flush();
  }

  /**
   * Send everything queued, in batches of `ANALYTICS.batchMax`; failures are dropped silently.
   * `final`: the page is going away (hidden or closed), the requests should outlive it.
   */
  flush(final = false): void {
    const send = this.sink;
    if (!send) return;
    while (this.q.length) {
      const events = this.q.splice(0, ANALYTICS.batchMax);
      try {
        void send({ events }, final ? { final } : undefined).catch(() => undefined);
      } catch {
        /* dropped */
      }
    }
  }

  /** Flush on an interval and when the page is hidden or closed (call once). */
  attach(
    si: (fn: () => void, ms: number) => unknown = (fn, ms) => setInterval(fn, ms),
    doc: Pick<Document, 'addEventListener' | 'hidden'> | null = typeof document !== 'undefined'
      ? document
      : null,
  ): void {
    if (!this.sink) return;
    si(() => this.flush(), this.flushEveryMs);
    if (!doc) return;
    let hiddenAt = 0;
    doc.addEventListener('visibilitychange', () => {
      if (doc.hidden) {
        hiddenAt = this.now();
        this.track('session_end');
        this.flush(true);
      } else if (hiddenAt) {
        this.track('session_start', { resumed: true, away: Math.round((this.now() - hiddenAt) / 1000) });
        hiddenAt = 0;
      }
    });
    if (typeof window !== 'undefined') window.addEventListener('pagehide', () => this.flush(true));
  }
}
