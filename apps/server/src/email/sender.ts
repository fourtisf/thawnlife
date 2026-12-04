/**
 * Outgoing email (sign-up and password-reset codes) through the support mailbox's SMTP server, e.g.
 * support@thawline.app at the domain's mail host. Without SMTP settings nothing is sent: email
 * accounts are then unavailable (`mail_unavailable`), except in development, where the code is
 * written to the log instead.
 */
import nodemailer from 'nodemailer';
import type { Config } from '../config';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailSender {
  readonly enabled: boolean;
  send(m: EmailMessage): Promise<void>;
}

export const noEmail: EmailSender = {
  enabled: false,
  send: () => Promise.reject(new Error('email is not configured')),
};

/** Keeps messages in memory (tests). */
export function memoryEmail(): EmailSender & { sent: EmailMessage[] } {
  const sent: EmailMessage[] = [];
  return {
    enabled: true,
    sent,
    send(m) {
      sent.push(m);
      return Promise.resolve();
    },
  };
}

export function emailFromConfig(c: Config, log: (msg: string) => void = console.log): EmailSender {
  if (!c.SMTP_HOST) {
    if (c.NODE_ENV !== 'development') return noEmail;
    return {
      enabled: true,
      send: (m) => {
        log(`[email, not sent: SMTP_HOST is empty] to ${m.to}: ${m.subject}`);
        return Promise.resolve();
      },
    };
  }
  const transport = nodemailer.createTransport({
    host: c.SMTP_HOST,
    port: c.SMTP_PORT,
    secure: c.SMTP_PORT === 465,
    requireTLS: c.SMTP_PORT !== 465,
    auth: { user: c.SMTP_USER, pass: c.SMTP_PASS },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  const from = c.MAIL_FROM || `THAWLINE <${c.SMTP_USER}>`;
  return {
    enabled: true,
    async send(m) {
      await transport.sendMail({ from, to: m.to, subject: m.subject, text: m.text, html: m.html });
    },
  };
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!,
  );

/** The code email, in the player's language. */
export function codeEmail(
  to: string,
  code: string,
  purpose: 'link' | 'reset',
  lang: 'en' | 'id',
  minutes: number,
): EmailMessage {
  const T = {
    en: {
      subject: `${code} is your THAWLINE code`,
      what: purpose === 'link' ? 'Use it to create your THAWLINE account.' : 'Use it to set a new password.',
      code: 'Your code',
      valid: `It works for ${minutes} minutes.`,
      ignore: 'If you did not ask for this, ignore this email. Never share this code.',
    },
    id: {
      subject: `${code} adalah kode THAWLINE kamu`,
      what:
        purpose === 'link'
          ? 'Pakai kode ini untuk membuat akun THAWLINE.'
          : 'Pakai kode ini untuk membuat password baru.',
      code: 'Kode kamu',
      valid: `Berlaku ${minutes} menit.`,
      ignore: 'Kalau kamu tidak memintanya, abaikan email ini. Jangan berikan kode ini ke siapa pun.',
    },
  }[lang];
  const text = `${T.what}\n\n${T.code}: ${code}\n\n${T.valid}\n${T.ignore}\n\nTHAWLINE`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#0e1a26;font-family:Arial,sans-serif;color:#e8f2fa"><div style="max-width:420px;margin:0 auto;background:#16263a;border-radius:14px;padding:24px"><div style="font-size:20px;font-weight:bold;letter-spacing:2px;color:#ffb066">THAWLINE</div><p style="font-size:15px;line-height:1.5">${esc(T.what)}</p><p style="font-size:13px;color:#9fb6c9;margin:18px 0 6px">${esc(T.code)}</p><div style="font-size:34px;font-weight:bold;letter-spacing:8px;color:#ffffff">${esc(code)}</div><p style="font-size:13px;color:#9fb6c9;line-height:1.5;margin-top:18px">${esc(T.valid)}<br>${esc(T.ignore)}</p></div></body></html>`;
  return { to, subject: T.subject, text, html };
}
