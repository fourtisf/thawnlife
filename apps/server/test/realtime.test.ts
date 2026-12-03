import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, type Harness } from './support/harness';

let h: Harness;
beforeAll(async () => {
  h = await makeApp();
  await h.app.listen({ port: 0, host: '127.0.0.1' });
});
afterAll(async () => h.close());

describe('GET /ws', () => {
  it('rejects a bad token and pushes city updates for the player', async () => {
    const addr = h.app.server.address() as { port: number };
    const bad = new WebSocket(`ws://127.0.0.1:${addr.port}/ws?token=nope`);
    const code = await new Promise<number>((res) => bad.addEventListener('close', (e) => res(e.code)));
    expect(code).toBe(4401);

    const g = await h.guest();
    const ws = new WebSocket(`ws://127.0.0.1:${addr.port}/ws?token=${g.token}`);
    const msgs: { type: string }[] = [];
    await new Promise<void>((res) =>
      ws.addEventListener('message', (e) => {
        msgs.push(JSON.parse(String(e.data)));
        if (msgs.length === 1) res();
      }),
    );
    expect(msgs[0]!.type).toBe('hello');
    const wait = new Promise<void>((res) => {
      ws.addEventListener('message', (e) => {
        if (JSON.parse(String(e.data)).type === 'city.updated') res();
      });
    });
    await g.post('/city/harvest', { seq: 1 });
    await wait;
    ws.close();
  });
});
