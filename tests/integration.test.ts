import { describe, expect, it } from "vitest";
import { writeConfig, type AppConfig } from "../src/config/config";
import { FixedClock } from "../src/core/clock";
import { openDatabase } from "../src/db/database";
import { Repository } from "../src/db/repository";
import { DeliveryWorker } from "../src/services/delivery-worker";
import { IngestionService } from "../src/services/ingestion-service";
import { FakeWhatsAppAdapter } from "../src/whatsapp/fake-adapter";
import { silentLogger, temporaryPaths } from "./helpers";

const FAMILY = "family@g.us";

const config: AppConfig = {
  sourceChatId: "source@g.us",
  households: [
    {
      home: { prefix: "A", number: 224 },
      familyChatId: FAMILY,
      successfulTestAt: "2026-06-25T12:00:00.000Z"
    }
  ],
  timezone: "Asia/Karachi",
  deliveryEnabled: true
};

describe("ingestion through durable delivery", () => {
  it("forwards once and sends one reminder at 21:30", async () => {
    const { paths, cleanup } = temporaryPaths();
    writeConfig(paths, config);
    const clock = new FixedClock(new Date("2026-06-25T12:00:00.000Z"));
    const database = openDatabase(paths);
    const repository = new Repository(database, clock);
    const adapter = new FakeWhatsAppAdapter([
      { id: config.sourceChatId, name: "Water" },
      { id: FAMILY, name: "Family" }
    ]);
    await adapter.initialize();
    const ingestion = new IngestionService(repository, config, clock, silentLogger());
    const message = {
      messageKey: "message-1",
      revisionKey: "original",
      chatId: config.sourceChatId,
      senderId: "sender",
      sourceTimestampUtc: "2026-06-25T12:00:00.000Z",
      originalText: "A 205 to A 244\nPani aj rat 9:30 bajay chalay ga.",
      isForwarded: false,
      isEdited: false
    };
    ingestion.process(message);
    ingestion.process(message);

    const worker = new DeliveryWorker(repository, adapter, paths, clock, silentLogger(), () => 0.5);
    expect(await worker.tick()).toBe(true);
    expect(adapter.sent).toHaveLength(1);
    expect(adapter.sent[0]?.body).toContain("Today at 9:30 PM");

    clock.set(new Date("2026-06-25T16:30:00.000Z"));
    expect(await worker.tick()).toBe(true);
    expect(adapter.sent).toHaveLength(2);
    expect(adapter.sent[1]?.body).toContain("Water should be available now");
    expect(await worker.tick()).toBe(false);

    database.close();
    cleanup();
  });

  it("creates no delivery for an out-of-area update", () => {
    const { paths, cleanup } = temporaryPaths();
    writeConfig(paths, config);
    const clock = new FixedClock(new Date("2026-06-25T12:00:00.000Z"));
    const database = openDatabase(paths);
    const repository = new Repository(database, clock);
    const ingestion = new IngestionService(repository, config, clock, silentLogger());
    ingestion.process({
      messageKey: "message-2",
      revisionKey: "original",
      chatId: config.sourceChatId,
      senderId: "sender",
      sourceTimestampUtc: "2026-06-25T12:00:00.000Z",
      originalText: "A 100 to A 200\nPani aj raat 9 baje chalay ga",
      isForwarded: false,
      isEdited: false
    });
    const count = database.prepare("SELECT COUNT(*) count FROM outgoing_deliveries").get();
    expect(count).toMatchObject({ count: 0 });
    database.close();
    cleanup();
  });

  it("forwards an ambiguous actionable update but creates no reminder", () => {
    const { paths, cleanup } = temporaryPaths();
    writeConfig(paths, config);
    const clock = new FixedClock(new Date("2026-06-25T12:00:00.000Z"));
    const database = openDatabase(paths);
    const repository = new Repository(database, clock);
    const ingestion = new IngestionService(repository, config, clock, silentLogger());
    ingestion.process({
      messageKey: "message-3",
      revisionKey: "original",
      chatId: config.sourceChatId,
      senderId: "sender",
      sourceTimestampUtc: "2026-06-25T12:00:00.000Z",
      originalText: "Pani aj raat chalay ga",
      isForwarded: false,
      isEdited: false
    });
    const rows = database
      .prepare("SELECT kind, rendered_body AS body FROM outgoing_deliveries")
      .all() as Array<{ kind: string; body: string }>;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe("family_update");
    expect(rows[0]?.body).toContain("no reminder was scheduled");
    database.close();
    cleanup();
  });

  it("kill switch prevents claims immediately", async () => {
    const { paths, cleanup } = temporaryPaths();
    writeConfig(paths, { ...config, deliveryEnabled: false });
    const clock = new FixedClock(new Date("2026-06-25T12:00:00.000Z"));
    const database = openDatabase(paths);
    const repository = new Repository(database, clock);
    repository.createDelivery({
      kind: "test",
      householdId: "a-224",
      familyChatId: FAMILY,
      idempotencyKey: "test",
      renderedBody: "test",
      eligibleAt: clock.now().toISOString(),
      firstAttemptDeadline: "2026-06-25T13:00:00.000Z",
      retryExpiresAt: "2026-06-25T13:00:00.000Z"
    });
    const adapter = new FakeWhatsAppAdapter([{ id: FAMILY, name: "Family" }]);
    await adapter.initialize();
    const worker = new DeliveryWorker(repository, adapter, paths, clock, silentLogger());
    expect(await worker.tick()).toBe(false);
    expect(adapter.sent).toHaveLength(0);
    database.close();
    cleanup();
  });

  it("a clear reply correction cancels only the referenced reminder", () => {
    const { paths, cleanup } = temporaryPaths();
    writeConfig(paths, config);
    const clock = new FixedClock(new Date("2026-06-25T12:00:00.000Z"));
    const database = openDatabase(paths);
    const repository = new Repository(database, clock);
    const ingestion = new IngestionService(repository, config, clock, silentLogger());
    const originalText = "A 205 to A 244\nPani aj raat 9 baje chalay ga";
    ingestion.process({
      messageKey: "original",
      revisionKey: "original",
      chatId: config.sourceChatId,
      senderId: "sender",
      sourceTimestampUtc: "2026-06-25T12:00:00.000Z",
      originalText,
      isForwarded: false,
      isEdited: false
    });
    ingestion.process({
      messageKey: "correction",
      revisionKey: "original",
      chatId: config.sourceChatId,
      senderId: "sender",
      sourceTimestampUtc: "2026-06-25T12:05:00.000Z",
      originalText: "aj raat 10 baje chalay ga",
      isForwarded: false,
      isEdited: false,
      quoted: { messageKey: "original", originalText }
    });
    const schedules = database
      .prepare("SELECT utc_start AS start, state FROM schedule_occurrences ORDER BY utc_start")
      .all() as Array<{ start: string; state: string }>;
    expect(schedules).toEqual([
      { start: "2026-06-25T16:00:00.000Z", state: "superseded" },
      { start: "2026-06-25T17:00:00.000Z", state: "active" }
    ]);
    const reminders = database
      .prepare("SELECT state FROM outgoing_deliveries WHERE kind = 'reminder' ORDER BY eligible_at")
      .all() as Array<{ state: string }>;
    expect(reminders).toEqual([{ state: "cancelled" }, { state: "pending" }]);
    database.close();
    cleanup();
  });

  it("marks a reminder missed after the 60-second first-attempt tolerance", async () => {
    const { paths, cleanup } = temporaryPaths();
    writeConfig(paths, config);
    const clock = new FixedClock(new Date("2026-06-25T12:00:00.000Z"));
    const database = openDatabase(paths);
    const repository = new Repository(database, clock);
    repository.createDelivery({
      kind: "reminder",
      householdId: "a-224",
      familyChatId: FAMILY,
      idempotencyKey: "late-reminder",
      renderedBody: "late",
      eligibleAt: "2026-06-25T11:58:59.000Z",
      firstAttemptDeadline: "2026-06-25T11:59:59.000Z",
      retryExpiresAt: "2026-06-25T12:04:00.000Z"
    });
    const adapter = new FakeWhatsAppAdapter([{ id: FAMILY, name: "Family" }]);
    await adapter.initialize();
    const worker = new DeliveryWorker(repository, adapter, paths, clock, silentLogger());
    expect(await worker.tick()).toBe(false);
    expect(repository.listDeliveries("missed")).toHaveLength(1);
    expect(adapter.sent).toHaveLength(0);
    database.close();
    cleanup();
  });

  it("retries a transient send failure and sends once", async () => {
    const { paths, cleanup } = temporaryPaths();
    writeConfig(paths, config);
    const clock = new FixedClock(new Date("2026-06-25T12:00:00.000Z"));
    const database = openDatabase(paths);
    const repository = new Repository(database, clock);
    repository.createDelivery({
      kind: "test",
      householdId: "a-224",
      familyChatId: FAMILY,
      idempotencyKey: "retry-test",
      renderedBody: "test",
      eligibleAt: clock.now().toISOString(),
      firstAttemptDeadline: "2026-06-25T13:00:00.000Z",
      retryExpiresAt: "2026-06-25T13:00:00.000Z"
    });
    const adapter = new FakeWhatsAppAdapter([{ id: FAMILY, name: "Family" }]);
    adapter.sendFailures.push(new Error("temporary connection failure"));
    await adapter.initialize();
    const worker = new DeliveryWorker(repository, adapter, paths, clock, silentLogger(), () => 0.5);
    expect(await worker.tick()).toBe(true);
    expect(adapter.sent).toHaveLength(0);
    clock.set(new Date("2026-06-25T12:00:05.000Z"));
    expect(await worker.tick()).toBe(true);
    expect(adapter.sent).toHaveLength(1);
    database.close();
    cleanup();
  });
});
