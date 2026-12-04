/**
 * PvP's way to the source of truth (M6), like `WorldPort` for the world map.
 *
 * - Local play scouts and raids the prototype's rivals with the shared rules (`sim/pvp`); rankings
 *   and the arena need the game server, so their screens show an offline note.
 * - Online every PvP intent waits for the server (`session.request` with an Idempotency-Key): the
 *   server rolls raids and arena fights and owns protection, so the client only adopts its answers.
 *   Rankings and the arena are plain reads.
 */
import {
  ArmyError,
  mulberry32,
  scoutFresh,
  type ArenaBattleResultBody,
  type ArenaBody,
  type HeroId,
  type MailWire,
  type March,
  type MarchWire,
  type PvpEvent,
  type RaidSendResultBody,
  type RankBody,
  type Rng,
  type ScoutReport,
  type ScoutResultBody,
  type ShieldResultBody,
  type TypeCounts,
} from '@thawline/shared';
import type { RankBoard } from '@thawline/content';
import type { City } from '../sim/city';
import { raiseLocalShield, scoutRival, sendRivalRaid } from '../sim/pvp';
import { ensureLocalWorld, refreshWorldInfo } from '../sim/world';
import { ApiError, newIdempotencyKey } from './api';
import { armyErrorText } from './army-port';
import type { ServerSession } from './session';

export const isPvpEvent = (m: { type: string }): m is PvpEvent =>
  m.type === 'raid.incoming' || m.type === 'raid.cancelled' || m.type === 'city.scouted';

export interface RaidReq {
  /** Target: a player id (online) or a prototype rival id (local play). */
  id: string;
  n: TypeCounts;
  hero: HeroId | null;
}

export interface RaidSent {
  march: MarchWire;
  /** My own Peace Shield or newbie protection ended with it. */
  ended: boolean;
}

export interface PvpPort {
  readonly online: boolean;
  /** A fresh scout report of a target, if this device saw one (online; local cards compute it). */
  report(id: string): ScoutReport | null;
  scout(id: string): Promise<ScoutResultBody | null>;
  raid(req: RaidReq): Promise<RaidSent | null>;
  /** Raise (or extend) the Peace Shield; resolves with its end, null when refused. */
  shield(): Promise<number | null>;
  rank(board: RankBoard): Promise<RankBody | null>;
  /** The arena as last loaded (online). */
  readonly arenaState: ArenaBody | null;
  arena(): Promise<ArenaBody | null>;
  arenaRefresh(): Promise<ArenaBody | null>;
  arenaBattle(i: number): Promise<ArenaBattleResultBody | null>;
  /** Scout reports found in the mailbox (they survive a reload there). */
  noteMail(mails: readonly MailWire[]): void;
  /** A PvP push: adopt what it says about my city (the sync it triggers confirms it). */
  onEvent(e: PvpEvent): void;
}

const marchWire = ({ seed: _s, ...m }: March): MarchWire => m;

function refused<T>(c: City, e: unknown, fallback: T): T {
  if (e instanceof ArmyError) {
    c.fx.toast(armyErrorText(e.code), 'bad');
    if (e.code === 'not_enough_gems') c.onOffer?.('not_enough_gems');
    return fallback;
  }
  throw e;
}

/** Single-player: the prototype's rivals; no rankings or arena without a server. */
export class LocalPvpPort implements PvpPort {
  readonly online = false;
  readonly arenaState = null;
  private readonly rng: Rng;

  constructor(
    private readonly c: City,
    private readonly persist: () => void = () => undefined,
    rng?: Rng,
  ) {
    this.rng = rng ?? mulberry32((c.seed ^ Date.now() ^ 0x5bd1e995) >>> 0);
  }

  report(): ScoutReport | null {
    return null;
  }

  scout(id: string): Promise<ScoutResultBody | null> {
    try {
      const r = scoutRival(this.c, id);
      this.persist();
      return Promise.resolve(r);
    } catch (e) {
      return Promise.resolve(refused(this.c, e, null));
    }
  }

  raid(req: RaidReq): Promise<RaidSent | null> {
    const c = this.c;
    try {
      refreshWorldInfo(c);
      const lw = c.lw ?? ensureLocalWorld(c);
      const n = lw.seq++;
      const r = sendRivalRaid(
        c,
        req,
        { march: `k${n}`, raid: `r${n}` },
        Math.floor(this.rng() * 0x7fffffff) >>> 0,
      );
      c.st2.marches = (c.st2.marches ?? 0) + 1;
      this.persist();
      return Promise.resolve({ march: marchWire(r.march), ended: r.ended });
    } catch (e) {
      return Promise.resolve(refused(c, e, null));
    }
  }

  shield(): Promise<number | null> {
    try {
      const until = raiseLocalShield(this.c);
      this.persist();
      return Promise.resolve(until);
    } catch (e) {
      return Promise.resolve(refused(this.c, e, null));
    }
  }

  rank(): Promise<RankBody | null> {
    return Promise.resolve(null);
  }
  arena(): Promise<ArenaBody | null> {
    return Promise.resolve(null);
  }
  arenaRefresh(): Promise<ArenaBody | null> {
    return Promise.resolve(null);
  }
  arenaBattle(): Promise<ArenaBattleResultBody | null> {
    return Promise.resolve(null);
  }
  noteMail(): void {}
  onEvent(): void {}
}

/** Online: intents wait for the server; reads come straight from it. */
export class ServerPvpPort implements PvpPort {
  readonly online = true;
  private reports = new Map<string, ScoutReport>();
  private arenaBody: ArenaBody | null = null;

  constructor(
    private readonly s: ServerSession,
    private readonly c: City,
  ) {}

  get arenaState(): ArenaBody | null {
    return this.arenaBody;
  }

  report(id: string): ScoutReport | null {
    const r = this.reports.get(id);
    return r && scoutFresh(r.at, this.c.now()) ? r : null;
  }

  private keep(r: ScoutReport): void {
    const had = this.reports.get(r.id);
    if (!had || had.at < r.at) this.reports.set(r.id, r);
  }

  private async req<R>(path: string, body: unknown, key?: string): Promise<R | null> {
    try {
      return await this.s.request<R>(path, body, key);
    } catch {
      return null; // the session already showed the error and resyncs
    }
  }

  /** A plain read or post: errors become the usual toast. */
  private async read<R>(run: () => Promise<R>): Promise<R | null> {
    try {
      return await run();
    } catch (e) {
      this.c.fx.toast(armyErrorText(e instanceof ApiError ? e.code : 'network'), 'bad');
      return null;
    }
  }

  async scout(id: string): Promise<ScoutResultBody | null> {
    const r = await this.req<ScoutResultBody>('/scout', { playerId: id }, newIdempotencyKey('scout'));
    if (r) this.keep(r.report);
    return r;
  }

  async raid(req: RaidReq): Promise<RaidSent | null> {
    const now = this.c.now();
    const was = Math.max(this.c.pvp.shieldUntil, this.c.pvp.newbieUntil) > now;
    const r = await this.req<RaidSendResultBody>(
      '/raid/send',
      { playerId: req.id, n: req.n, hero: req.hero },
      newIdempotencyKey('raid'),
    );
    return r ? { march: r.march, ended: was } : null;
  }

  async shield(): Promise<number | null> {
    const r = await this.req<ShieldResultBody>('/shield/activate', {}, newIdempotencyKey('shield'));
    return r ? r.shieldUntil : null;
  }

  rank(board: RankBoard): Promise<RankBody | null> {
    return this.read(() => this.s.api.get<RankBody>('/rank/' + board));
  }

  async arena(): Promise<ArenaBody | null> {
    const r = await this.read(() => this.s.api.get<ArenaBody>('/arena'));
    if (r) this.arenaBody = r;
    return r;
  }

  async arenaRefresh(): Promise<ArenaBody | null> {
    const r = await this.read(() => this.s.api.post<ArenaBody>('/arena/refresh', {}));
    if (r) this.arenaBody = r;
    return r;
  }

  async arenaBattle(i: number): Promise<ArenaBattleResultBody | null> {
    const r = await this.req<ArenaBattleResultBody>('/arena/battle', { i }, newIdempotencyKey('arena'));
    if (r) this.arenaBody = r.arena;
    return r;
  }

  noteMail(mails: readonly MailWire[]): void {
    for (const m of mails) if (m.scout) this.keep(m.scout);
  }

  onEvent(e: PvpEvent): void {
    const P = this.c.pvp;
    if (e.type === 'raid.incoming' && !P.incoming.some((r) => r.id === e.raid.id))
      P.incoming = [...P.incoming, e.raid].sort((a, b) => a.ta - b.ta);
    else if (e.type === 'raid.cancelled') P.incoming = P.incoming.filter((r) => r.id !== e.id);
  }
}
