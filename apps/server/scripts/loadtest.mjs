#!/usr/bin/env node
/**
 * Load test for the THAWLINE API (M8 performance pass). Virtual players sign in as guests and play
 * a request mix close to a real session: syncs, harvest reports, mail, the world map, rankings and
 * small intents, with think time between requests. Optionally each keeps a WebSocket open.
 *
 *   node apps/server/scripts/loadtest.mjs --url http://127.0.0.1:4000 --users 200 --duration 120
 *
 * Options: --url, --users (200), --duration seconds (60), --ramp seconds (10), --think ms (1000,
 * the mean pause between one player's requests), --ws (also hold a WebSocket per player),
 * --p95 ms (300, the budget), --max-errors share (0.01), --tag (device id prefix, default a run id).
 *
 * The API's per-IP rate limits apply to the whole test (one IP): raise `RATE_LIMIT_PER_MIN` and
 * `AUTH_RATE_LIMIT_PER_MIN` on the server under test. Never point this at production: it creates guest players. Exit code 1 when
 * the p95 of any route is over budget or the share of failed requests (5xx, network) is too high.
 * `Math.random` here only spaces requests; it decides no game outcome.
 */
import { performance } from 'node:perf_hooks';

const args = parseArgs(process.argv.slice(2));
const URL_ = String(args.url ?? 'http://127.0.0.1:4000').replace(/\/$/, '');
const USERS = num(args.users, 200);
const DURATION = num(args.duration, 60) * 1000;
const RAMP = num(args.ramp, 10) * 1000;
const THINK = num(args.think, 1000);
const P95 = num(args.p95, 300);
const MAX_ERR = num(args['max-errors'], 0.01);
const WS = !!args.ws;
const TAG = String(args.tag ?? 'lt' + Date.now().toString(36));

/** Request mix per loop turn (weights). */
const MIX = [
  ['sync', 35],
  ['harvest', 25],
  ['mail', 10],
  ['world', 12],
  ['rank', 8],
  ['name', 5],
  ['peek', 5],
];
const MIX_TOTAL = MIX.reduce((s, [, w]) => s + w, 0);

/** route → { ms: number[], ok, c4xx, fail } */
const stats = new Map();
const sockets = { open: 0, failed: 0, messages: 0 };

function parseArgs(a) {
  const o = {};
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith('--')) continue;
    const k = a[i].slice(2);
    const v = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true;
    o[k] = v;
  }
  return o;
}
function num(v, d) {
  const n = Number(v);
  return v === undefined || v === true || !Number.isFinite(n) ? d : n;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const think = () => sleep(THINK * (0.5 + Math.random()));

function record(route, ms, status) {
  let s = stats.get(route);
  if (!s) stats.set(route, (s = { ms: [], ok: 0, c4xx: 0, fail: 0 }));
  s.ms.push(ms);
  if (status >= 200 && status < 400) s.ok++;
  else if (status >= 400 && status < 500) s.c4xx++;
  else s.fail++;
}

async function call(route, method, path, token, body) {
  const t0 = performance.now();
  let status = 0;
  let json = null;
  try {
    const res = await fetch(URL_ + path, {
      method,
      headers: {
        ...(token ? { authorization: 'Bearer ' + token } : {}),
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    status = res.status;
    json = await res.json().catch(() => null);
  } catch {
    status = 0; // network error
  }
  record(route, performance.now() - t0, status);
  return { status, json };
}

async function player(i, until) {
  const deviceId = `${TAG}-${String(i).padStart(5, '0')}`;
  const auth = await call('auth', 'POST', '/auth/guest', null, { deviceId });
  if (auth.status !== 200) return;
  let token = auth.json.accessToken;
  const first = await call('sync', 'GET', '/me/sync', token);
  if (first.status !== 200) return;
  let seq = first.json.city?.harvestSeq ?? 0;
  let n = 0;
  const home = first.json.world?.home ?? { x: 0, y: 0 };
  let ws = null;
  if (WS) ws = openSocket(token);

  while (performance.now() < until) {
    await think();
    if (performance.now() >= until) break;
    let r = Math.random() * MIX_TOTAL;
    const kind = MIX.find(([, w]) => (r -= w) < 0)?.[0] ?? 'sync';
    let res;
    switch (kind) {
      case 'sync':
        res = await call('sync', 'GET', '/me/sync', token);
        break;
      case 'peek':
        res = await call('peek', 'GET', '/me/peek', token);
        break;
      case 'harvest':
        res = await call('harvest', 'POST', '/city/harvest', token, {
          seq: ++seq,
          chops: [],
          mines: [],
          chiefChops: 1,
          chiefMines: 0,
          delivered: { w: 1, c: 0 },
          chests: [],
          kills: { wolf: 0, wraith: 0 },
        });
        break;
      case 'mail':
        res = await call('mail', 'GET', '/mail/list', token);
        break;
      case 'world':
        res = await call(
          'world',
          'GET',
          `/world/view?x=${Math.max(0, home.x - 1500)}&y=${Math.max(0, home.y - 1000)}&w=3000&h=2000`,
          token,
        );
        break;
      case 'rank':
        res = await call('rank', 'GET', '/rank/power', token);
        break;
      case 'name':
        // a small intent through the city transaction
        res = await call('name', 'POST', '/account/name', token, {
          name: `LT ${i % 1000} ${(n = (n + 1) % 10)}`,
        });
        break;
    }
    // the access token runs out after JWT_ACCESS_TTL: sign in again with the same device
    if (res?.status === 401) {
      const again = await call('auth', 'POST', '/auth/guest', null, { deviceId });
      if (again.status === 200) token = again.json.accessToken;
    }
  }
  ws?.close();
}

function openSocket(token) {
  if (typeof WebSocket === 'undefined') return null;
  const ws = new WebSocket(URL_.replace(/^http/, 'ws') + '/ws?token=' + encodeURIComponent(token));
  ws.addEventListener('open', () => sockets.open++);
  ws.addEventListener('error', () => sockets.failed++);
  ws.addEventListener('message', () => sockets.messages++);
  return ws;
}

function pct(sorted, p) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

async function main() {
  const health = await fetch(URL_ + '/health').catch(() => null);
  if (!health?.ok) {
    console.error(`No API at ${URL_} (GET /health failed)`);
    process.exit(2);
  }
  console.log(
    `THAWLINE load test: ${USERS} players over ${RAMP / 1000}s ramp, ${DURATION / 1000}s, ` +
      `think ${THINK} ms${WS ? ', WebSocket each' : ''} → ${URL_}`,
  );
  const start = performance.now();
  const until = start + RAMP + DURATION;
  const runs = [];
  for (let i = 0; i < USERS; i++) {
    runs.push(sleep((RAMP * i) / USERS).then(() => player(i, until)));
  }
  await Promise.all(runs);
  const secs = (performance.now() - start) / 1000;

  let total = 0;
  let failed = 0;
  let over = false;
  const rows = [];
  for (const [route, s] of [...stats.entries()].sort()) {
    const ms = s.ms.sort((a, b) => a - b);
    const n = ms.length;
    total += n;
    failed += s.fail;
    const p95 = pct(ms, 95);
    if (route !== 'auth' && p95 > P95) over = true;
    rows.push({
      route,
      requests: n,
      ok: s.ok,
      '4xx': s.c4xx,
      failed: s.fail,
      p50: Math.round(pct(ms, 50)),
      p95: Math.round(p95),
      p99: Math.round(pct(ms, 99)),
      max: Math.round(ms[n - 1] ?? 0),
    });
  }
  console.table(rows);
  const errShare = total ? failed / total : 1;
  console.log(
    `${total} requests in ${secs.toFixed(1)} s = ${(total / secs).toFixed(1)} req/s; ` +
      `failed ${(errShare * 100).toFixed(2)}%` +
      (WS ? `; sockets open ${sockets.open}, failed ${sockets.failed}, messages ${sockets.messages}` : ''),
  );
  if (over || errShare > MAX_ERR) {
    console.error(
      `Over budget: ${over ? `a route's p95 > ${P95} ms` : ''}${over && errShare > MAX_ERR ? '; ' : ''}` +
        `${errShare > MAX_ERR ? `failed share > ${MAX_ERR * 100}%` : ''}`,
    );
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
