import { loadConfig } from './config';
import { buildApp } from './app';

const config = loadConfig();
const app = await buildApp(config);
await app.listen({ port: config.PORT, host: config.HOST });

/**
 * Graceful stop (PM2 reload, deploys): stop accepting connections, let requests in flight finish,
 * close sockets, the database and Redis (the app's `onClose` hooks), then exit. A stuck close gives
 * up after 7 s, before PM2's `kill_timeout` (8 s).
 */
let stopping = false;
async function stop(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  app.log.info({ signal }, 'shutting down');
  const force = setTimeout(() => process.exit(1), 7000);
  force.unref();
  try {
    await app.close();
    process.exit(0);
  } catch (e) {
    app.log.error(e);
    process.exit(1);
  }
}
process.on('SIGTERM', () => void stop('SIGTERM'));
process.on('SIGINT', () => void stop('SIGINT'));
