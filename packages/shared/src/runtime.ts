import type { FastifyInstance } from 'fastify';
import type { Logger } from './logger.js';

/** Starts the HTTP server and wires graceful shutdown for container orchestration. */
export async function runService(
  app: FastifyInstance,
  opts: { host: string; port: number; log: Logger; onClose?: () => Promise<void> },
): Promise<void> {
  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    opts.log.info({ signal }, 'shutting down');
    const timer = setTimeout(() => process.exit(1), 15_000);
    try {
      await app.close();
      await opts.onClose?.();
    } finally {
      clearTimeout(timer);
      process.exit(0);
    }
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('unhandledRejection', (err) => opts.log.error({ err }, 'unhandled rejection'));

  await app.listen({ host: opts.host, port: opts.port });
}
