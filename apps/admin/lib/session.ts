'use server';
/** Sign-in and sign-out (server actions). */
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ApiError, COOKIE, login } from './api';

export async function signIn(form: FormData): Promise<void> {
  const name = String(form.get('name') ?? '').slice(0, 64);
  const password = String(form.get('password') ?? '').slice(0, 256);
  let token: string;
  try {
    token = (await login(name, password)).token;
  } catch (e) {
    redirect(e instanceof ApiError && e.status === 429 ? '/login?e=slow' : '/login?e=failed');
  }
  cookies().set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 12 * 3600,
  });
  redirect('/');
}

export async function signOut(): Promise<void> {
  cookies().delete(COOKIE);
  redirect('/login');
}
