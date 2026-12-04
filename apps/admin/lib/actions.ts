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
  bad_request: 'The API refused those values',
};

function back(path: string, kind: 'ok' | 'err', msg: string): never {
  // `t` changes on every action, so the page's forms remount empty (no accidental second send)
  redirect(`${path}${path.includes('?') ? '&' : '?'}${kind}=${encodeURIComponent(msg)}&t=${Date.now()}`);
}

/** Run `fn`; known errors go back as a note, anything else (redirects included) propagates. */
async function run(path: string, fn: () => Promise<string>): Promise<never> {
  let msg: string;
  try {
    msg = await fn();
  } catch (e) {
    if (e instanceof FormError) back(path, 'err', e.message);
    if (e instanceof ApiError) back(path, 'err', ERRORS[e.code] ?? e.code);
    throw e;
  }
  back(path, 'ok', msg);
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
