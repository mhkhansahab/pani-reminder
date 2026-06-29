import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { AppPaths } from "../config/paths";

const LABEL = "com.local.pani-reminder";

function userDomain(): string {
  const uid = process.getuid?.();
  if (uid === undefined) throw new Error("launchd service management requires macOS");
  return `gui/${uid}`;
}

function plistPath(): string {
  return join(homedir(), "Library/LaunchAgents", `${LABEL}.plist`);
}

function xml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function installService(paths: AppPaths): string {
  const projectDir = process.cwd();
  const entrypoint = resolve(projectDir, "dist/main.js");
  if (!existsSync(entrypoint)) throw new Error("Build output is missing. Run npm run build first.");
  const node = process.execPath;
  const target = plistPath();
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xml(node)}</string>
    <string>${xml(entrypoint)}</string>
  </array>
  <key>WorkingDirectory</key><string>${xml(projectDir)}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key>
  <dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ExitTimeOut</key><integer>30</integer>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PANI_REMINDER_DATA_DIR</key><string>${xml(paths.dataDir)}</string>
    <key>PANI_REMINDER_LOG_DIR</key><string>${xml(paths.logDir)}</string>
  </dict>
  <key>StandardOutPath</key><string>${xml(join(paths.logDir, "launchd.stdout.log"))}</string>
  <key>StandardErrorPath</key><string>${xml(join(paths.logDir, "launchd.stderr.log"))}</string>
</dict>
</plist>
`;
  writeFileSync(target, plist, { mode: 0o600 });
  chmodSync(target, 0o600);
  runLaunchctl(["bootstrap", userDomain(), target], true);
  return target;
}

export function uninstallService(): void {
  runLaunchctl(["bootout", `${userDomain()}/${LABEL}`], false);
  const target = plistPath();
  if (existsSync(target)) unlinkSync(target);
}

export function controlService(action: "start" | "stop" | "restart"): void {
  const service = `${userDomain()}/${LABEL}`;
  if (action === "start") runLaunchctl(["kickstart", service], true);
  if (action === "stop") {
    runLaunchctl(["kill", "SIGTERM", service], true);
    waitForStopped(30_000);
  }
  if (action === "restart") {
    runLaunchctl(["kill", "SIGTERM", service], true);
    waitForStopped(30_000);
    runLaunchctl(["kickstart", service], true);
  }
}

export function serviceStatus(): string {
  return runLaunchctl(["print", `${userDomain()}/${LABEL}`], false);
}

export function isServiceRunning(): boolean {
  return /\bstate = running\b/.test(serviceStatus());
}

export function installedPlist(): string | null {
  const target = plistPath();
  return existsSync(target) ? readFileSync(target, "utf8") : null;
}

function runLaunchctl(args: string[], fail: boolean): string {
  try {
    return execFileSync("launchctl", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    if (fail) throw error;
    return "Service is not loaded.";
  }
}

function waitForStopped(timeoutMs: number): void {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isServiceRunning()) return;
    sleep(250);
  }
  throw new Error("Timed out waiting for service to stop");
}

function sleep(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}
