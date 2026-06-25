import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino, { type Logger } from "pino";
import { ensureSecureDirectories, resolveAppPaths, type AppPaths } from "../src/config/paths";

export function temporaryPaths(): { paths: AppPaths; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), "pani-reminder-test-"));
  const paths = resolveAppPaths({
    PANI_REMINDER_DATA_DIR: join(root, "data"),
    PANI_REMINDER_LOG_DIR: join(root, "logs")
  });
  ensureSecureDirectories(paths);
  return { paths, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

export function silentLogger(): Logger {
  return pino({ enabled: false });
}
