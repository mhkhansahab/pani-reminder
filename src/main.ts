import { Application } from "./app";
import { loadConfig } from "./config/config";
import { ensureSecureDirectories, resolveAppPaths } from "./config/paths";
import { SystemClock } from "./core/clock";
import { openDatabase } from "./db/database";
import { Repository } from "./db/repository";
import { createLogger } from "./logging/logger";
import { MacDesktopNotifier } from "./notifications/notifier";
import { RealWhatsAppAdapter } from "./whatsapp/real-adapter";

process.umask(0o077);

async function main(): Promise<void> {
  const paths = resolveAppPaths();
  ensureSecureDirectories(paths);
  const config = loadConfig(paths);
  const clock = new SystemClock();
  const database = openDatabase(paths);
  const repository = new Repository(database, clock);
  const logger = createLogger(paths);
  const adapter = new RealWhatsAppAdapter({ sessionDir: paths.sessionDir, showQr: false, logger });
  const notifier = new MacDesktopNotifier(repository, clock);
  const app = new Application(repository, config, paths, adapter, notifier, clock, logger);

  let stopping = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, "shutting down");
    const timeout = setTimeout(() => process.exit(1), 20_000);
    timeout.unref();
    await app.stop();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("uncaughtException", (error) => {
    logger.fatal({ error: String(error) }, "uncaught exception");
    void shutdown("uncaughtException");
  });
  process.on("unhandledRejection", (error) => {
    logger.fatal({ error: String(error) }, "unhandled rejection");
    void shutdown("unhandledRejection");
  });

  await app.start();
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
