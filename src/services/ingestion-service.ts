import type { Logger } from "pino";
import type { AppConfig, Household } from "../config/config";
import type { Clock } from "../core/clock";
import { sha256 } from "../core/hash";
import { areasApplyToHome, homeId } from "../domain/home";
import type { ParsedMessage, ParsedOccurrence, IncomingMessage } from "../domain/types";
import { formatFamilyUpdate, formatReminder } from "../format/formatter";
import { parseCandidate } from "../parser/parser";
import type { Repository, ScheduleRecord } from "../db/repository";

export class IngestionService {
  constructor(
    private readonly repository: Repository,
    private readonly config: AppConfig,
    private readonly clock: Clock,
    private readonly logger: Logger
  ) {}

  process(message: IncomingMessage): { inboundId: string | null; parsed?: ParsedMessage } {
    if (message.chatId !== this.config.sourceChatId) {
      this.logger.info(
        {
          chatIdHash: sha256(message.chatId),
          configuredSourceChatIdHash: sha256(this.config.sourceChatId),
          messageKeyHash: sha256(message.messageKey)
        },
        "message ignored because it is not from configured source group"
      );
      return { inboundId: null };
    }
    if (!message.originalText.trim()) {
      this.logger.info(
        { messageKeyHash: sha256(message.messageKey) },
        "source message ignored because text is empty"
      );
      return { inboundId: null };
    }

    const parsed = parseCandidate(
      {
        messageKey: message.messageKey,
        originalText: message.originalText,
        sourceTimestampUtc: message.sourceTimestampUtc,
        isForwarded: message.isForwarded,
        ...(message.quoted ? { quoted: message.quoted } : {})
      },
      this.config.households.map((household) => household.home.prefix)
    );
    const households = this.config.households.filter((household) =>
      areasApplyToHome(parsed.areas, household.home)
    );
    const externalKey = sha256(message.messageKey);
    const revisionKey = sha256(message.revisionKey);
    const starts = parsed.occurrences
      .map((occurrence) => occurrence.startUtc)
      .filter((value): value is string => value !== null);
    const likelyDuplicate = this.repository.findLikelyDuplicate(
      parsed.normalizedText,
      starts,
      message.sourceTimestampUtc
    );
    const revisionOf = message.isEdited
      ? this.repository.findInboundByExternalKey(externalKey)
      : null;
    this.logger.info(
      {
        messageKeyHash: externalKey,
        parsedStatus: parsed.status,
        matchingHouseholds: households.length,
        eventKind: parsed.eventKind,
        occurrenceCount: parsed.occurrences.length,
        ambiguityReasons: parsed.ambiguityReasons
      },
      "source message parsed"
    );

    return this.repository.transaction(() => {
      const inboundId = this.repository.insertInbound({
        externalMessageKey: externalKey,
        externalRevisionKey: revisionKey,
        sourceTimestamp: message.sourceTimestampUtc,
        senderHash: sha256(message.senderId),
        originalText: message.originalText,
        isEdited: message.isEdited,
        isForwarded: message.isForwarded,
        ...(message.quoted ? { quotedMessageKey: sha256(message.quoted.messageKey) } : {}),
        parsed,
        processingStatus: likelyDuplicate ? "duplicate" : parsed.status
      });
      if (!inboundId) {
        this.logger.info({ messageKeyHash: externalKey }, "source message already recorded");
        return { inboundId: null, parsed };
      }

      if (message.quoted) {
        const target = this.repository.findInboundByExternalKey(sha256(message.quoted.messageKey));
        this.repository.addRelation(
          inboundId,
          "reply_to",
          target?.id,
          sha256(message.quoted.messageKey)
        );
      }
      if (message.isEdited) {
        if (revisionOf && revisionOf.id !== inboundId) {
          this.repository.addRelation(inboundId, "edit_of", revisionOf.id);
        }
      }
      if (likelyDuplicate) {
        this.repository.addRelation(inboundId, "duplicate_of", likelyDuplicate);
        this.repository.setState("source_checkpoint", externalKey);
        this.logger.info({ inboundId }, "source message recorded as duplicate");
        return { inboundId, parsed };
      }
      if (parsed.status === "low_confidence") {
        this.repository.insertReview(inboundId, parsed);
        this.logger.info({ inboundId }, "source message sent to review queue");
      } else if (parsed.status === "actionable" && households.length > 0) {
        for (const household of households) {
          this.applyActionable(household, inboundId, message, parsed, revisionOf?.id);
        }
      } else {
        this.logger.info(
          { inboundId, parsedStatus: parsed.status, matchingHouseholds: households.length },
          "source message recorded without delivery"
        );
      }
      this.repository.setState("source_checkpoint", externalKey);
      return { inboundId, parsed };
    });
  }

  recordDeletion(messageKey: string, chatId: string): void {
    if (chatId !== this.config.sourceChatId) return;
    this.repository.database
      .prepare("UPDATE inbound_messages SET is_deleted = 1 WHERE external_message_key = ?")
      .run(sha256(messageKey));
  }

  private applyActionable(
    household: Household,
    inboundId: string,
    message: IncomingMessage,
    parsed: ParsedMessage,
    revisionOfInboundId?: string
  ): void {
    const now = this.clock.now();
    const householdId = homeId(household.home);
    const eventKind = parsed.eventKind ?? "new";
    const correlated =
      eventKind === "new" && !revisionOfInboundId
        ? []
        : this.correlate(householdId, message, parsed, revisionOfInboundId);
    if (correlated.length > 0) {
      this.repository.supersedeSchedules(
        correlated.map((schedule) => schedule.id),
        eventKind === "cancellation" ? "cancelled" : "superseded"
      );
      correlated.forEach((schedule) =>
        this.repository.addRelation(inboundId, "correction_of", schedule.inboundMessageId)
      );
    }

    const updateKind =
      eventKind === "cancellation"
        ? "cancellation"
        : eventKind === "new"
          ? "family_update"
          : "correction";
    const updateBody = formatFamilyUpdate(household.home, parsed, message.originalText, now);
    this.repository.createDelivery({
      kind: updateKind,
      householdId,
      familyChatId: household.familyChatId,
      inboundMessageId: inboundId,
      idempotencyKey: `update:${householdId}:${sha256(message.messageKey)}:${sha256(message.revisionKey)}`,
      renderedBody: updateBody,
      eligibleAt: now.toISOString(),
      firstAttemptDeadline: new Date(now.getTime() + 60 * 60_000).toISOString(),
      retryExpiresAt: new Date(now.getTime() + 60 * 60_000).toISOString()
    });
    this.logger.info(
      { inboundId, householdId, kind: updateKind },
      "family update delivery created"
    );

    if (eventKind === "cancellation") return;
    for (const occurrence of parsed.occurrences) {
      this.createScheduleAndReminder(
        household,
        inboundId,
        eventKind,
        parsed,
        occurrence,
        message.originalText
      );
    }
  }

  private createScheduleAndReminder(
    household: Household,
    inboundId: string,
    eventKind: "new" | "correction" | "delay",
    parsed: ParsedMessage,
    occurrence: ParsedOccurrence,
    originalText: string
  ): void {
    const householdId = homeId(household.home);
    const start = occurrence.startUtc ? new Date(occurrence.startUtc) : null;
    const exactFuture = start && start.getTime() > this.clock.now().getTime();
    const scheduleId = this.repository.insertSchedule(
      householdId,
      inboundId,
      eventKind,
      parsed,
      occurrence,
      exactFuture ? "active" : occurrence.startUtc ? "expired" : "active"
    );
    if (!exactFuture || !occurrence.startUtc) return;

    this.repository.createDelivery({
      kind: "reminder",
      householdId,
      familyChatId: household.familyChatId,
      inboundMessageId: inboundId,
      scheduleId,
      idempotencyKey: `reminder:${scheduleId}`,
      renderedBody: formatReminder(household.home, occurrence, originalText),
      eligibleAt: occurrence.startUtc,
      firstAttemptDeadline: new Date(start.getTime() + 60_000).toISOString(),
      retryExpiresAt: new Date(start.getTime() + 5 * 60_000).toISOString()
    });
    this.logger.info(
      { inboundId, householdId, scheduleId, eligibleAt: occurrence.startUtc },
      "reminder delivery created"
    );
  }

  private correlate(
    householdId: string,
    message: IncomingMessage,
    parsed: ParsedMessage,
    revisionOfInboundId?: string
  ): ScheduleRecord[] {
    const active = this.repository.findActiveSchedules(householdId);
    if (revisionOfInboundId) {
      const revisionSchedules = active.filter(
        (schedule) => schedule.inboundMessageId === revisionOfInboundId
      );
      return revisionSchedules.length === 1 ? revisionSchedules : [];
    }
    if (message.quoted) {
      const quoted = this.repository.findInboundByExternalKey(sha256(message.quoted.messageKey));
      if (quoted) {
        const quotedSchedules = active.filter(
          (schedule) => schedule.inboundMessageId === quoted.id
        );
        return quotedSchedules.length === 1 ? quotedSchedules : [];
      }
    }

    const exactStarts = new Set(
      parsed.occurrences
        .map((occurrence) => occurrence.startUtc)
        .filter((value): value is string => value !== null)
    );
    if (exactStarts.size === 0) return [];
    const matches = active.filter(
      (schedule) => schedule.utcStart && exactStarts.has(schedule.utcStart)
    );
    return matches.length === 1 ? matches : [];
  }
}
