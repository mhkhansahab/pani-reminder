import type { ConnectionState, GroupInfo, IncomingMessage } from "../domain/types";
import type { DeleteHandler, MessageHandler, StateHandler, WhatsAppAdapter } from "./adapter";

export class FakeWhatsAppAdapter implements WhatsAppAdapter {
  readonly sent: Array<{ chatId: string; body: string }> = [];
  readonly history: IncomingMessage[] = [];
  readonly sendFailures: Error[] = [];
  private ready = false;
  private messageHandlers: MessageHandler[] = [];
  private editHandlers: MessageHandler[] = [];
  private deleteHandlers: DeleteHandler[] = [];
  private stateHandlers: StateHandler[] = [];

  constructor(readonly groups: GroupInfo[] = []) {}

  async initialize(): Promise<void> {
    this.ready = true;
    await this.emitState("ready");
  }

  async destroy(): Promise<void> {
    this.ready = false;
    await this.emitState("disconnected");
  }

  isReady(): boolean {
    return this.ready;
  }

  async listGroups(): Promise<GroupInfo[]> {
    return this.groups;
  }

  async sendMessage(chatId: string, body: string): Promise<{ messageId: string }> {
    if (!this.ready) throw new Error("not_ready");
    if (!this.groups.some((group) => group.id === chatId)) throw new Error("invalid_destination");
    const failure = this.sendFailures.shift();
    if (failure) throw failure;
    this.sent.push({ chatId, body });
    return { messageId: `fake-${this.sent.length}` };
  }

  async getLatestMessageKey(chatId: string): Promise<string | null> {
    return this.history.filter((message) => message.chatId === chatId).at(-1)?.messageKey ?? null;
  }

  async getMessagesAfter(chatId: string, checkpoint: string): Promise<IncomingMessage[]> {
    const matching = this.history.filter((message) => message.chatId === chatId);
    const index = matching.findIndex((message) => message.messageKey === checkpoint);
    return index < 0 ? [] : matching.slice(index + 1);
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

  async emitMessage(message: IncomingMessage): Promise<void> {
    this.history.push(message);
    await Promise.all(this.messageHandlers.map((handler) => handler(message)));
  }

  async emitEdit(message: IncomingMessage): Promise<void> {
    await Promise.all(this.editHandlers.map((handler) => handler(message)));
  }

  async emitDelete(messageKey: string, chatId: string): Promise<void> {
    await Promise.all(this.deleteHandlers.map((handler) => handler(messageKey, chatId)));
  }

  async emitState(state: ConnectionState): Promise<void> {
    this.ready = state === "ready";
    await Promise.all(this.stateHandlers.map((handler) => handler(state)));
  }
}
