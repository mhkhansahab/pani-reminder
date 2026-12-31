import { randomUUID } from "node:crypto";
import type { Clock } from "../core/clock";
import type {
  DeliveryKind,
  DeliveryState,
  EventKind,
  ParsedMessage,
  ParsedOccurrence,
  ScheduleState
} from "../domain/types";
import type { SqliteDatabase } from "./database";

export interface InboundRecordInput {
  externalMessageKey: string;
  externalRevisionKey: string;
  sourceTimestamp: string;
  senderHash: string;
  originalText: string;
  isEdited: boolean;
  isForwarded: boolean;
  quotedMessageKey?: string;
  parsed: ParsedMessage;
  processingStatus: string;
}

export interface DeliveryRecord {
  id: string;
  kind: DeliveryKind;
  householdId: string;
  familyChatId: string;
  inboundMessageId: string | null;
  scheduleId: string | null;
  renderedBody: string;
  eligibleAt: string;
  firstAttemptDeadline: string;
  retryExpiresAt: string;
  nextAttemptAt: string;
  state: DeliveryState;
  attemptCount: number;
  claimToken: string | null;
}

export interface ScheduleRecord {
  id: string;
  inboundMessageId: string;
  eventKind: EventKind;
  sourceExpression: string;
  utcStart: string | null;
  utcEnd: string | null;
  precision: string;
  state: ScheduleState;
}

interface DeliveryCreateInput {
  kind: DeliveryKind;
  householdId: string;
  familyChatId: string;
  inboundMessageId?: string;
  scheduleId?: string;
  idempotencyKey: string;
  renderedBody: string;
  eligibleAt: string;
  firstAttemptDeadline: string;
  retryExpiresAt: string;
}

export class Repository {
  constructor(
    readonly database: SqliteDatabase,
    private readonly clock: Clock
  ) {}

  transaction<T>(operation: () => T): T {
    return this.database.transaction(operation)();
  }

  getState(key: string): string | null {
    const row = this.database.prepare("SELECT value FROM app_state WHERE key = ?").get(key) as
      | { value: string }
      | undefined;
    return row?.value ?? null;
  }

  setState(key: string, value: string): void {
    this.database
      .prepare(
        `INSERT INTO app_state(key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .run(key, value, this.clock.now().toISOString());
  }

  insertInbound(input: InboundRecordInput): string | null {
    const id = randomUUID();
    const result = this.database
      .prepare(
        `INSERT OR IGNORE INTO inbound_messages(
          id, external_message_key, external_revision_key, source_timestamp,
          received_timestamp, sender_hash, original_text, normalized_text,
          is_edited, is_forwarded, quoted_message_key, parser_version,
          classification, confidence, processing_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.externalMessageKey,
        input.externalRevisionKey,
        input.sourceTimestamp,
        this.clock.now().toISOString(),
        input.senderHash,
        input.originalText,
        input.parsed.normalizedText,
        Number(input.isEdited),
        Number(input.isForwarded),
        input.quotedMessageKey ?? null,
        input.parsed.parserVersion,
        input.parsed.status,
        this.messageConfidence(input.parsed),
        input.processingStatus
      );
    return result.changes === 1 ? id : null;
  }

  findInboundByExternalKey(
    externalMessageKey: string
  ): { id: string; originalText: string | null } | null {
    const row = this.database
      .prepare(
        `SELECT id, original_text AS originalText
         FROM inbound_messages WHERE external_message_key = ?
         ORDER BY received_timestamp DESC LIMIT 1`
      )
      .get(externalMessageKey) as { id: string; originalText: string | null } | undefined;
    return row ?? null;
  }

  addRelation(
    fromMessageId: string,
    relationType: string,
    toMessageId?: string,
    externalTargetKey?: string
  ): void {
    this.database
      .prepare(
        `INSERT INTO message_relations(
          id, from_message_id, to_message_id, external_target_key, relation_type, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        randomUUID(),
        fromMessageId,
        toMessageId ?? null,
        externalTargetKey ?? null,
        relationType,
        this.clock.now().toISOString()
      );
  }

  insertReview(inboundMessageId: string, parsed: ParsedMessage): string {
    const id = randomUUID();
    const expiresAt = new Date(this.clock.now().getTime() + 90 * 86_400_000).toISOString();
    this.database
      .prepare(
        `INSERT INTO review_queue(
          id, inbound_message_id, failure_category, safe_diagnostic_details,
          parser_version, review_state, expires_at, created_at
        ) VALUES (?, ?, ?, ?, ?, 'unreviewed', ?, ?)`
      )
      .run(
        id,
        inboundMessageId,
        parsed.ambiguityReasons[0] ?? "unclassified",
        JSON.stringify({ reasons: parsed.ambiguityReasons }),
        parsed.parserVersion,
        expiresAt,
        this.clock.now().toISOString()
      );
    return id;
  }

  insertSchedule(
    householdId: string,
    inboundMessageId: string,
    eventKind: EventKind,
    parsed: ParsedMessage,
    occurrence: ParsedOccurrence,
    state: ScheduleState = "active"
  ): string {
    const id = randomUUID();
    this.database
      .prepare(
        `INSERT INTO schedule_occurrences(
          id, household_id, inbound_message_id, event_kind, service_area_json, source_expression,
          local_date, local_start_time, local_end_time, timezone, utc_start, utc_end,
          precision, state, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        householdId,
        inboundMessageId,
        eventKind,
        JSON.stringify(parsed.areas),
        occurrence.sourceExpression,
        occurrence.localDate,
        occurrence.localStartTime,
        occurrence.localEndTime,
        occurrence.timezone,
        occurrence.startUtc,
        occurrence.endUtc,
        occurrence.precision,
        state,
        this.clock.now().toISOString()
      );
    return id;
  }

  createDelivery(input: DeliveryCreateInput): string {
    const id = randomUUID();
    this.database
      .prepare(
        `INSERT OR IGNORE INTO outgoing_deliveries(
          id, kind, household_id, family_chat_id, inbound_message_id, schedule_id, idempotency_key,
          rendered_body, eligible_at, first_attempt_deadline, retry_expires_at,
          next_attempt_at, state, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
      )
      .run(
        id,
        input.kind,
        input.householdId,
        input.familyChatId,
        input.inboundMessageId ?? null,
        input.scheduleId ?? null,
        input.idempotencyKey,
        input.renderedBody,
        input.eligibleAt,
        input.firstAttemptDeadline,
        input.retryExpiresAt,
        input.eligibleAt,
        this.clock.now().toISOString()
      );
    return id;
  }

  markInboundForwarded(inboundMessageId: string): void {
    this.database
      .prepare("UPDATE inbound_messages SET forwarded = 1 WHERE id = ?")
      .run(inboundMessageId);
  }

  findLikelyDuplicate(
    normalizedText: string,
    resolvedStarts: string[],
    sourceTimestamp: string
  ): string | null {
    const from = new Date(new Date(sourceTimestamp).getTime() - 10 * 60_000).toISOString();
    const rows = this.database
      .prepare(
        `SELECT DISTINCT i.id, s.utc_start AS utcStart
         FROM inbound_messages i
         LEFT JOIN schedule_occurrences s ON s.inbound_message_id = i.id
         WHERE i.normalized_text = ? AND i.source_timestamp BETWEEN ? AND ?`
      )
      .all(normalizedText, from, sourceTimestamp) as { id: string; utcStart: string | null }[];
    const byMessage = new Map<string, string[]>();
    for (const row of rows) {
      const starts = byMessage.get(row.id) ?? [];
      if (row.utcStart) starts.push(row.utcStart);
      byMessage.set(row.id, starts);
    }
    const expected = [...resolvedStarts].sort().join("|");
    for (const [id, starts] of byMessage) {
      if (starts.sort().join("|") === expected) return id;
    }
    return null;
  }

  findActiveSchedules(householdId: string): ScheduleRecord[] {
    return this.database
      .prepare(
        `SELECT id, inbound_message_id AS inboundMessageId, event_kind AS eventKind,
                source_expression AS sourceExpression, utc_start AS utcStart,
                utc_end AS utcEnd, precision, state
         FROM schedule_occurrences WHERE household_id = ? AND state = 'active'`
      )
      .all(householdId) as ScheduleRecord[];
  }

  supersedeSchedules(scheduleIds: string[], state: "superseded" | "cancelled"): void {
    if (scheduleIds.length === 0) return;
    const placeholders = scheduleIds.map(() => "?").join(",");
    this.database
      .prepare(`UPDATE schedule_occurrences SET state = ? WHERE id IN (${placeholders})`)
      .run(state, ...scheduleIds);
    this.database
      .prepare(
        `UPDATE outgoing_deliveries SET state = 'cancelled', claim_token = NULL, claim_expires_at = NULL
         WHERE schedule_id IN (${placeholders}) AND state IN ('pending', 'claimed')`
      )
      .run(...scheduleIds);
  }

  recoverStaleClaims(): number {
    const now = this.clock.now().toISOString();
    const result = this.database
      .prepare(
        `UPDATE outgoing_deliveries
         SET state = CASE
           WHEN EXISTS (
             SELECT 1 FROM delivery_attempts a
             WHERE a.delivery_id = outgoing_deliveries.id AND a.outcome = 'started'
           ) THEN 'unknown'
           ELSE 'pending'
         END,
         claim_token = NULL, claim_expires_at = NULL
         WHERE state = 'claimed' AND claim_expires_at < ?`
      )
      .run(now);
    return result.changes;
  }

  markLateFirstAttemptsMissed(): number {
    const now = this.clock.now().toISOString();
    const result = this.database
      .prepare(
        `UPDATE outgoing_deliveries SET state = 'missed'
         WHERE kind = 'reminder' AND state = 'pending' AND attempt_count = 0
           AND first_attempt_deadline < ?`
      )
      .run(now);
    return result.changes;
  }

  claimDueDelivery(): DeliveryRecord | null {
    const now = this.clock.now();
    const claimToken = randomUUID();
    const claimExpiry = new Date(now.getTime() + 120_000).toISOString();

    return this.transaction(() => {
      const candidate = this.database
        .prepare(
          `SELECT id FROM outgoing_deliveries
           WHERE state = 'pending' AND next_attempt_at <= ?
           ORDER BY eligible_at, id LIMIT 1`
        )
        .get(now.toISOString()) as { id: string } | undefined;
      if (!candidate) return null;

      const changed = this.database
        .prepare(
          `UPDATE outgoing_deliveries
           SET state = 'claimed', claim_token = ?, claim_expires_at = ?
           WHERE id = ? AND state = 'pending'`
        )
        .run(claimToken, claimExpiry, candidate.id);
      if (changed.changes !== 1) return null;
      return this.getDelivery(candidate.id);
    });
  }

  getDelivery(id: string): DeliveryRecord | null {
    const row = this.database
      .prepare(
        `SELECT id, kind, household_id AS householdId, family_chat_id AS familyChatId,
                inbound_message_id AS inboundMessageId, schedule_id AS scheduleId,
                rendered_body AS renderedBody, eligible_at AS eligibleAt,
                first_attempt_deadline AS firstAttemptDeadline,
                retry_expires_at AS retryExpiresAt, next_attempt_at AS nextAttemptAt,
                state, attempt_count AS attemptCount, claim_token AS claimToken
         FROM outgoing_deliveries WHERE id = ?`
      )
      .get(id) as DeliveryRecord | undefined;
    return row ?? null;
  }

  isScheduleActive(scheduleId: string | null): boolean {
    if (!scheduleId) return true;
    const row = this.database
      .prepare("SELECT state FROM schedule_occurrences WHERE id = ?")
      .get(scheduleId) as { state: string } | undefined;
    return row?.state === "active";
  }

  beginAttempt(delivery: DeliveryRecord): string {
    const id = randomUUID();
    this.database
      .prepare(
        `INSERT INTO delivery_attempts(
          id, delivery_id, attempt_number, started_at, outcome
        ) VALUES (?, ?, ?, ?, 'started')`
      )
      .run(id, delivery.id, delivery.attemptCount + 1, this.clock.now().toISOString());
    this.database
      .prepare("UPDATE outgoing_deliveries SET attempt_count = attempt_count + 1 WHERE id = ?")
      .run(delivery.id);
    return id;
  }

  completeAttempt(
    attemptId: string,
    outcome: string,
    errorCode?: string,
    failureClass?: string
  ): void {
    this.database
      .prepare(
        `UPDATE delivery_attempts SET completed_at = ?, outcome = ?, error_code = ?, failure_class = ?
         WHERE id = ?`
      )
      .run(
        this.clock.now().toISOString(),
        outcome,
        errorCode ?? null,
        failureClass ?? null,
        attemptId
      );
  }

  markDeliverySent(delivery: DeliveryRecord): void {
    this.transaction(() => {
      this.database
        .prepare(
          `UPDATE outgoing_deliveries
           SET state = 'sent', sent_at = ?, claim_token = NULL, claim_expires_at = NULL
           WHERE id = ? AND claim_token = ?`
        )
        .run(this.clock.now().toISOString(), delivery.id, delivery.claimToken);
      if (delivery.kind === "reminder" && delivery.scheduleId) {
        this.database
          .prepare("UPDATE schedule_occurrences SET state = 'completed' WHERE id = ?")
          .run(delivery.scheduleId);
      }
      if (delivery.kind !== "reminder" && delivery.inboundMessageId) {
        this.markInboundForwarded(delivery.inboundMessageId);
      }
    });
  }

  markDeliveryFailure(
    delivery: DeliveryRecord,
    category: string,
    transient: boolean,
    retryAt?: string
  ): void {
    const exhausted =
      !transient || delivery.attemptCount + 1 >= 3 || !retryAt || retryAt > delivery.retryExpiresAt;
    this.database
      .prepare(
        `UPDATE outgoing_deliveries
         SET state = ?, next_attempt_at = COALESCE(?, next_attempt_at),
             last_failure_category = ?, claim_token = NULL, claim_expires_at = NULL
         WHERE id = ? AND claim_token = ?`
      )
      .run(
        exhausted ? "failed" : "pending",
        retryAt ?? null,
        category,
        delivery.id,
        delivery.claimToken
      );
    if (exhausted && delivery.kind === "reminder" && delivery.scheduleId) {
      this.database
        .prepare("UPDATE schedule_occurrences SET state = 'completed' WHERE id = ?")
        .run(delivery.scheduleId);
    }
  }

  cancelClaim(delivery: DeliveryRecord): void {
    this.database
      .prepare(
        `UPDATE outgoing_deliveries
         SET state = 'cancelled', claim_token = NULL, claim_expires_at = NULL
         WHERE id = ? AND claim_token = ?`
      )
      .run(delivery.id, delivery.claimToken);
  }

  listReviews(limit: number): unknown[] {
    return this.database
      .prepare(
        `SELECT r.id, r.failure_category AS failureCategory, r.review_state AS reviewState,
                i.source_timestamp AS sourceTimestamp, i.original_text AS originalText
         FROM review_queue r JOIN inbound_messages i ON i.id = r.inbound_message_id
         WHERE r.review_state = 'unreviewed' ORDER BY i.source_timestamp DESC LIMIT ?`
      )
      .all(limit);
  }

  markReview(id: string, status: "reviewed" | "ignored" | "corpus"): boolean {
    return (
      this.database.prepare("UPDATE review_queue SET review_state = ? WHERE id = ?").run(status, id)
        .changes === 1
    );
  }

  getReview(id: string): { id: string; originalText: string; failureCategory: string } | null {
    const row = this.database
      .prepare(
        `SELECT r.id, i.original_text AS originalText, r.failure_category AS failureCategory
         FROM review_queue r JOIN inbound_messages i ON i.id = r.inbound_message_id
         WHERE r.id = ?`
      )
      .get(id) as { id: string; originalText: string | null; failureCategory: string } | undefined;
    if (!row?.originalText) return null;
    return { ...row, originalText: row.originalText };
  }

  listDeliveries(state: DeliveryState): unknown[] {
    return this.database
      .prepare(
        `SELECT id, kind, household_id AS householdId, eligible_at AS eligibleAt, attempt_count AS attemptCount,
                last_failure_category AS failureCategory
         FROM outgoing_deliveries WHERE state = ? ORDER BY eligible_at DESC`
      )
      .all(state);
  }

  statusSummary(): Record<string, unknown> {
    const queue = this.database
      .prepare(
        `SELECT
          SUM(CASE WHEN kind = 'reminder' AND state IN ('pending','claimed') THEN 1 ELSE 0 END) pendingReminders,
          SUM(CASE WHEN state = 'failed' THEN 1 ELSE 0 END) failedDeliveries,
          SUM(CASE WHEN state = 'unknown' THEN 1 ELSE 0 END) unknownDeliveries
         FROM outgoing_deliveries`
      )
      .get() as Record<string, unknown>;
    const review = this.database
      .prepare("SELECT COUNT(*) count FROM review_queue WHERE review_state = 'unreviewed'")
      .get() as { count: number };
    return { ...queue, reviewCount: review.count };
  }

  cleanupRetention(): { cleared: number; deletedReviews: number } {
    const now = this.clock.now();
    const processedCutoff = new Date(now.getTime() - 30 * 86_400_000).toISOString();
    const reviewCutoff = new Date(now.getTime() - 90 * 86_400_000).toISOString();
    return this.transaction(() => {
      const cleared = this.database
        .prepare(
          `UPDATE inbound_messages SET original_text = NULL, normalized_text = NULL
           WHERE received_timestamp < ? AND classification != 'low_confidence'
             AND NOT EXISTS (
               SELECT 1 FROM outgoing_deliveries d
               WHERE d.inbound_message_id = inbound_messages.id
                 AND d.state IN ('pending','claimed')
             )`
        )
        .run(processedCutoff).changes;
      const deletedReviews = this.database
        .prepare(
          `DELETE FROM review_queue
           WHERE created_at < ? AND inbound_message_id IN (
             SELECT id FROM inbound_messages WHERE classification = 'low_confidence'
           )`
        )
        .run(reviewCutoff).changes;
      this.database
        .prepare(
          `UPDATE inbound_messages SET original_text = NULL, normalized_text = NULL
           WHERE received_timestamp < ? AND classification = 'low_confidence'`
        )
        .run(reviewCutoff);
      this.database
        .prepare(
          `UPDATE schedule_occurrences SET state = 'expired'
           WHERE precision = 'ambiguous' AND state = 'active' AND created_at < ?`
        )
        .run(processedCutoff);
      this.setState("last_maintenance_run", now.toISOString());
      return { cleared, deletedReviews };
    });
  }

  private messageConfidence(parsed: ParsedMessage): number {
    if (parsed.status === "irrelevant") return 1;
    if (parsed.status === "low_confidence") return 0;
    if (parsed.occurrences.length === 0) return 0.5;
    return Math.min(...parsed.occurrences.map((occurrence) => occurrence.confidence));
  }
}
