/**
 * The ALLIANCE screen's way to the server (M5), like `WorldPort` for the map.
 *
 * - Online, membership, helps, gifts, donations, the shop, rallies and the Colossus finish are
 *   intents (`session.request`, with an Idempotency-Key where the contract asks for one); reads are
 *   plain GETs. Chat goes over the socket (`{type:'chat'}`) and falls back to `POST /alliance/chat`.
 *   Pushed `alliance.*` / `rally.updated` events update a small store (chat lines, rallies) and are
 *   de-duplicated here; the session resyncs the city for everything but chat.
 * - Local play has no alliances: every call is a no-op, except the Frost Colossus finish, which
 *   runs the shared `finishColossus` on the save and grants the tier reward to the city, and the
 *   Ice Wyrm (the weekly alliance boss), fought next to a simulated alliance (`sim/boss`).
 */
import { t as tr, type AllianceRank, type AllianceShopId, type AllianceTechId } from '@thawline/content';
import {
  AllianceError,
  addShards,
  bannerHero,
  finishColossus,
  type AllianceCreateBody,
  type AllianceEvent,
  type AllianceListBody,
  type AllianceMeBody,
  type AllianceResultBody,
  type AllianceShopResultBody,
  type AllianceSummary,
  type BossAttackResultBody,
  type BossRankRow,
  type BossSummary,
  type ChatPageBody,
  type ChatSendResultBody,
  type ChatWire,
  type ColossusFinish,
  type DonateResultBody,
  type GiftClaimResultBody,
  type HelpAllResultBody,
  type HeroId,
  type RallyResultBody,
  type RallyWire,
  type TypeCounts,
} from '@thawline/shared';
import { chiefMul, leaderMul } from '../sim/army';
import { localBossAttack, localBossRanking, localBossSummary, settleLocalBoss } from '../sim/boss';
import type { City } from '../sim/city';
import { localColossusCap, type ColossusEnd } from '../sim/colossus';
import { ApiError, newIdempotencyKey } from './api';
import { armyErrorText } from './army-port';
import type { ServerSession } from './session';

export type { AllianceEvent };

const ALLIANCE_EVENTS: ReadonlySet<string> = new Set([
  'alliance.chat',
  'alliance.help',
  'alliance.updated',
  'alliance.gift',
  'rally.updated',
  'alliance.chat.deleted',
]);

export const isAllianceEvent = (m: { type: string }): m is AllianceEvent => ALLIANCE_EVENTS.has(m.type);

/**
 * Identity of an alliance event. Chat lines and rally states have ids; helps and gifts do not, so a
 * repeat of the same one within `REPEAT_MS` counts as a duplicate (socket redelivery).
 */
export function allianceEventKey(e: AllianceEvent): { key: string; window: boolean } {
  switch (e.type) {
    case 'alliance.chat':
      return { key: `ac:${e.message.id}`, window: false };
    case 'alliance.chat.deleted':
      return { key: `ad:${e.id}`, window: false };
    case 'rally.updated':
      return { key: `ru:${e.rally.id}:${e.rally.status}:${e.rally.members.length}`, window: false };
    case 'alliance.help':
      return { key: `ah:${e.from}:${e.n}`, window: true };
    case 'alliance.gift':
      return { key: `ag:${e.n}`, window: true };
    case 'alliance.updated':
      return { key: `au:${e.reason}`, window: true };
  }
}

const REPEAT_MS = 1500;

/** Drops alliance events already seen (bounded memory). */
export class AllianceDedup {
  private readonly seen = new Map<string, number>();
  constructor(
    private readonly now: () => number = () => Date.now(),
    private readonly cap = 500,
  ) {}

  fresh(e: AllianceEvent): boolean {
    const { key, window } = allianceEventKey(e);
    const at = this.seen.get(key);
    const now = this.now();
    if (at !== undefined && (!window || now - at < REPEAT_MS)) return false;
    this.seen.delete(key);
    this.seen.set(key, now);
    if (this.seen.size > this.cap) this.seen.delete(this.seen.keys().next().value!);
    return true;
  }
}

export interface AlliancePort {
  readonly online: boolean;
  /** My player id (online), to mark my chat lines and member row. */
  readonly myId: string | null;
  /** Bumped whenever the store (me, chat, rallies) changes. */
  readonly version: number;
  /** The last `/alliance/me` (null before the first load or outside an alliance). */
  me(): AllianceMeBody | null;
  /** Chat lines, oldest first, and whether older pages exist. */
  chat(): readonly ChatWire[];
  chatMore(): boolean;
  /** Rallies known now (from `/alliance/me` and `rally.updated`). */
  rallies(): readonly RallyWire[];
  /** Keep the store in step with the city (loads `/alliance/me` after joining, clears on leaving). */
  tick(): void;
  list(q: string): Promise<AllianceSummary[] | null>;
  refresh(): Promise<AllianceMeBody | null>;
  /** Load the newest chat page, or the page before the oldest line. */
  loadChat(older?: boolean): Promise<void>;
  create(b: AllianceCreateBody): Promise<AllianceResultBody | null>;
  join(id: string): Promise<AllianceResultBody | null>;
  leave(): Promise<AllianceResultBody | null>;
  kick(playerId: string): Promise<boolean>;
  setRank(playerId: string, rank: AllianceRank): Promise<boolean>;
  send(text: string): Promise<boolean>;
  helpAll(): Promise<HelpAllResultBody | null>;
  claimGifts(): Promise<GiftClaimResultBody | null>;
  donate(tech: AllianceTechId): Promise<DonateResultBody | null>;
  buy(id: AllianceShopId): Promise<AllianceShopResultBody | null>;
  startRally(tid: string, n: TypeCounts, hero: HeroId | null): Promise<RallyResultBody | null>;
  joinRally(id: string, n: TypeCounts, hero: HeroId | null): Promise<RallyResultBody | null>;
  /** Score a finished Colossus fight (server or local) and grant its reward. */
  finishColossus(e: ColossusEnd): Promise<ColossusFinish | null>;
  /** Ice Wyrm, the weekly alliance boss, as I see it (null online outside an alliance). */
  boss(): BossSummary | null;
  /** This week's boss damage ranking (online from `/alliance/me`; local play's simulated members). */
  bossRanking(): BossRankRow[];
  /** One attack on the boss with the saved lineup (the server computes the damage online). */
  attackBoss(): Promise<BossAttackResultBody | null>;
  /** A pushed event: updates the store; false when it is a duplicate. */
  onEvent(e: AllianceEvent): boolean;
  /** Hide a blocked chief's lines now (M8; the server leaves them out of later pages). */
  hideFrom(playerId: string): void;
}

/** The id local play's ranking gives the player. */
export const LOCAL_ME = 'me';
/** Local play plays the simulated members' boss attacks this often (ms). */
const BOSS_SETTLE_MS = 5000;

/** Local play: no alliances; the Colossus finishes on the save; the Ice Wyrm runs on the save. */
export class LocalAlliancePort implements AlliancePort {
  readonly online = false;
  readonly myId = null;
  readonly version = 0;
  private settledAt = 0;

  constructor(
    private readonly c: City,
    private readonly persist: () => void = () => undefined,
  ) {}

  me(): AllianceMeBody | null {
    return null;
  }
  chat(): readonly ChatWire[] {
    return [];
  }
  chatMore(): boolean {
    return false;
  }
  rallies(): readonly RallyWire[] {
    return [];
  }
  tick(): void {
    const t0 = Date.now();
    if (t0 - this.settledAt < BOSS_SETTLE_MS) return;
    this.settledAt = t0;
    if (settleLocalBoss(this.c, this.c.now())) this.persist();
  }
  hideFrom(): void {}
  list(): Promise<AllianceSummary[] | null> {
    return Promise.resolve(null);
  }
  refresh(): Promise<AllianceMeBody | null> {
    return Promise.resolve(null);
  }
  loadChat(): Promise<void> {
    return Promise.resolve();
  }
  private offline<T>(v: T): Promise<T> {
    this.c.fx.toast(tr('ally.offline'), 'bad');
    return Promise.resolve(v);
  }
  create(): Promise<AllianceResultBody | null> {
    return this.offline(null);
  }
  join(): Promise<AllianceResultBody | null> {
    return this.offline(null);
  }
  leave(): Promise<AllianceResultBody | null> {
    return this.offline(null);
  }
  kick(): Promise<boolean> {
    return this.offline(false);
  }
  setRank(): Promise<boolean> {
    return this.offline(false);
  }
  send(): Promise<boolean> {
    return this.offline(false);
  }
  helpAll(): Promise<HelpAllResultBody | null> {
    return this.offline(null);
  }
  claimGifts(): Promise<GiftClaimResultBody | null> {
    return this.offline(null);
  }
  donate(): Promise<DonateResultBody | null> {
    return this.offline(null);
  }
  buy(): Promise<AllianceShopResultBody | null> {
    return this.offline(null);
  }
  startRally(): Promise<RallyResultBody | null> {
    return this.offline(null);
  }
  joinRally(): Promise<RallyResultBody | null> {
    return this.offline(null);
  }
  onEvent(): boolean {
    return false;
  }

  boss(): BossSummary | null {
    return localBossSummary(this.c, this.c.now());
  }
  bossRanking(): BossRankRow[] {
    return localBossRanking(this.c, this.c.now(), LOCAL_ME);
  }
  attackBoss(): Promise<BossAttackResultBody | null> {
    try {
      const r = localBossAttack(this.c);
      this.persist();
      return Promise.resolve(r);
    } catch (err) {
      if (err instanceof AllianceError) {
        this.c.fx.toast(armyErrorText(err.code), 'bad');
        return Promise.resolve(null);
      }
      throw err;
    }
  }

  finishColossus(e: ColossusEnd): Promise<ColossusFinish | null> {
    const c = this.c;
    const now = c.now();
    try {
      const r = finishColossus(
        c.colossus,
        e.n,
        e.dmg,
        now,
        localColossusCap(c, leaderMul(c), chiefMul(c)),
        c.pacing,
        bannerHero(now, c.pacing.bannerRotationSec),
      );
      c.grant({ g: r.reward.g, t: r.reward.t, s5: r.reward.s5 });
      for (const [id, n] of Object.entries(r.reward.sh ?? {})) if (n) addShards(c.army, id as HeroId, n);
      this.persist();
      return Promise.resolve(r);
    } catch (err) {
      if (err instanceof AllianceError) {
        c.fx.toast(armyErrorText(err.code), 'bad');
        return Promise.resolve(null);
      }
      throw err;
    }
  }
}

/** Newest-last merge of chat lines by id. */
export function mergeChat(a: readonly ChatWire[], b: readonly ChatWire[], keep = 300): ChatWire[] {
  const by = new Map<string, ChatWire>();
  for (const m of a) by.set(m.id, m);
  for (const m of b) by.set(m.id, m);
  return [...by.values()].sort((x, y) => x.at - y.at || (x.id < y.id ? -1 : 1)).slice(-keep);
}

/** Online: intents through the session queue, reads straight from the API. */
export class ServerAlliancePort implements AlliancePort {
  readonly online = true;
  private v = 0;
  private meBody: AllianceMeBody | null = null;
  private lines: ChatWire[] = [];
  private more = false;
  private rallyMap = new Map<string, RallyWire>();
  private loading: Promise<AllianceMeBody | null> | null = null;
  private loadedFor: string | null = null;
  private chatFor: string | null = null;
  private nextTry = 0;
  private readonly dedup: AllianceDedup;

  constructor(
    private readonly s: ServerSession,
    private readonly c: City,
  ) {
    this.dedup = new AllianceDedup(() => Date.now());
  }

  get version(): number {
    return this.v;
  }

  get myId(): string | null {
    return this.s.api.playerId ?? null;
  }

  me(): AllianceMeBody | null {
    return this.meBody;
  }
  chat(): readonly ChatWire[] {
    return this.lines;
  }
  chatMore(): boolean {
    return this.more;
  }
  rallies(): readonly RallyWire[] {
    const now = this.c.now();
    return [...this.rallyMap.values()].filter((r) => r.status === 'gather' && r.gatherEndsAt > now);
  }

  private bump(): void {
    this.v++;
  }

  tick(): void {
    const id = this.c.ally?.id ?? null;
    if (id && this.loadedFor !== id && !this.loading && Date.now() >= this.nextTry) {
      this.nextTry = Date.now() + 5000;
      void this.refresh();
    } else if (!id && this.loadedFor) this.clear();
  }

  private clear(): void {
    this.meBody = null;
    this.lines = [];
    this.more = false;
    this.rallyMap.clear();
    this.loadedFor = null;
    this.chatFor = null;
    this.c.allyNames = [];
    this.bump();
  }

  /** Errors of plain (non-intent) calls: toast the server's reason. */
  private toastError(e: unknown): void {
    const code = e instanceof ApiError ? (e.network ? 'network' : e.code) : 'generic';
    this.c.fx.toast(armyErrorText(code), 'bad');
  }

  private async req<R>(path: string, body: unknown, key?: string): Promise<R | null> {
    try {
      return await this.s.request<R>(path, body, key);
    } catch {
      return null; // the session already showed the error and resyncs
    }
  }

  async list(q: string): Promise<AllianceSummary[] | null> {
    try {
      const r = await this.s.api.get<AllianceListBody>(`/alliance/list?q=${encodeURIComponent(q.trim())}`);
      return r.alliances;
    } catch (e) {
      this.toastError(e);
      return null;
    }
  }

  refresh(): Promise<AllianceMeBody | null> {
    if (this.loading) return this.loading;
    const run = (async () => {
      try {
        const r = await this.s.api.get<AllianceMeBody>('/alliance/me');
        this.adoptMe(r);
        return r;
      } catch {
        return null;
      } finally {
        this.loading = null;
      }
    })();
    this.loading = run;
    return run;
  }

  private adoptMe(r: AllianceMeBody): void {
    const id = r.alliance?.id ?? null;
    if (id !== this.loadedFor) {
      this.lines = [];
      this.more = false;
      this.chatFor = null;
    }
    this.meBody = r.alliance ? r : null;
    this.loadedFor = id;
    this.rallyMap = new Map(r.rallies.map((x) => [x.id, x]));
    const me = this.s.api.playerId;
    this.c.allyNames = r.members.filter((m) => m.id !== me).map((m) => m.name);
    this.bump();
  }

  async loadChat(older = false): Promise<void> {
    const id = this.c.ally?.id ?? this.loadedFor;
    if (!id) return;
    if (!older && this.chatFor === id && this.lines.length) return;
    const before = older ? this.lines[0]?.id : undefined;
    try {
      const r = await this.s.api.get<ChatPageBody>(
        '/alliance/chat' + (before ? `?before=${encodeURIComponent(before)}` : ''),
      );
      this.lines = mergeChat(r.messages, this.lines);
      if (older || !this.chatFor) this.more = r.more;
      this.chatFor = id;
      this.bump();
    } catch (e) {
      this.toastError(e);
    }
  }

  async create(b: AllianceCreateBody): Promise<AllianceResultBody | null> {
    const r = await this.req<AllianceResultBody>('/alliance/create', b, newIdempotencyKey('allyCreate'));
    if (r) await this.refresh();
    return r;
  }

  async join(id: string): Promise<AllianceResultBody | null> {
    const r = await this.req<AllianceResultBody>('/alliance/join', { id }, newIdempotencyKey('allyJoin'));
    if (r) await this.refresh();
    return r;
  }

  async leave(): Promise<AllianceResultBody | null> {
    const r = await this.req<AllianceResultBody>('/alliance/leave', {});
    if (r) this.clear();
    return r;
  }

  async kick(playerId: string): Promise<boolean> {
    const r = await this.req<AllianceMeBody>('/alliance/kick', { playerId });
    if (r) this.adoptMe(r);
    return !!r;
  }

  async setRank(playerId: string, rank: AllianceRank): Promise<boolean> {
    const r = await this.req<AllianceMeBody>('/alliance/rank', { playerId, rank });
    if (r) this.adoptMe(r);
    return !!r;
  }

  async send(text: string): Promise<boolean> {
    const msg = text.trim();
    if (!msg) {
      this.c.fx.toast(armyErrorText('chat_empty'), 'bad');
      return false;
    }
    if (this.s.sendSocket({ type: 'chat', text: msg })) return true;
    try {
      const r = await this.s.api.post<ChatSendResultBody>('/alliance/chat', { text: msg });
      this.lines = mergeChat(this.lines, [r.message]);
      this.bump();
      return true;
    } catch (e) {
      this.toastError(e);
      return false;
    }
  }

  helpAll(): Promise<HelpAllResultBody | null> {
    return this.req<HelpAllResultBody>('/alliance/help', {}, newIdempotencyKey('allyHelp'));
  }

  claimGifts(): Promise<GiftClaimResultBody | null> {
    return this.req<GiftClaimResultBody>('/alliance/gifts/claim', {}, newIdempotencyKey('allyGifts'));
  }

  async donate(tech: AllianceTechId): Promise<DonateResultBody | null> {
    const r = await this.req<DonateResultBody>('/alliance/donate', { tech }, newIdempotencyKey('allyDonate'));
    if (r && this.meBody?.alliance) {
      this.meBody = { ...this.meBody, alliance: { ...this.meBody.alliance, techs: r.techs } };
      this.bump();
    }
    return r;
  }

  buy(id: AllianceShopId): Promise<AllianceShopResultBody | null> {
    return this.req<AllianceShopResultBody>('/alliance/shop', { id }, newIdempotencyKey('allyShop'));
  }

  private adoptRally(r: RallyWire): void {
    this.rallyMap.set(r.id, r);
    if (this.meBody) this.meBody = { ...this.meBody, rallies: [...this.rallyMap.values()] };
    this.bump();
  }

  async startRally(tid: string, n: TypeCounts, hero: HeroId | null): Promise<RallyResultBody | null> {
    const r = await this.req<RallyResultBody>('/rally/start', { tid, n, hero }, newIdempotencyKey('rally'));
    if (r) this.adoptRally(r.rally);
    return r;
  }

  async joinRally(id: string, n: TypeCounts, hero: HeroId | null): Promise<RallyResultBody | null> {
    const r = await this.req<RallyResultBody>('/rally/join', { id, n, hero }, newIdempotencyKey('rallyJoin'));
    if (r) this.adoptRally(r.rally);
    return r;
  }

  finishColossus(e: ColossusEnd): Promise<ColossusFinish | null> {
    return this.req<ColossusFinish>(
      '/colossus/finish',
      { n: e.n, dmg: Math.floor(e.dmg) },
      `colossus:${this.s.api.playerId ?? ''}:${e.n}`,
    );
  }

  hideFrom(playerId: string): void {
    this.lines = this.lines.filter((l) => l.from?.id !== playerId);
    this.bump();
  }

  boss(): BossSummary | null {
    return this.c.ally?.id ? (this.c.ally.boss ?? null) : null;
  }
  bossRanking(): BossRankRow[] {
    return this.meBody?.boss?.ranking ?? [];
  }
  async attackBoss(): Promise<BossAttackResultBody | null> {
    const r = await this.req<BossAttackResultBody>('/alliance/boss/attack', {}, newIdempotencyKey('boss'));
    if (r) void this.refresh();
    return r;
  }

  onEvent(e: AllianceEvent): boolean {
    if (!this.dedup.fresh(e)) return false;
    switch (e.type) {
      case 'alliance.chat':
        this.lines = mergeChat(this.lines, [e.message]);
        this.bump();
        break;
      case 'alliance.chat.deleted':
        this.lines = this.lines.filter((l) => l.id !== e.id);
        this.bump();
        break;
      case 'rally.updated':
        this.adoptRally(e.rally);
        break;
      case 'alliance.updated':
        void this.refresh();
        break;
      case 'alliance.help':
      case 'alliance.gift':
        break;
    }
    return true;
  }
}
