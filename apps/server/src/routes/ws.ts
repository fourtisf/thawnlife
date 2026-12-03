import type { FastifyInstance } from 'fastify';
import { verifyAccess } from '../auth/tokens';
import type { AppContext } from '../context';

/**
 * WebSocket push channel: `GET /ws?token=<access token>`. Server → client messages:
 * `hello`, `city.updated`, `timer.done`, `storm.start`, `storm.end`, `survivor.rescued`, `mail.new`.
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
      if (raw.toString() === 'ping') socket.send(JSON.stringify({ type: 'pong', serverNow: ctx.clock() }));
    });
    socket.on('close', () => {
      clearInterval(ping);
      off();
    });
  });
}
