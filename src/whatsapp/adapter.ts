import type { ConnectionState, GroupInfo, IncomingMessage } from "../domain/types";

export type MessageHandler = (message: IncomingMessage) => Promise<void>;
export type DeleteHandler = (messageKey: string, chatId: string) => Promise<void>;
export type StateHandler = (state: ConnectionState) => Promise<void>;

export interface WhatsAppAdapter {
  initialize(): Promise<void>;
  destroy(): Promise<void>;
  isReady(): boolean;
  listGroups(): Promise<GroupInfo[]>;
  sendMessage(chatId: string, body: string): Promise<{ messageId: string }>;
  getLatestMessageKey(chatId: string): Promise<string | null>;
  getMessagesAfter(chatId: string, checkpoint: string): Promise<IncomingMessage[]>;
  onMessage(handler: MessageHandler): void;
  onEdit(handler: MessageHandler): void;
  onDelete(handler: DeleteHandler): void;
  onState(handler: StateHandler): void;
}
