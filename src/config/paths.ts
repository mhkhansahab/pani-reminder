import { chmodSync, existsSync, mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export interface AppPaths {
  dataDir: string;
  logDir: string;
  configFile: string;
  databaseFile: string;
  sessionDir: string;
  logFile: string;
}

export function resolveAppPaths(env: NodeJS.ProcessEnv = process.env): AppPaths {
  const dataDir = resolve(
    env.PANI_REMINDER_DATA_DIR ?? join(homedir(), "Library/Application Support/PaniReminder")
  );
  const logDir = resolve(
    env.PANI_REMINDER_LOG_DIR ?? join(homedir(), "Library/Logs/PaniReminder")
  );

  return {
    dataDir,
    logDir,
    configFile: join(dataDir, "config.json"),
    databaseFile: join(dataDir, "automation.db"),
    sessionDir: join(dataDir, "whatsapp-session"),
    logFile: join(logDir, "service.log")
  };
}

function enforceMode(path: string, mode: number): void {
  try {
    chmodSync(path, mode);
  } catch (error) {
    throw new Error(`Cannot secure ${path}`, { cause: error });
  }
  const actual = statSync(path).mode & 0o777;
  if (actual !== mode) {
    throw new Error(`Insecure permissions on ${path}: expected ${mode.toString(8)}`);
  }
}

export function ensureSecureDirectories(paths: AppPaths): void {
  for (const path of [paths.dataDir, paths.logDir, paths.sessionDir]) {
    if (!existsSync(path)) {
      mkdirSync(path, { recursive: true, mode: 0o700 });
    }
    enforceMode(path, 0o700);
  }
}

export function secureFile(path: string): void {
  if (existsSync(path)) {
    enforceMode(path, 0o600);
  }
}
