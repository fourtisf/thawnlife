import type { FastifyInstance } from 'fastify';
import { AllianceError } from '@thawline/shared';
import { verifyAccess } from '../auth/tokens';
import type { AppContext } from '../context';
import { sendChat } from '../game/alliance';
import { wordsNow } from '../game/moderation';

/**
 * WebSocket push channel: `GET /ws?token=<access token>`. Server → client messages:
 * `hello`, `city.updated`, `timer.done`, `storm.start`, `storm.end`, `survivor.rescued`, `mail.new`,
 * the M4 march events and the M5 alliance events (`alliance.chat`, `alliance.help`,
 * `alliance.updated`, `alliance.gift`, `rally.updated`). Client → server: `ping` and
 * `{ "type": "chat", "text": "…" }` (alliance chat; a refusal answers `{ type: 'error', code }`).
 */
export async function wsRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get('/ws', { websocket: true }, async (socket, req) => {
    const token = (req.query as { token?: string }).token ?? '';
    let playerId: string;
    try {
      playerId = await verifyAccess(ctx.tokens, token);
    } catch {
      socket.close(4401, 'unauthorized');
      return;
    }
    const off = ctx.hub.subscribe(playerId, (m) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(m));
    });
    socket.send(JSON.stringify({ type: 'hello', serverNow: ctx.clock() }));
    const ping = setInterval(() => {
      if (socket.readyState === socket.OPEN) socket.ping();
    }, 25_000);
    socket.on('message', (raw: Buffer) => {
      const s = raw.toString();
      if (s === 'ping') {
        socket.send(JSON.stringify({ type: 'pong', serverNow: ctx.clock() }));
        return;
      }
      if (s.length > 2048) return;
      let m: { type?: unknown; text?: unknown };
      try {
        m = JSON.parse(s) as typeof m;
      } catch {
        return;
      }
      // alliance chat over the socket: same rules as POST /alliance/chat
      if (m?.type === 'chat')
        wordsNow(ctx.live)
          .then((words) => sendChat(ctx.db, playerId, m.text, ctx.clock(), words))
          .then(
            (r) => {
              for (const id of r.to) ctx.hub.publish(id, { type: 'alliance.chat', message: r.message });
            },
            (e: unknown) => {
              const code = e instanceof AllianceError ? e.code : 'internal';
              if (socket.readyState === socket.OPEN) socket.send(JSON.stringify({ type: 'error', code }));
            },
          );
    });
    socket.on('close', () => {
      clearInterval(ping);
      off();
    });
  });
}
