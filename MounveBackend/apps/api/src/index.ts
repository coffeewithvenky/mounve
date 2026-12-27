// First, so missing settings are all reported together before anything else loads.
import './lib/check-env';
import { serve } from '@hono/node-server';
import { prisma } from '@mounve/db';
import { app } from './app';
import { redis } from './lib/redis';
import { log } from './lib/logger';
import { emailsSent } from './lib/order-notifications';
import { startSweeper } from './lib/order-reaper';

const port = Number(process.env.PORT) || 4000;

const server = serve({ fetch: app.fetch, port }, (info) => {
  console.log(`API server running on http://localhost:${info.port}`);
  console.log(`Health check: http://localhost:${info.port}/api/health`);
});

// Periodically cancel abandoned checkouts and free their reserved stock —
// see lib/order-reaper.ts. Started here (not in app.ts) so it never runs
// during tests.
if (process.env.MOUNVE_CATALOG_ONLY !== 'true') startSweeper();

// docker compose stop / a rolling redeploy sends SIGTERM. Without handling
// it, the process dies immediately and cuts off whatever requests happen to
// be in flight — draining first means a redeploy finishes a customer's
// checkout request instead of dropping it.
let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info({ signal }, 'Received shutdown signal, draining in-flight requests');

  // node's http.Server.close() waits for idle keep-alive sockets to close on
  // their own, which can hang well past the last real request — this caps
  // total shutdown time instead of leaving the process to hang indefinitely.
  const forceExit = setTimeout(() => {
    log.error('Graceful shutdown timed out, forcing exit');
    process.exit(1);
  }, 25000); // Longer than an email retry; give the container a 30-second stop period.
  forceExit.unref();

  await new Promise<void>((resolve) => {
    server.close((err) => {
      if (err) log.error({ err }, 'Error while closing HTTP server');
      resolve();
    });
  });

  await emailsSent();
  await Promise.allSettled([
    prisma.$disconnect(),
    (async () => {
      try {
        // .quit() sends the QUIT command over the live connection and waits
        // for the reply — fine when Redis is actually reachable, but if the
        // client is mid-reconnect-retry (Redis down/restarting) there's no
        // connection for it to wait on and it hangs indefinitely. .disconnect()
        // tears the socket down immediately without needing one, so it's the
        // only safe option once the client isn't confirmed `isReady`.
        if (redis.isReady) {
          await redis.quit();
        } else if (redis.isOpen) {
          await redis.disconnect();
        }
      } catch (err) {
        log.error({ err }, 'Error while closing Redis connection');
      }
    })(),
  ]);

  clearTimeout(forceExit);
  log.info('Shutdown complete');
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
