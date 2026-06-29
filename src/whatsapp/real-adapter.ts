import { Client, LocalAuth, MessageAck, MessageTypes, type Message } from "whatsapp-web.js";
import qrcode from "qrcode-terminal";
import type { Logger } from "pino";
import { sha256 } from "../core/hash";
import type { ConnectionState, GroupInfo, IncomingMessage } from "../domain/types";
import type { DeleteHandler, MessageHandler, StateHandler, WhatsAppAdapter } from "./adapter";

export interface RealAdapterOptions {
  sessionDir: string;
  showQr: boolean;
  logger: Logger;
  client?: Client;
}

export class RealWhatsAppAdapter implements WhatsAppAdapter {
  private readonly client: Client;
  private ready = false;
  private authFailed = false;
  private shuttingDown = false;
  private reconnectAttempt = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private messageHandlers: MessageHandler[] = [];
  private editHandlers: MessageHandler[] = [];
  private deleteHandlers: DeleteHandler[] = [];
  private stateHandlers: StateHandler[] = [];

  constructor(private readonly options: RealAdapterOptions) {
    this.client =
      options.client ??
      new Client({
        authStrategy: new LocalAuth({ dataPath: options.sessionDir }),
        puppeteer: {
          headless: true,
          args: ["--no-sandbox", "--disable-setuid-sandbox"]
        }
      });
    this.bindEvents();
  }

  async initialize(): Promise<void> {
    this.shuttingDown = false;
    await this.emitState("starting");
    await this.client.initialize();
  }

  async destroy(): Promise<void> {
    this.shuttingDown = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.ready = false;
    this.client.pupPage?.removeAllListeners("framenavigated");
    await this.client.destroy();
  }

  isReady(): boolean {
    return this.ready;
  }

  async listGroups(): Promise<GroupInfo[]> {
    const chats = await this.client.getChats();
    return chats
      .filter((chat) => chat.isGroup)
      .map((chat) => ({ id: chat.id._serialized, name: chat.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async sendMessage(chatId: string, body: string): Promise<{ messageId: string }> {
    if (!this.ready) throw new Error("not_ready");
    const chat = await this.client.getChatById(chatId);
    if (!chat.isGroup) throw new Error("invalid_destination");
    const message = await this.client.sendMessage(chatId, body, { sendSeen: false });
    if (message.to !== chatId) throw new Error("destination_mismatch");
    await waitForServerAcknowledgement(message);
    return { messageId: message.id._serialized };
  }

  async getLatestMessageKey(chatId: string): Promise<string | null> {
    const chat = await this.client.getChatById(chatId);
    const messages = await chat.fetchMessages({ limit: 1 });
    return messages.at(-1)?.id._serialized ?? null;
  }

  async getMessagesAfter(chatId: string, checkpoint: string): Promise<IncomingMessage[]> {
    const chat = await this.client.getChatById(chatId);
    const messages = await chat.fetchMessages({ limit: 100 });
    const candidates: IncomingMessage[] = [];
    let found = false;
    for (const message of messages) {
      if (sha256(message.id._serialized) === checkpoint) {
        found = true;
        continue;
      }
      if (found) {
        const mapped = await this.mapMessage(message, false);
        if (mapped) candidates.push(mapped);
      }
    }
    return candidates;
  }

  onMessage(handler: MessageHandler): void {
    this.messageHandlers.push(handler);
  }

  onEdit(handler: MessageHandler): void {
    this.editHandlers.push(handler);
  }

  onDelete(handler: DeleteHandler): void {
    this.deleteHandlers.push(handler);
  }

  onState(handler: StateHandler): void {
    this.stateHandlers.push(handler);
  }

  private bindEvents(): void {
    this.client.on("qr", (qr: string) => {
      this.ready = false;
      this.options.logger.warn("WhatsApp QR authentication required");
      void this.emitState("qr_required");
      if (this.options.showQr) qrcode.generate(qr, { small: true });
    });
    this.client.on("authenticated", () => {
      this.options.logger.info("WhatsApp authenticated; waiting for ready");
      void this.emitState("connecting");
    });
    this.client.on("ready", () => {
      this.ready = true;
      this.authFailed = false;
      this.reconnectAttempt = 0;
      this.options.logger.info("WhatsApp ready");
      void this.emitState("ready");
    });
    this.client.on("auth_failure", () => {
      this.ready = false;
      this.authFailed = true;
      this.options.logger.error("WhatsApp authentication failed");
      void this.emitState("auth_failed");
    });
    this.client.on("disconnected", (reason: string) => {
      this.ready = false;
      if (this.shuttingDown) return;
      this.options.logger.warn({ reason }, "WhatsApp disconnected");
      void this.emitState("disconnected");
      this.scheduleReconnect();
    });
    this.client.on("message", (message: Message) => {
      void this.dispatchMessage(message, this.messageHandlers, false);
    });
    this.client.on("message_edit", (message: Message, newBody) => {
      void this.dispatchMessage({ ...message, body: String(newBody) }, this.editHandlers, true);
    });
    this.client.on("message_revoke_everyone", (message: Message, revoked?: Message | null) => {
      const target = revoked ?? message;
      void Promise.all(
        this.deleteHandlers.map((handler) => handler(target.id._serialized, target.from))
      );
    });
  }

  private async dispatchMessage(
    message: Message,
    handlers: MessageHandler[],
    edited: boolean
  ): Promise<void> {
    this.options.logger.info(
      {
        chatIdHash: sha256(message.from),
        messageIdHash: sha256(message.id._serialized),
        fromMe: message.fromMe,
        type: message.type,
        hasText: Boolean(message.body.trim()),
        bodyLength: message.body.length,
        edited
      },
      "WhatsApp message event received"
    );
    const mapped = await this.mapMessage(message, edited);
    if (!mapped) {
      this.options.logger.info(
        {
          chatIdHash: sha256(message.from),
          messageIdHash: sha256(message.id._serialized),
          fromMe: message.fromMe,
          type: message.type,
          hasText: Boolean(message.body.trim())
        },
        "WhatsApp message event ignored before ingestion"
      );
      return;
    }
    await Promise.all(handlers.map((handler) => handler(mapped)));
  }

  private async mapMessage(message: Message, edited: boolean): Promise<IncomingMessage | null> {
    if (message.fromMe || message.type !== MessageTypes.TEXT || !message.body.trim()) return null;
    let quoted: IncomingMessage["quoted"];
    if (message.hasQuotedMsg) {
      try {
        const quotedMessage = await message.getQuotedMessage();
        quoted = {
          messageKey: quotedMessage.id._serialized,
          originalText: quotedMessage.body
        };
      } catch {
        this.options.logger.warn(
          { messageKey: sha256(message.id._serialized) },
          "quoted message unavailable"
        );
      }
    }
    return {
      messageKey: message.id._serialized,
      revisionKey: edited
        ? `${message.id._serialized}:${message.timestamp}:${sha256(message.body)}`
        : "original",
      chatId: message.from,
      senderId: message.author ?? message.from,
      sourceTimestampUtc: new Date(message.timestamp * 1000).toISOString(),
      originalText: message.body,
      isForwarded: message.isForwarded,
      isEdited: edited,
      ...(quoted ? { quoted } : {})
    };
  }

  private scheduleReconnect(): void {
    if (this.shuttingDown || this.authFailed || this.reconnectTimer) return;
    const sequence = [5, 15, 30, 60, 120, 300];
    const seconds = sequence[Math.min(this.reconnectAttempt, sequence.length - 1)] ?? 300;
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.shuttingDown) return;
      void this.client.initialize().catch((error: unknown) => {
        this.options.logger.warn({ error: String(error) }, "WhatsApp reconnect failed");
        this.scheduleReconnect();
      });
    }, seconds * 1000);
    this.reconnectTimer.unref();
  }

  private async emitState(state: ConnectionState): Promise<void> {
    await Promise.all(this.stateHandlers.map((handler) => handler(state)));
  }
}

interface AcknowledgedMessage {
  ack: MessageAck;
  reload(): Promise<AcknowledgedMessage>;
}

export async function waitForServerAcknowledgement(
  message: AcknowledgedMessage,
  options: {
    attempts?: number;
    delayMs?: number;
    sleep?: (milliseconds: number) => Promise<void>;
  } = {}
): Promise<void> {
  const attempts = options.attempts ?? 15;
  const delayMs = options.delayMs ?? 1000;
  const sleep =
    options.sleep ??
    ((milliseconds: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, milliseconds);
      }));

  let current = message;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (current.ack >= MessageAck.ACK_SERVER) return;
    if (current.ack === MessageAck.ACK_ERROR) {
      throw new Error("whatsapp_ack_error");
    }
    await sleep(delayMs);
    current = await current.reload();
  }
  throw new Error("whatsapp_ack_timeout");
}
