/**
 * Account settings (M8; App Store 5.1.1(v), 1.2 and 4.8, Play's account deletion and UGC rules):
 * the player id support asks for, Sign in with Apple / Google to keep the city on a new phone,
 * signing out, deleting the account, and reporting and blocking other chiefs.
 *
 * Online only. Local play keeps its city on the device and has no account: every call is a no-op.
 */
import { t as tr } from '@thawline/content';
import type { AccountInfo, BlockWire, ReportBody, SignInProvider } from '@thawline/shared';
import type { City } from '../sim/city';
import { ApiError } from './api';
import { armyErrorText } from './army-port';
import type { PushService } from './push';
import type { ServerSession } from './session';
import { noSignIn, type IdentityToken, type SignInDriver } from './signin';

export type LinkResult =
  | { k: 'linked' }
  | { k: 'cancelled' }
  | { k: 'failed' }
  /** Another account has this identity: `signIn(p, token)` opens it on this device instead. */
  | { k: 'in_use'; token: IdentityToken };

export interface AccountPort {
  readonly online: boolean;
  /** The sign-ins this build offers on this device (none on the web). */
  readonly providers: readonly SignInProvider[];
  info(): Promise<AccountInfo | null>;
  /** Add Apple / Google to this account, so a reinstall can sign back in. */
  link(p: SignInProvider): Promise<LinkResult>;
  /**
   * Open the account that has this identity on this device (or link it to this device's guest when
   * no account has it). The game reloads into it; false when nothing changed.
   */
  signIn(p: SignInProvider, token?: IdentityToken): Promise<boolean>;
  /** Sign out of a linked account: this device starts a new guest city (the game reloads). */
  signOut(): Promise<boolean>;
  /** Delete the account now (typed confirmation in the screen); the device is signed out. */
  deleteAccount(): Promise<boolean>;
  report(b: ReportBody): Promise<boolean>;
  blocks(): Promise<BlockWire[] | null>;
  block(playerId: string): Promise<boolean>;
  unblock(playerId: string): Promise<BlockWire[] | null>;
}

/** Local play: no account. */
export class LocalAccountPort implements AccountPort {
  readonly online = false;
  readonly providers: readonly SignInProvider[] = [];
  constructor(private readonly c: City) {}
  private offline<T>(v: T): Promise<T> {
    this.c.fx.toast(tr('account.offline'), 'bad');
    return Promise.resolve(v);
  }
  info(): Promise<AccountInfo | null> {
    return Promise.resolve(null);
  }
  link(): Promise<LinkResult> {
    return this.offline<LinkResult>({ k: 'failed' });
  }
  signIn(): Promise<boolean> {
    return this.offline(false);
  }
  signOut(): Promise<boolean> {
    return this.offline(false);
  }
  deleteAccount(): Promise<boolean> {
    return this.offline(false);
  }
  report(): Promise<boolean> {
    return this.offline(false);
  }
  blocks(): Promise<BlockWire[] | null> {
    return Promise.resolve(null);
  }
  block(): Promise<boolean> {
    return this.offline(false);
  }
  unblock(): Promise<BlockWire[] | null> {
    return this.offline(null);
  }
}

export interface ServerAccountOptions {
  session: ServerSession;
  push?: PushService | null;
  signIn?: SignInDriver;
  /** Start the game again (another account, or a new guest). */
  reload?: () => void;
}

export class ServerAccountPort implements AccountPort {
  readonly online = true;
  private readonly s: ServerSession;
  private readonly push: PushService | null;
  private readonly driver: SignInDriver;
  private readonly reload: () => void;

  constructor(
    private readonly c: City,
    o: ServerAccountOptions,
  ) {
    this.s = o.session;
    this.push = o.push ?? null;
    this.driver = o.signIn ?? noSignIn;
    this.reload = o.reload ?? (() => location.reload());
  }

  get providers(): readonly SignInProvider[] {
    return this.driver.providers;
  }

  private fail(e: unknown): void {
    const code = e instanceof ApiError ? (e.network ? 'network' : e.code) : 'generic';
    if (!(e instanceof ApiError)) console.warn('account', e);
    this.c.fx.toast(armyErrorText(code), 'bad');
  }

  private async call<T>(run: () => Promise<T>): Promise<T | null> {
    try {
      return await run();
    } catch (e) {
      this.fail(e);
      return null;
    }
  }

  info(): Promise<AccountInfo | null> {
    return this.call(() => this.s.api.get<AccountInfo>('/account'));
  }

  private async token(p: SignInProvider): Promise<IdentityToken | null | 'failed'> {
    try {
      return await this.driver.token(p);
    } catch (e) {
      console.warn('sign-in', e);
      this.c.fx.toast(tr('account.signInFailed'), 'bad');
      return 'failed';
    }
  }

  async link(p: SignInProvider): Promise<LinkResult> {
    const token = await this.token(p);
    if (token === 'failed') return { k: 'failed' };
    if (!token) return { k: 'cancelled' };
    try {
      await this.s.api.post('/auth/link', { provider: p, ...token });
      return { k: 'linked' };
    } catch (e) {
      if (e instanceof ApiError && e.code === 'identity_in_use') return { k: 'in_use', token };
      this.fail(e);
      return { k: 'failed' };
    }
  }

  async signIn(p: SignInProvider, given?: IdentityToken): Promise<boolean> {
    const token = given ?? (await this.token(p));
    if (!token || token === 'failed') return false;
    const before = this.s.api.playerId;
    // report what was gathered while this account is still the one signed in
    this.s.save();
    await this.s.idle();
    // pushes for the account on screen stop reaching this device (the next one registers at start)
    await this.push?.unregister();
    const r = await this.call(() => this.s.api.signInWith(p, token));
    if (!r) return false;
    if (r.playerId === before) {
      this.c.fx.toast(tr('account.linked', { provider: tr(`account.provider.${p}`) }), 'good');
      return false;
    }
    this.s.close();
    this.reload();
    return true;
  }

  async signOut(): Promise<boolean> {
    this.s.save();
    await this.s.idle();
    await this.push?.unregister();
    const ok = await this.call(() => this.s.api.post('/auth/logout'));
    if (ok === null) return false;
    this.s.close();
    this.s.api.forgetDevice();
    this.reload();
    return true;
  }

  async deleteAccount(): Promise<boolean> {
    // the server deletes the push tokens with the account; nothing to report first
    const ok = await this.call(() => this.s.api.post('/account/delete', { confirm: 'DELETE' }));
    if (ok === null) return false;
    this.s.close();
    this.s.api.forgetDevice();
    return true;
  }

  async report(b: ReportBody): Promise<boolean> {
    const r = await this.call(() => this.s.api.post('/report', b));
    if (r === null) return false;
    this.c.fx.toast(tr('report.sent'), 'good');
    return true;
  }

  async blocks(): Promise<BlockWire[] | null> {
    const r = await this.call(() => this.s.api.get<{ blocks: BlockWire[] }>('/blocks'));
    return r?.blocks ?? null;
  }

  async block(playerId: string): Promise<boolean> {
    return (await this.call(() => this.s.api.post('/blocks', { playerId }))) !== null;
  }

  async unblock(playerId: string): Promise<BlockWire[] | null> {
    const r = await this.call(() =>
      this.s.api.del<{ blocks: BlockWire[] }>(`/blocks/${encodeURIComponent(playerId)}`),
    );
    return r?.blocks ?? null;
  }
}
