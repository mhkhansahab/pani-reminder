import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import {
  findHousehold,
  loadConfig,
  parseConfig,
  removeHousehold,
  selectHousehold,
  upsertHousehold,
  writeConfig
} from "./config/config";
import { ensureSecureDirectories, resolveAppPaths } from "./config/paths";
import { SystemClock } from "./core/clock";
import { redactId, sha256 } from "./core/hash";
import { integrityCheck, openDatabase } from "./db/database";
import { Repository } from "./db/repository";
import { homeId, homeLabel, parseHome } from "./domain/home";
import type { ConnectionState, DeliveryState, GroupInfo } from "./domain/types";
import { formatTestMessage } from "./format/formatter";
import { createLogger } from "./logging/logger";
import {
  controlService,
  installService,
  isServiceRunning,
  serviceStatus,
  uninstallService
} from "./service/launchd";
import { RealWhatsAppAdapter } from "./whatsapp/real-adapter";

process.umask(0o077);

const paths = resolveAppPaths();
ensureSecureDirectories(paths);
const clock = new SystemClock();

async function main(): Promise<void> {
  const [command, subcommand, ...rest] = process.argv.slice(2);

  if (command === "auth" && !subcommand) return auth();
  if (command === "auth" && subcommand === "reset") return authReset();
  if (command === "groups" && subcommand === "list") return groupsList();
  if (command === "config" && subcommand === "set-source") return configSetSource(rest);
  if (command === "household" && subcommand === "add") return householdAdd(rest);
  if (command === "household" && subcommand === "remove") return householdRemove(rest);
  if (command === "household" && subcommand === "list") return householdList();
  if (command === "config" && subcommand === "show") return configShow();
  if (command === "delivery" && subcommand === "test") return deliveryTest(rest);
  if (command === "delivery" && subcommand === "enable") return deliveryToggle(true);
  if (command === "delivery" && subcommand === "disable") return deliveryToggle(false);
  if (command === "status") return status();
  if (command === "review" && subcommand === "list") return reviewList(rest);
  if (command === "review" && subcommand === "mark") return reviewMark(rest);
  if (command === "deliveries" && subcommand === "list") return deliveriesList(rest);
  if (command === "checkpoint" && subcommand === "reset") return checkpointReset();
  if (command === "service") return serviceCommand(subcommand);
  if (command === "maintenance" && subcommand === "integrity") return maintenanceIntegrity();
  if (command === "maintenance" && subcommand === "cleanup") return maintenanceCleanup();
  usage();
  process.exitCode = 2;
}

async function auth(): Promise<void> {
  const adapter = await connect(true);
  console.log("Authentication successful. Session state was persisted.");
  await adapter.destroy();
}

async function authReset(): Promise<void> {
  if (isServiceRunning()) {
    throw new Error("Stop the service first with `npm run cli -- service stop`.");
  }
  if (
    !(await confirm(
      "Move the saved WhatsApp session aside? You will need to link this Mac again with a QR code."
    ))
  ) {
    return;
  }
  if (!existsSync(paths.sessionDir)) {
    console.log("No WhatsApp session directory exists.");
    return;
  }
  const backupPath = `${paths.sessionDir}.backup-${clock.now().toISOString().replace(/[:.]/g, "-")}`;
  renameSync(paths.sessionDir, backupPath);
  mkdirSync(paths.sessionDir, { recursive: true, mode: 0o700 });
  console.log(`WhatsApp session moved to: ${backupPath}`);
  console.log("Now run: npm run cli -- auth");
}

async function groupsList(): Promise<void> {
  const adapter = await connect(false);
  const groups = await adapter.listGroups();
  for (const group of groups) console.log(`${group.name}\t${group.id}`);
  await adapter.destroy();
}

async function configSetSource(args: string[]): Promise<void> {
  const sourceChatId = option(args, "--source");
  if (!sourceChatId) throw new Error("--source is required");
  const current = existsSync(paths.configFile) ? loadConfig(paths) : null;
  const config = parseConfig({ ...current, sourceChatId, deliveryEnabled: false });
  const adapter = await connect(false);
  try {
    await requireGroup(adapter, sourceChatId, "Source group");
  } finally {
    await adapter.destroy();
  }
  writeConfig(paths, config);
  console.log("Source group configured. Delivery is disabled.");
}

async function householdAdd(args: string[]): Promise<void> {
  const homeText = option(args, "--home");
  const familyChatId = option(args, "--family");
  if (!homeText || !familyChatId) throw new Error("--home and --family are required");
  const home = parseHome(homeText);
  const config = upsertHousehold(loadConfig(paths), home, familyChatId);
  const adapter = await connect(false);
  try {
    await requireGroup(adapter, familyChatId, "Family group");
  } finally {
    await adapter.destroy();
  }
  writeConfig(paths, config);
  if (findHousehold(config, homeId(home))?.successfulTestAt) {
    console.log(`${homeLabel(home)} already uses this group and has been tested.`);
    return;
  }
  console.log(
    `${homeLabel(home)} configured. It receives nothing until you run: npm run cli -- delivery test --home ${homeId(home)}`
  );
}

function householdRemove(args: string[]): void {
  const homeText = option(args, "--home");
  if (!homeText) throw new Error("--home is required");
  const home = parseHome(homeText);
  writeConfig(paths, removeHousehold(loadConfig(paths), home));
  console.log(
    `${homeLabel(home)} removed. Its pending messages will not be sent. Restart the service if it is running.`
  );
}

function householdList(): void {
  for (const household of loadConfig(paths).households) {
    console.log(
      `${homeLabel(household.home)}\t${redactId(household.familyChatId)}\t${household.successfulTestAt ? "tested" : "needs delivery test"}`
    );
  }
}

async function requireGroup(
  adapter: RealWhatsAppAdapter,
  chatId: string,
  label: string
): Promise<GroupInfo> {
  const group = (await adapter.listGroups()).find((candidate) => candidate.id === chatId);
  if (!group) throw new Error(`${label} is inaccessible`);
  return group;
}

function configShow(): void {
  const config = loadConfig(paths);
  console.log(
    JSON.stringify(
      {
        ...config,
        sourceChatId: redactId(config.sourceChatId),
        households: config.households.map((household) => ({
          ...household,
          familyChatId: redactId(household.familyChatId)
        }))
      },
      null,
      2
    )
  );
}

async function deliveryTest(args: string[]): Promise<void> {
  const household = selectHousehold(loadConfig(paths), option(args, "--home"));
  const adapter = await connect(false);
  try {
    const target = await requireGroup(adapter, household.familyChatId, "Configured family group");
    console.log(`Sending test to: ${target.name} (${redactId(target.id)})`);
    await adapter.sendMessage(
      household.familyChatId,
      formatTestMessage(household.home, clock.now())
    );
  } finally {
    await adapter.destroy();
  }
  const config = loadConfig(paths);
  const successfulTestAt = clock.now().toISOString();
  writeConfig(paths, {
    ...config,
    households: config.households.map((candidate) =>
      homeId(candidate.home) === homeId(household.home) &&
      candidate.familyChatId === household.familyChatId
        ? { ...candidate, successfulTestAt }
        : candidate
    )
  });
  console.log("Test delivery acknowledged by WhatsApp.");
}

function deliveryToggle(enabled: boolean): void {
  const config = loadConfig(paths);
  const untested = config.households.filter((household) => !household.successfulTestAt);
  if (enabled && untested.length === config.households.length) {
    throw new Error("A successful `delivery test` is required before enabling delivery");
  }
  writeConfig(paths, { ...config, deliveryEnabled: enabled });
  console.log(`Delivery ${enabled ? "enabled" : "disabled"}.`);
  if (enabled && untested.length > 0) {
    const labels = untested.map((household) => homeLabel(household.home)).join(", ");
    console.log(`Not receiving anything until tested: ${labels}`);
  }
}

function status(): void {
  const config = loadConfig(paths);
  withRepository((repository) => {
    console.log(
      JSON.stringify(
        {
          connectionState: repository.getState("connection_state") ?? "unknown",
          connectionStateChangedAt: repository.getState("connection_state_changed_at"),
          lastReadyAt: repository.getState("last_ready_at"),
          sourceGroup: redactId(config.sourceChatId),
          households: config.households.map((household) => ({
            home: homeLabel(household.home),
            familyGroup: redactId(household.familyChatId),
            tested: Boolean(household.successfulTestAt)
          })),
          deliveryEnabled: config.deliveryEnabled,
          recommendation: statusRecommendation(repository.getState("connection_state")),
          lastCleanup: repository.getState("last_maintenance_run"),
          ...repository.statusSummary()
        },
        null,
        2
      )
    );
  });
}

function reviewList(args: string[]): void {
  const limit = Number(option(args, "--limit") ?? "20");
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error("Limit must be 1-200");
  withRepository((repository) =>
    console.log(JSON.stringify(repository.listReviews(limit), null, 2))
  );
}

async function reviewMark(args: string[]): Promise<void> {
  const [id] = args;
  const reviewState = option(args, "--status");
  if (!id || !["reviewed", "ignored", "corpus"].includes(reviewState ?? "")) {
    throw new Error("Usage: review mark <id> --status reviewed|ignored|corpus");
  }
  await withRepositoryAsync(async (repository) => {
    if (reviewState === "corpus") {
      const review = repository.getReview(id);
      if (!review) throw new Error("Review record or retained text not found");
      if (!(await confirm("Export an anonymized local parser fixture from this message?"))) return;
      const directory = join(paths.dataDir, "review-corpus");
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      const fixture = {
        id: randomUUID(),
        input: anonymize(review.originalText),
        expected: { status: "needs_manual_definition" },
        sourceReason: review.failureCategory
      };
      writeFileSync(
        join(directory, `${fixture.id}.json`),
        `${JSON.stringify(fixture, null, 2)}\n`,
        {
          mode: 0o600
        }
      );
    }
    if (!repository.markReview(id, reviewState as "reviewed" | "ignored" | "corpus")) {
      throw new Error("Review record not found");
    }
    console.log("Review updated.");
  });
}

function deliveriesList(args: string[]): void {
  const state = option(args, "--state") as DeliveryState | undefined;
  if (!state || !["failed", "missed", "unknown"].includes(state)) {
    throw new Error("--state must be failed, missed, or unknown");
  }
  withRepository((repository) =>
    console.log(JSON.stringify(repository.listDeliveries(state), null, 2))
  );
}

async function checkpointReset(): Promise<void> {
  const config = loadConfig(paths);
  const adapter = await connect(false);
  const latest = await adapter.getLatestMessageKey(config.sourceChatId);
  console.log(`Proposed checkpoint: ${latest ? redactId(latest) : "(empty source group)"}`);
  if (
    !(await confirm("Establish this as the new baseline? Older messages will not be processed."))
  ) {
    await adapter.destroy();
    return;
  }
  withRepository((repository) => {
    repository.transaction(() => {
      repository.setState("source_checkpoint", latest ? sha256(latest) : "empty");
      repository.setState("first_activation_completed", "true");
    });
  });
  await adapter.destroy();
  console.log("Checkpoint reset.");
}

function serviceCommand(action: string | undefined): void {
  if (action === "install") {
    console.log(`Installed: ${installService(paths)}`);
    return;
  }
  if (action === "uninstall") return uninstallService();
  if (action === "start" || action === "stop" || action === "restart") {
    controlService(action);
    return;
  }
  if (action === "status") {
    console.log(serviceStatus());
    return;
  }
  throw new Error("Usage: service install|uninstall|start|stop|restart|status");
}

function maintenanceIntegrity(): void {
  withRepository((repository) => {
    const result = integrityCheck(repository.database);
    console.log(result.join("\n"));
    if (result.length !== 1 || result[0] !== "ok") process.exitCode = 1;
  });
}

function maintenanceCleanup(): void {
  withRepository((repository) =>
    console.log(JSON.stringify(repository.cleanupRetention(), null, 2))
  );
}

async function connect(showQr: boolean): Promise<RealWhatsAppAdapter> {
  if (isServiceRunning()) {
    throw new Error(
      "The launchd service is running and already owns the WhatsApp session. Stop it with `npm run cli -- service stop`, run this command again, then restart it with `npm run cli -- service start`."
    );
  }
  const logger = createLogger(paths);
  const adapter = new RealWhatsAppAdapter({ sessionDir: paths.sessionDir, showQr, logger });
  let lastState: ConnectionState | "unknown" = "unknown";
  let resolveReady: (() => void) | null = null;
  let rejectReady: ((error: Error) => void) | null = null;
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  adapter.onState(async (state: ConnectionState) => {
    lastState = state;
    logger.info({ state, showQr }, "WhatsApp CLI connection state changed");
    if (state === "qr_required" && !showQr) {
      rejectReady?.(
        new Error(
          "WhatsApp needs QR authentication. Run `npm run cli -- auth` and scan the QR code."
        )
      );
    }
    if (state === "ready") resolveReady?.();
    if (state === "auth_failed") rejectReady?.(new Error("WhatsApp authentication failed"));
  });
  void adapter.initialize().catch((error: unknown) => {
    rejectReady?.(error instanceof Error ? error : new Error(String(error)));
  });
  const timeout = setTimeout(
    () =>
      rejectReady?.(
        new Error(
          `Timed out waiting for WhatsApp. Last state: ${lastState}. Try \`npm run cli -- auth\`; if that also times out, run \`npm run cli -- auth reset\` and link again.`
        )
      ),
    120_000
  );
  try {
    await ready;
  } catch (error) {
    await adapter.destroy().catch((destroyError: unknown) => {
      logger.warn(
        { error: destroyError },
        "failed to clean up WhatsApp adapter after connection failure"
      );
    });
    throw error;
  } finally {
    clearTimeout(timeout);
  }
  return adapter;
}

function withRepository<T>(operation: (repository: Repository) => T): T {
  const database = openDatabase(paths);
  const repository = new Repository(database, clock);
  try {
    return operation(repository);
  } finally {
    database.close();
  }
}

async function withRepositoryAsync<T>(
  operation: (repository: Repository) => Promise<T>
): Promise<T> {
  const database = openDatabase(paths);
  const repository = new Repository(database, clock);
  try {
    return await operation(repository);
  } finally {
    database.close();
  }
}

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

async function confirm(question: string): Promise<boolean> {
  const terminal = createInterface({ input, output });
  const answer = await terminal.question(`${question} Type YES to confirm: `);
  terminal.close();
  return answer.trim() === "YES";
}

function anonymize(text: string): string {
  return text
    .replace(/\+?\d[\d -]{5,}\d/g, "[NUMBER]")
    .replace(/\b\d{5,}\b/g, "[NUMBER]")
    .replace(/\b[\w.-]+@[\w.-]+\b/g, "[IDENTIFIER]");
}

function usage(): void {
  console.log(`Usage:
  npm run cli -- auth
  npm run cli -- auth reset
  npm run cli -- groups list
  npm run cli -- config set-source --source <id>
  npm run cli -- household add --home A-224 --family <id>
  npm run cli -- household remove --home A-224
  npm run cli -- household list
  npm run cli -- config show
  npm run cli -- delivery test [--home A-224]
  npm run cli -- delivery enable|disable
  npm run cli -- status
  npm run cli -- review list [--limit N]
  npm run cli -- review mark <id> --status reviewed|ignored|corpus
  npm run cli -- deliveries list --state failed|missed|unknown
  npm run cli -- checkpoint reset
  npm run cli -- service install|uninstall|start|stop|restart|status
  npm run cli -- maintenance integrity|cleanup`);
}

function statusRecommendation(state: string | null): string | null {
  if (state === "ready") return null;
  if (state === "qr_required") {
    return "Stop the service, run `npm run cli -- auth`, scan the QR code, then start the service.";
  }
  if (state === "auth_failed") {
    return "Run `npm run cli -- auth`; if it still fails, run `npm run cli -- auth reset` and link again.";
  }
  if (state === "connecting" || state === "starting" || state === "disconnected" || !state) {
    return "Stop the service and run `npm run cli -- auth`. If auth times out, run `npm run cli -- auth reset` and link again.";
  }
  return null;
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
