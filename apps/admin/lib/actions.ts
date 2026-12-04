'use server';
/**
 * Dashboard changes (server actions). Each one calls the API, which validates and audits, then
 * returns to the page with `?ok=` or `?err=`. Next.js checks the request's Origin for actions.
 */
import { redirect } from 'next/navigation';
import { ApiError, api } from './api';
import { FormError, parseMail, parseState, parseUtc } from './forms';

const ERRORS: Record<string, string> = {
  player_not_found: 'No such player',
  report_not_found: 'No such report',
  message_not_found: 'That chat line is already gone',
  bad_request: 'The API refused those values',
};

function back(path: string, kind: 'ok' | 'err', msg: string): never {
  // `t` changes on every action, so the page's forms remount empty (no accidental second send)
  redirect(`${path}${path.includes('?') ? '&' : '?'}${kind}=${encodeURIComponent(msg)}&t=${Date.now()}`);
}

/**
 * Run `fn`; known errors go back to `path` as a note, anything else (redirects included)
 * propagates. Success returns to `okPath` (by default `path`).
 */
async function run(path: string, fn: () => Promise<string>, okPath = path): Promise<never> {
  let msg: string;
  try {
    msg = await fn();
  } catch (e) {
    if (e instanceof FormError) back(path, 'err', e.message);
    if (e instanceof ApiError) back(path, 'err', ERRORS[e.code] ?? e.code);
    throw e;
  }
  back(okPath, 'ok', msg);
}

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const uuid = (s: string) => (/^[0-9a-f-]{36}$/i.test(s) ? s : '00000000-0000-0000-0000-000000000000');

export async function banPlayer(form: FormData): Promise<void> {
  const id = uuid(str(form, 'id'));
  const banned = str(form, 'banned') === '1';
  await run(`/players/${id}`, async () => {
    const reason = str(form, 'reason');
    if (!reason) throw new FormError('Give a reason (it goes in the audit)');
    await api('POST', `/admin/players/${id}/ban`, { banned, reason: reason.slice(0, 2000) });
    return banned ? 'Banned and signed out' : 'Unbanned';
  });
}

export async function mailPlayer(form: FormData): Promise<void> {
  const id = uuid(str(form, 'id'));
  await run(`/players/${id}`, async () => {
    await api('POST', `/admin/players/${id}/mail`, parseMail(form));
    return 'Mail sent';
  });
}

export async function broadcast(form: FormData): Promise<void> {
  await run('/broadcast', async () => {
    if (str(form, 'confirm') !== 'yes') throw new FormError('Tick the box to confirm the send');
    const ttl = Number(str(form, 'ttlDays') || 14);
    if (!Number.isInteger(ttl) || ttl < 1 || ttl > 60) throw new FormError('Expires: 1 to 60 days');
    const r = await api<{ sent: number }>('POST', '/admin/broadcast', {
      ...parseMail(form),
      stateId: parseState(form),
      ttlDays: ttl,
    });
    return `Sent to ${r.sent} players`;
  });
}

const SWITCHES = ['offers', 'wheel', 'festival', 'hall'] as const;

export async function setSwitch(form: FormData): Promise<void> {
  await run('/config', async () => {
    const key = SWITCHES.find((k) => k === str(form, 'key'));
    if (!key) throw new FormError('Unknown switch');
    const enabled = str(form, 'enabled') === '1';
    await api('PUT', `/admin/config/${key}`, { value: { enabled } });
    return `${key} ${enabled ? 'on' : 'off'}`;
  });
}

export async function setMotd(form: FormData): Promise<void> {
  await run('/config', async () => {
    const text = str(form, 'text');
    if (text.length > 300) throw new FormError('Message: at most 300 characters');
    await api('PUT', '/admin/config/motd', { value: { text, until: parseUtc(form, 'until') } });
    return text ? 'Message of the day set' : 'Message of the day cleared';
  });
}

/** Account deletion requested outside the app (web page, support). Cannot be undone. */
export async function deleteAccount(form: FormData): Promise<void> {
  const id = uuid(str(form, 'id'));
  await run(
    `/players/${id}`,
    async () => {
      if (str(form, 'confirm') !== 'DELETE') throw new FormError('Type DELETE to confirm');
      const reason = str(form, 'reason');
      if (!reason) throw new FormError('Give a reason (it goes in the audit)');
      const r = await api<{ appleRevoked: boolean | null }>('POST', `/admin/players/${id}/delete`, {
        confirm: 'DELETE',
        reason: reason.slice(0, 2000),
      });
      return r.appleRevoked === false
        ? `Account ${id} deleted. Apple did not accept the Sign in with Apple revoke: ask the player to remove THAWLINE under Apple ID → Sign in with Apple`
        : `Account ${id} deleted`;
    },
    '/players',
  );
}

/** Force a new name on a player (offensive name, support request). */
export async function renamePlayer(form: FormData): Promise<void> {
  const id = uuid(str(form, 'id'));
  await run(`/players/${id}`, async () => {
    const name = str(form, 'name');
    if (!/^[\p{L}\p{N} _.-]{2,16}$/u.test(name))
      throw new FormError('Name: 2 to 16 letters, digits, spaces, _ . -');
    const reason = str(form, 'reason');
    if (!reason) throw new FormError('Give a reason (it goes in the audit)');
    await api('POST', `/admin/players/${id}/rename`, { name, reason: reason.slice(0, 2000) });
    return `Renamed to ${name}`;
  });
}

/** Close a report (and every open report of the same thing), optionally deleting the chat line. */
export async function resolveReport(form: FormData): Promise<void> {
  const id = uuid(str(form, 'id'));
  const dest = str(form, 'back') === 'all' ? '/reports?status=all' : '/reports';
  await run(dest, async () => {
    const status = str(form, 'status') === 'actioned' ? 'actioned' : 'dismissed';
    const resolution = str(form, 'resolution') || (status === 'dismissed' ? 'no action needed' : '');
    if (!resolution) throw new FormError('Say what was done (it goes in the audit)');
    const line = str(form, 'deleteLine');
    if (line && /^\d{1,19}$/.test(line))
      await api('POST', `/admin/chat/${line}/delete`, { reason: resolution.slice(0, 2000) }).catch(
        (e: unknown) => {
          // already deleted: the report can still be closed
          if (!(e instanceof ApiError && e.code === 'message_not_found')) throw e;
        },
      );
    const r = await api<{ resolved: number }>('POST', `/admin/reports/${id}/resolve`, {
      status,
      resolution: resolution.slice(0, 2000),
    });
    return `${r.resolved} report${r.resolved === 1 ? '' : 's'} ${status}${line ? ', line deleted' : ''}`;
  });
}

/** Extra filtered words: one per line or comma-separated; `word*` matches inside words. */
export async function setWords(form: FormData): Promise<void> {
  await run('/config', async () => {
    const extra = [
      ...new Set(
        str(form, 'words')
          .split(/[\n,]+/)
          .map((w) => w.trim().toLowerCase())
          .filter(Boolean),
      ),
    ];
    if (extra.length > 500) throw new FormError('At most 500 words');
    const long = extra.find((w) => w.length < 2 || w.length > 32);
    if (long) throw new FormError(`“${long.slice(0, 40)}”: 2 to 32 characters`);
    await api('PUT', '/admin/config/words', { value: { extra } });
    return `${extra.length} extra word${extra.length === 1 ? '' : 's'} saved`;
  });
}

/** Oldest supported build per platform: older builds are asked to update (blank: no minimum). */
export async function setMinVersion(form: FormData): Promise<void> {
  await run('/config', async () => {
    const minVersion = { ios: '', android: '', web: '' };
    for (const k of ['ios', 'android', 'web'] as const) {
      const v = str(form, k);
      if (v && !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v))
        throw new FormError(`${k}: a version like 1.2.0, or blank`);
      minVersion[k] = v;
    }
    await api('PUT', '/admin/config/client', { value: { minVersion } });
    const set = Object.entries(minVersion).filter(([, v]) => v);
    return set.length
      ? `Minimum version: ${set.map(([k, v]) => `${k} ${v}`).join(', ')}`
      : 'No minimum version';
  });
}
