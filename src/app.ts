import type { Logger } from "pino";
import type { AppConfig } from "./config/config";
import type { AppPaths } from "./config/paths";
import type { Clock } from "./core/clock";
import { sha256 } from "./core/hash";
import type { ConnectionState } from "./domain/types";
import type { DesktopNotifier } from "./notifications/notifier";
import type { Repository } from "./db/repository";
import { DeliveryWorker } from "./services/delivery-worker";
import { IngestionService } from "./services/ingestion-service";
import { MaintenanceWorker } from "./services/maintenance-worker";
import type { WhatsAppAdapter } from "./whatsapp/adapter";

export class Application {
  private readonly ingestion: IngestionService;
  private readonly delivery: DeliveryWorker;
  private readonly maintenance: MaintenanceWorker;
  private deliveryTimer: NodeJS.Timeout | null = null;
  private stopping = false;
  private ingestionEnabled = false;

  constructor(
    private readonly repository: Repository,
    private readonly config: AppConfig,
    private readonly paths: AppPaths,
    private readonly adapter: WhatsAppAdapter,
    private readonly notifier: DesktopNotifier,
    private readonly clock: Clock,
    private readonly logger: Logger
  ) {
    this.ingestion = new IngestionService(repository, config, clock, logger);
    this.delivery = new DeliveryWorker(repository, adapter, paths, clock, logger);
    this.maintenance = new MaintenanceWorker(repository, clock);
  }

  async start(): Promise<void> {
    this.adapter.onMessage(async (message) => {
      if (!this.stopping && this.ingestionEnabled && this.adapter.isReady()) {
        this.ingestion.process(message);
      }
    });
    this.adapter.onEdit(async (message) => {
      if (!this.stopping && this.ingestionEnabled && this.adapter.isReady()) {
        this.ingestion.process(message);
      }
    });
    this.adapter.onDelete(async (messageKey, chatId) => {
      if (!this.stopping && this.adapter.isReady())
        this.ingestion.recordDeletion(messageKey, chatId);
    });
    this.adapter.onState(async (state) => this.handleState(state));

    this.maintenance.start();
    this.deliveryTimer = setInterval(() => {
      void this.delivery.tick().catch((error: unknown) => {
        this.logger.error({ error: String(error) }, "delivery worker tick failed");
      });
    }, 1000);
    await this.adapter.initialize();
  }

  async stop(): Promise<void> {
    this.stopping = true;
    if (this.deliveryTimer) clearInterval(this.deliveryTimer);
    this.deliveryTimer = null;
    this.maintenance.stop();
    await this.adapter.destroy();
    this.repository.database.close();
  }

  private async handleState(state: ConnectionState): Promise<void> {
    this.repository.setState("connection_state", state);
    this.repository.setState("connection_state_changed_at", this.clock.now().toISOString());
    this.logger.info({ state }, "WhatsApp connection state changed");
    if (state === "ready") {
      this.ingestionEnabled = false;
      this.repository.setState("last_ready_at", this.clock.now().toISOString());
      try {
        await this.initializeCheckpoint();
        this.ingestionEnabled = true;
      } catch (error) {
        this.repository.setState("connection_state", "checkpoint_required");
        this.logger.error({ error: String(error) }, "source checkpoint requires operator action");
      }
      return;
    }
    this.ingestionEnabled = false;
    if (state === "qr_required" || state === "auth_failed" || state === "disconnected") {
      this.notifier.connectionProblem(state);
    }
  }

  private async initializeCheckpoint(): Promise<void> {
    const activated = this.repository.getState("first_activation_completed") === "true";
    const checkpoint = this.repository.getState("source_checkpoint");
    if (!activated) {
      const latest = await this.adapter.getLatestMessageKey(this.config.sourceChatId);
      this.repository.transaction(() => {
        this.repository.setState("source_checkpoint", latest ? sha256(latest) : "empty");
        this.repository.setState("first_activation_completed", "true");
      });
      this.logger.info("initial source checkpoint established");
      return;
    }
    if (!checkpoint) {
      throw new Error("Source checkpoint is missing after activation; run checkpoint reset");
    }
    if (checkpoint === "empty") return;
    const recovered = await this.adapter.getMessagesAfter(this.config.sourceChatId, checkpoint);
    for (const message of recovered) this.ingestion.process(message);
  }
}
