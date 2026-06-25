import { describe, expect, it } from "vitest";
import { FixedClock } from "../src/core/clock";
import { openDatabase } from "../src/db/database";
import { Repository } from "../src/db/repository";
import { temporaryPaths } from "./helpers";

describe("database and repository", () => {
  it("migrates an empty database and supports repeated startup", () => {
    const { paths, cleanup } = temporaryPaths();
    const first = openDatabase(paths);
    expect(first.prepare("SELECT COUNT(*) count FROM schema_migrations").get()).toMatchObject({
      count: 1
    });
    first.close();
    const second = openDatabase(paths);
    expect(second.prepare("SELECT COUNT(*) count FROM schema_migrations").get()).toMatchObject({
      count: 1
    });
    second.close();
    cleanup();
  });

  it("rolls back the complete transaction", () => {
    const { paths, cleanup } = temporaryPaths();
    const database = openDatabase(paths);
    const repository = new Repository(database, new FixedClock(new Date("2026-06-25T12:00:00Z")));
    expect(() =>
      repository.transaction(() => {
        repository.setState("test", "value");
        throw new Error("rollback");
      })
    ).toThrow("rollback");
    expect(repository.getState("test")).toBeNull();
    database.close();
    cleanup();
  });

  it("marks stale claims unknown when a send may have started", () => {
    const { paths, cleanup } = temporaryPaths();
    const clock = new FixedClock(new Date("2026-06-25T12:00:00Z"));
    const database = openDatabase(paths);
    const repository = new Repository(database, clock);
    database.exec(`
      PRAGMA foreign_keys = OFF;
      INSERT INTO outgoing_deliveries(
        id, kind, family_chat_id, idempotency_key, rendered_body, eligible_at,
        first_attempt_deadline, retry_expires_at, next_attempt_at, state,
        attempt_count, claim_token, claim_expires_at, created_at
      ) VALUES (
        'delivery', 'test', 'family', 'key', 'body', '2026-06-25T11:00:00Z',
        '2026-06-25T13:00:00Z', '2026-06-25T13:00:00Z', '2026-06-25T11:00:00Z',
        'claimed', 1, 'claim', '2026-06-25T11:58:00Z', '2026-06-25T11:00:00Z'
      );
      INSERT INTO delivery_attempts(
        id, delivery_id, attempt_number, started_at, outcome
      ) VALUES ('attempt', 'delivery', 1, '2026-06-25T11:59:00Z', 'started');
    `);
    expect(repository.recoverStaleClaims()).toBe(1);
    expect(repository.getDelivery("delivery")?.state).toBe("unknown");
    database.close();
    cleanup();
  });
});
