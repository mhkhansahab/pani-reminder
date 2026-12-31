import { loadConfig, selectHousehold } from "./config/config";
import { ensureSecureDirectories, resolveAppPaths } from "./config/paths";
import { SystemClock } from "./core/clock";
import { formatTestMessage } from "./format/formatter";
import { createLogger } from "./logging/logger";
import { RealWhatsAppAdapter } from "./whatsapp/real-adapter";

process.umask(0o077);

async function main(): Promise<void> {
  if (process.env.PANI_REMINDER_LIVE_SMOKE !== "YES") {
    throw new Error("Refusing live send. Set PANI_REMINDER_LIVE_SMOKE=YES explicitly.");
  }
  const paths = resolveAppPaths();
  ensureSecureDirectories(paths);
  const config = loadConfig(paths);
  const household = selectHousehold(config, process.env.PANI_REMINDER_SMOKE_HOME);
  const logger = createLogger(paths);
  const adapter = new RealWhatsAppAdapter({ sessionDir: paths.sessionDir, showQr: false, logger });
  const ready = new Promise<void>((resolve, reject) => {
    adapter.onState(async (state) => {
      if (state === "ready") resolve();
      if (state === "auth_failed") reject(new Error("WhatsApp authentication failed"));
    });
  });
  void adapter.initialize();
  await ready;
  const groups = await adapter.listGroups();
  if (!groups.some((group) => group.id === config.sourceChatId)) {
    throw new Error("Configured source group is inaccessible");
  }
  if (!groups.some((group) => group.id === household.familyChatId)) {
    throw new Error("Configured family group is inaccessible");
  }
  const body = `${formatTestMessage(household.home, new SystemClock().now())}\n\nLive smoke check.`;
  await adapter.sendMessage(household.familyChatId, body);
  await adapter.destroy();
  console.log("Live smoke delivery succeeded.");
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
