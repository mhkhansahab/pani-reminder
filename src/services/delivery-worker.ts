import type { Logger } from "pino";
import type { AppPaths } from "../config/paths";
import { findHousehold, loadConfig } from "../config/config";
import type { Clock } from "../core/clock";
import type { Repository, DeliveryRecord } from "../db/repository";
import type { WhatsAppAdapter } from "../whatsapp/adapter";

export class DeliveryWorker {
  constructor(
    private readonly repository: Repository,
    private readonly adapter: WhatsAppAdapter,
    private readonly paths: AppPaths,
    private readonly clock: Clock,
    private readonly logger: Logger,
    private readonly random: () => number = Math.random
  ) {}

  async tick(): Promise<boolean> {
    this.repository.recoverStaleClaims();
    this.repository.markLateFirstAttemptsMissed();
    const config = loadConfig(this.paths);
    if (!config.deliveryEnabled || !this.adapter.isReady()) return false;

    const delivery = this.repository.claimDueDelivery();
    if (!delivery) return false;
    const household = findHousehold(config, delivery.householdId);
    if (
      !household?.successfulTestAt ||
      delivery.familyChatId !== household.familyChatId ||
      !this.repository.isScheduleActive(delivery.scheduleId)
    ) {
      this.repository.cancelClaim(delivery);
      return true;
    }

    const now = this.clock.now();
    if (
      delivery.kind === "reminder" &&
      delivery.attemptCount === 0 &&
      now.toISOString() > delivery.firstAttemptDeadline
    ) {
      this.repository.cancelClaim(delivery);
      return true;
    }

    await this.send(delivery);
    return true;
  }

  private async send(delivery: DeliveryRecord): Promise<void> {
    const attemptId = this.repository.beginAttempt(delivery);
    try {
      await this.adapter.sendMessage(delivery.familyChatId, delivery.renderedBody);
      this.repository.completeAttempt(attemptId, "sent");
      this.repository.markDeliverySent(delivery);
      this.logger.info({ deliveryId: delivery.id, kind: delivery.kind }, "delivery sent");
    } catch (error) {
      const failure = classifyFailure(error);
      this.repository.completeAttempt(
        attemptId,
        "failed",
        failure.code,
        failure.transient ? "transient" : "permanent"
      );
      const delay = retryDelay(delivery.attemptCount + 1, this.random);
      const retryAt = new Date(this.clock.now().getTime() + delay).toISOString();
      this.repository.markDeliveryFailure(delivery, failure.code, failure.transient, retryAt);
      this.logger.warn(
        { deliveryId: delivery.id, code: failure.code, transient: failure.transient },
        "delivery failed"
      );
    }
  }
}

function classifyFailure(error: unknown): { code: string; transient: boolean } {
  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  if (
    message.includes("invalid_destination") ||
    message.includes("not found") ||
    message.includes("not authorized") ||
    message.includes("rejected")
  ) {
    return { code: "permanent_destination_or_auth", transient: false };
  }
  if (message.includes("auth")) return { code: "authentication_failed", transient: false };
  return { code: "transport_failure", transient: true };
}

function retryDelay(attemptNumber: number, random: () => number): number {
  const base = attemptNumber <= 1 ? 5_000 : 20_000;
  const jitter = 0.8 + random() * 0.4;
  return Math.round(base * jitter);
}
