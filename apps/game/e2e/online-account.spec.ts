/**
 * Account, reports and blocks online (M8), against a running server (see online.spec.ts). The
 * browser plays chief A; chief B is a second guest driven over the API from the test. A founds an
 * alliance, B joins and writes in chat; A reports the line, blocks B (the line goes), finds B in
 * Settings → Account → Blocked chiefs and unblocks; then A deletes the account with the typed word
 * and the next start is a new city.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const API = process.env.E2E_API_URL;

interface Thaw {
  city: { serverAuth: boolean; ally: { id: string | null } | null };
  game: { started: boolean };
  session: { api: { playerId: string | null; accessToken: string | null } };
  alliance: {
    create(b: { tag: string; name: string; desc?: string; lang?: string }): Promise<unknown>;
  };
}

const thaw = <R>(page: Page, f: (t: Thaw) => R | Promise<R>): Promise<R> =>
  page.evaluate(`(${f.toString()})(window.THAW)`) as Promise<R>;

test.skip(!API, 'E2E_API_URL not set');

async function call<T>(
  path: string,
  token: string | null,
  body?: unknown,
): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  if (path.startsWith('/alliance/join')) headers['idempotency-key'] = 'join:' + randomUUID();
  const r = await fetch(API! + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json()) as T };
}

async function boot(page: Page): Promise<void> {
  await page.goto(`/?api=${encodeURIComponent(API!)}`);
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  expect(await thaw(page, (t) => t.city.serverAuth)).toBe(true);
  await page.locator('#btnBegin').click();
  await page.waitForFunction(() => (window as unknown as { THAW: Thaw }).THAW.game.started);
  await expect(page.locator('#start')).toBeHidden({ timeout: 15_000 });
}

async function openAccount(page: Page): Promise<void> {
  await page.locator('.chief .av').click();
  await page.locator('#sheet #pfAccount').click();
  await expect(page.locator('#sheet #acctId')).toBeVisible({ timeout: 15_000 });
}

test('online: report and block a chief from chat, unblock in Account, then delete the account', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'one profile is enough for the server round trip');
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await boot(page);
  const me = (await thaw(page, (t) => t.session.api.playerId))!;

  // ---- Settings → Account: the player id, no sign-in on the web, nothing blocked
  await openAccount(page);
  await expect(page.locator('#sheet #acctId')).toHaveText(me);
  await expect(page.locator('#sheet #acctWebNote')).toBeVisible();
  await expect(page.locator('#sheet #acctOut')).toHaveCount(0);
  await expect(page.locator('#sheet #acctBlocks')).toContainText('You have not blocked anyone.');
  await page.locator('#sheet #mClose').click();

  // ---- A founds an alliance; B (same state) joins and writes
  // random tags: the e2e database keeps the alliances of earlier runs
  const made = await page.evaluate(async () => {
    const T = (window as unknown as { THAW: Thaw }).THAW;
    const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    for (let i = 0; i < 6 && !T.city.ally?.id; i++) {
      const tg = Array.from({ length: 3 }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
      await T.alliance.create({ tag: tg, name: `Ward ${tg}${i}`, desc: 'e2e', lang: 'en' });
    }
    return T.city.ally?.id ?? null;
  });
  expect(made).not.toBeNull();
  let bToken = '';
  let bName = '';
  for (let i = 0; i < 4 && !bToken; i++) {
    const g = await call<{ accessToken: string; playerId: string }>('/auth/guest', null, {
      deviceId: `e2e-acct-b-${randomUUID()}`,
    });
    const j = await call<{ error?: string }>('/alliance/join', g.body.accessToken, { id: made });
    if (j.status === 200) {
      bToken = g.body.accessToken;
      const s = await call<{ player: { name: string } }>('/me/sync', bToken);
      bName = s.body.player.name;
    } else expect(j.body.error).toBe('wrong_state');
  }
  expect(bToken).not.toBe('');
  const line = `frost-line-${randomUUID().slice(0, 6)}`;
  expect((await call('/alliance/chat', bToken, { text: line })).status).toBe(200);

  // ---- A reports the line
  await page.locator('#btnAlly').click();
  const chat = page.locator('#sheet #chatBox');
  await expect(chat).toContainText(line, { timeout: 20_000 });
  const row = chat.locator('.msg', { hasText: line });
  await row.locator('[data-crep]').click();
  const rep = page.locator('#sheet #repScreen');
  await expect(rep.locator('.m-kicker')).toHaveText('REPORT A MESSAGE');
  await expect(rep.locator('.rep-q')).toHaveText(line);
  await expect(rep.locator('#repSend')).toBeDisabled();
  await rep.locator('[data-rr="spam"]').click();
  await rep.locator('#repNote').fill('posted from the e2e test');
  await rep.locator('#repSend').click();
  await expect(page.locator('.toast').filter({ hasText: '24 hours' })).toBeVisible();
  await expect(page.locator('#sheet #allyScreen')).toBeVisible();

  // ---- … and blocks B: the line goes at once
  await page.locator('#sheet #chatBox .msg', { hasText: line }).locator('[data-crep]').click();
  await page.locator('#sheet #repBlock').click();
  await expect(page.locator('.toast').filter({ hasText: 'blocked' })).toBeVisible();
  await expect(page.locator('#sheet #chatBox')).not.toContainText(line);
  // a line B writes now never reaches A
  const later = `after-block-${randomUUID().slice(0, 6)}`;
  expect((await call('/alliance/chat', bToken, { text: later })).status).toBe(200);
  await page.waitForTimeout(1500);
  await expect(page.locator('#sheet #chatBox')).not.toContainText(later);

  // ---- Settings → Account lists B; unblock
  await page.locator('#sheet #mClose').click();
  await openAccount(page);
  const blocks = page.locator('#sheet #acctBlocks');
  await expect(blocks).toContainText(bName, { timeout: 15_000 });
  await blocks.locator('[data-unblock]').click();
  await expect(page.locator('.toast').filter({ hasText: 'unblocked' })).toBeVisible();
  await expect(blocks).toContainText('You have not blocked anyone.');

  // ---- members: B's row has the same report sheet (back returns)
  await page.locator('#sheet #mClose').click();
  await page.locator('#btnAlly').click();
  await page.locator('#sheet [data-at="mem"]').click();
  await page.locator('#sheet [data-mrep]').first().click();
  await expect(page.locator('#sheet #repScreen .m-kicker')).toHaveText('REPORT A CHIEF');
  await page.locator('#sheet #repBack').click();
  await expect(page.locator('#sheet #allyScreen')).toBeVisible();
  await page.locator('#sheet #mClose').click();

  // ---- delete the account: the typed word, then the last screen
  const token = (await thaw(page, (t) => t.session.api.accessToken))!;
  await openAccount(page);
  await page.locator('#sheet #acctDel').click();
  const del = page.locator('#sheet #delScreen');
  await expect(del.locator('#delGo')).toBeDisabled();
  await del.locator('#delWord').fill('delet');
  await expect(del.locator('#delGo')).toBeDisabled();
  await del.locator('#delWord').fill('delete');
  await del.locator('#delGo').click();
  await expect(page.locator('#sheet #delDone')).toBeVisible();
  expect((await call('/account', token)).status).toBe(401);
  await page.locator('#sheet #delAgain').click();
  await page.waitForEvent('load');
  await page.waitForFunction(
    () => (window as unknown as { __THAW_READY__?: boolean }).__THAW_READY__ === true,
  );
  const next = await thaw(page, (t) => t.session.api.playerId);
  expect(next).not.toBeNull();
  expect(next).not.toBe(me);
  // a new city starts from the beginning
  await expect(page.locator('#btnBegin')).toHaveText('LIGHT THE FURNACE');
  expect(errors).toEqual([]);
});
