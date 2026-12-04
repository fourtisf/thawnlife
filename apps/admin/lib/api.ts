/**
 * Calls to the game API's `/admin/*` routes, from this server only (the browser never sees the
 * admin token: it sits in an httpOnly cookie).
 */
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export const COOKIE = 'thaw_admin';
const API = (process.env.ADMIN_API_URL ?? 'http://127.0.0.1:4000').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

async function call<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const res = await fetch(API + path, {
    method,
    cache: 'no-store',
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, json.error ?? `http_${res.status}`);
  return json as T;
}

/** An authenticated call; a missing or expired session goes back to the sign-in page. */
export async function api<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
  const token = cookies().get(COOKIE)?.value;
  if (!token) redirect('/login');
  try {
    return await call<T>(method, path, body, token);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) redirect('/login?e=expired');
    throw e;
  }
}

export const login = (name: string, password: string) =>
  call<{ token: string; name: string }>('POST', '/admin/login', { name, password });
