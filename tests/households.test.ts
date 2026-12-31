import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  loadConfig,
  MAX_HOUSEHOLDS,
  parseConfig,
  removeHousehold,
  selectHousehold,
  upsertHousehold,
  writeConfig,
  type AppConfig
} from "../src/config/config";
import type { AppPaths } from "../src/config/paths";
import { FixedClock } from "../src/core/clock";
import { openDatabase, runMigrations, type SqliteDatabase } from "../src/db/database";
import { Repository } from "../src/db/repository";
import { parseHome } from "../src/domain/home";
import { DeliveryWorker } from "../src/services/delivery-worker";
import { IngestionService } from "../src/services/ingestion-service";
import { FakeWhatsAppAdapter } from "../src/whatsapp/fake-adapter";
import { silentLogger, temporaryPaths } from "./helpers";

const NOW = "2026-06-25T12:00:00.000Z";
const NINE_PM = "2026-06-25T16:00:00.000Z";

const config: AppConfig = {
  sourceChatId: "source@g.us",
  households: [
    { home: { prefix: "A", number: 224 }, familyChatId: "a224@g.us", successfulTestAt: NOW },
    { home: { prefix: "A", number: 110 }, familyChatId: "a110@g.us", successfulTestAt: NOW },
    { home: { prefix: "B", number: 12 }, familyChatId: "b12@g.us", successfulTestAt: NOW }
  ],
  timezone: "Asia/Karachi",
  deliveryEnabled: true
};

const GROUPS = ["a224@g.us", "a110@g.us", "b12@g.us", "new-b12@g.us"].map((id) => ({
  id,
  name: id
}));

describe("several households", () => {
  let paths: AppPaths;
  let cleanup: () => void;
  let clock: FixedClock;
  let database: SqliteDatabase;
  let repository: Repository;
  let adapter: FakeWhatsAppAdapter;
  let ingestion: IngestionService;
  let worker: DeliveryWorker;

  beforeEach(async () => {
    ({ paths, cleanup } = temporaryPaths());
    writeConfig(paths, config);
    clock = new FixedClock(new Date(NOW));
    database = openDatabase(paths);
    repository = new Repository(database, clock);
    adapter = new FakeWhatsAppAdapter(GROUPS);
    await adapter.initialize();
    ingestion = new IngestionService(repository, config, clock, silentLogger());
    worker = new DeliveryWorker(repository, adapter, paths, clock, silentLogger(), () => 0.5);
  });

  afterEach(() => {
    database.close();
    cleanup();
  });

  function receive(key: string, originalText: string, quoted?: { key: string; text: string }) {
    ingestion.process({
      messageKey: key,
      revisionKey: "original",
      chatId: config.sourceChatId,
      senderId: "sender",
      sourceTimestampUtc: NOW,
      originalText,
      isForwarded: false,
      isEdited: false,
      ...(quoted ? { quoted: { messageKey: quoted.key, originalText: quoted.text } } : {})
    });
  }

  async function sendAll(): Promise<string[]> {
    adapter.sent.length = 0;
    while (await worker.tick());
    return adapter.sent.map((message) => message.chatId).sort();
  }

  it("sends a general announcement and its reminder to every home by name", async () => {
    receive("general", "Pani aj raat 9 baje chalay ga");
    expect(await sendAll()).toEqual(["a110@g.us", "a224@g.us", "b12@g.us"]);
    expect(adapter.sent.find((m) => m.chatId === "b12@g.us")?.body).toContain("for B 12");

    clock.set(new Date(NINE_PM));
    expect(await sendAll()).toEqual(["a110@g.us", "a224@g.us", "b12@g.us"]);
    expect(adapter.sent.find((m) => m.chatId === "a110@g.us")?.body).toContain(
      "available now for A 110"
    );
  });

  it("sends an area announcement only to homes inside the area", async () => {
    receive("a-block", "A 205 to A 244\nPani aj raat 9 baje chalay ga");
    expect(await sendAll()).toEqual(["a224@g.us"]);
    receive("b-block", "B 1 to B 50\nPani aj raat 9 baje chalay ga");
    expect(await sendAll()).toEqual(["b12@g.us"]);
  });

  it("corrects one area without touching another home's reminder", async () => {
    receive("general", "Pani aj raat 9 baje chalay ga");
    receive("correction", "A 205 to A 244 correction pani aj raat 10 baje chalay ga", {
      key: "general",
      text: "Pani aj raat 9 baje chalay ga"
    });
    await sendAll();
    clock.set(new Date(NINE_PM));
    expect(await sendAll()).toEqual(["a110@g.us", "b12@g.us"]);
    clock.set(new Date("2026-06-25T17:00:00.000Z"));
    expect(await sendAll()).toEqual(["a224@g.us"]);
  });

  it("treats a repeated announcement as a duplicate for every home", async () => {
    receive("first", "Pani aj raat 9 baje chalay ga");
    receive("second", "Pani aj raat 9 baje chalay ga");
    expect(await sendAll()).toHaveLength(3);
  });

  it("sends nothing to a removed, moved, or untested home", async () => {
    receive("general", "Pani aj raat 9 baje chalay ga");
    let changed = removeHousehold(config, { prefix: "A", number: 110 });
    changed = upsertHousehold(changed, { prefix: "B", number: 12 }, "new-b12@g.us");
    writeConfig(paths, changed);
    expect(await sendAll()).toEqual(["a224@g.us"]);
  });

  it("keeps serving the other homes when one group rejects messages", async () => {
    receive("general", "Pani aj raat 9 baje chalay ga");
    adapter.sendFailures.push(new Error("not authorized"));
    expect(await sendAll()).toHaveLength(2);
    expect(repository.listDeliveries("failed")).toHaveLength(1);
  });
});

describe("household configuration", () => {
  it("reads home numbers as people write them and rejects anything else", () => {
    for (const text of ["A224", "a-224", " A 224 "]) {
      expect(parseHome(text)).toEqual({ prefix: "A", number: 224 });
    }
    for (const text of ["224", "AB 12", "A 0", "A 12345", "A"]) {
      expect(() => parseHome(text)).toThrow("one block letter");
    }
  });

  it("rejects repeated homes, the source group as a family group, and too many homes", () => {
    const [first] = config.households;
    expect(() => parseConfig({ ...config, households: [first, first] })).toThrow("more than once");
    expect(() => upsertHousehold(config, { prefix: "C", number: 1 }, "source@g.us")).toThrow(
      "must be different"
    );
    const many = Array.from({ length: MAX_HOUSEHOLDS + 1 }, (_, index) => ({
      home: { prefix: "A", number: index + 1 },
      familyChatId: `family-${index}@g.us`
    }));
    expect(() => parseConfig({ ...config, households: many })).toThrow();
  });

  it("requires a new test only when a home moves to another group", () => {
    const home = { prefix: "A", number: 224 };
    expect(selectHousehold(upsertHousehold(config, home, "a224@g.us"), "a224")).toHaveProperty(
      "successfulTestAt"
    );
    expect(selectHousehold(upsertHousehold(config, home, "x@g.us"), "a224")).not.toHaveProperty(
      "successfulTestAt"
    );
  });

  it("asks which home to use when several are configured", () => {
    expect(() => selectHousehold(config)).toThrow("--home");
    expect(() => selectHousehold(config, "C 9")).toThrow("not configured");
  });
});

describe("upgrading an A 224 installation", () => {
  it("keeps the group, the test, and delivery switched on", () => {
    const { paths, cleanup } = temporaryPaths();
    writeFileSync(
      paths.configFile,
      JSON.stringify({
        sourceChatId: "source@g.us",
        familyChatId: "family@g.us",
        home: { prefix: "A", number: 224 },
        timezone: "Asia/Karachi",
        deliveryEnabled: true,
        successfulTestAt: NOW
      })
    );
    const upgraded = {
      sourceChatId: "source@g.us",
      households: [
        { home: { prefix: "A", number: 224 }, familyChatId: "family@g.us", successfulTestAt: NOW }
      ],
      timezone: "Asia/Karachi",
      deliveryEnabled: true
    };
    expect(loadConfig(paths)).toEqual(upgraded);
    writeConfig(paths, loadConfig(paths));
    expect(loadConfig(paths)).toEqual(upgraded);
    cleanup();
  });

  it("still sends a reminder that was queued before the upgrade", async () => {
    const { paths, cleanup } = temporaryPaths();
    const oldMigrations = join(paths.dataDir, "old-migrations");
    mkdirSync(oldMigrations);
    copyFileSync("migrations/001_initial.sql", join(oldMigrations, "001_initial.sql"));
    const old = new Database(paths.databaseFile);
    runMigrations(old, oldMigrations);
    old.exec(`INSERT INTO outgoing_deliveries(
        id, kind, family_chat_id, idempotency_key, rendered_body, eligible_at,
        first_attempt_deadline, retry_expires_at, next_attempt_at, state, created_at
      ) VALUES ('queued', 'reminder', 'a224@g.us', 'reminder:1', 'body', '${NINE_PM}',
        '2026-06-25T16:01:00.000Z', '2026-06-25T16:05:00.000Z', '${NINE_PM}', 'pending', '${NOW}')`);
    old.close();

    writeConfig(paths, config);
    const clock = new FixedClock(new Date(NINE_PM));
    const database = openDatabase(paths);
    const adapter = new FakeWhatsAppAdapter(GROUPS);
    await adapter.initialize();
    const worker = new DeliveryWorker(
      new Repository(database, clock),
      adapter,
      paths,
      clock,
      silentLogger()
    );
    expect(await worker.tick()).toBe(true);
    expect(adapter.sent.map((message) => message.chatId)).toEqual(["a224@g.us"]);
    database.close();
    cleanup();
  });
});
