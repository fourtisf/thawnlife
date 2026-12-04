import type { Config } from './config';
import type { Db } from './db';
import type { AppleTokens } from './auth/apple-tokens';
import type { IdentityVerifier } from './auth/providers';
import type { TokenConfig } from './auth/tokens';
import type { Hub } from './realtime/hub';
import type { TimerScheduler } from './jobs/timers';
import type { ViewCache } from './game/viewcache';
import type { RankStore } from './game/ranks';
import type { LiveConfigReader } from './game/liveconfig';
import type { IapVerifier } from './iap/verify';
import type { Push } from './push/push';
import type { EmailSender } from './email/sender';

/** Everything route handlers need; tests swap the clock, identity verifier and Redis-backed parts. */
export interface AppContext {
  config: Config;
  db: Db;
  clock: () => number;
  tokens: TokenConfig;
  verifier: IdentityVerifier;
  /** Sign in with Apple refresh tokens, revoked on account deletion (M8). */
  apple: AppleTokens;
  hub: Hub;
  timers: TimerScheduler;
  /** World-map sector views (M4). */
  cache: ViewCache;
  /** Leaderboards on Redis sorted sets (M6). */
  ranks: RankStore;
  /** Store receipt checks (M7). */
  iap: IapVerifier;
  /** Push notifications (M7). */
  push: Push;
  /** Live-ops switches from the admin dashboard (M7). */
  live: LiveConfigReader;
  /** Sign-up and password-reset codes from the support mailbox. */
  email: EmailSender;
}
