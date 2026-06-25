export const PARSER_VERSION = "1.0.0";

export type EventKind = "new" | "correction" | "delay" | "cancellation";
export type ParseStatus = "actionable" | "irrelevant" | "low_confidence";
export type Precision = "exact" | "window" | "ambiguous";
export type ScheduleState = "active" | "superseded" | "cancelled" | "completed" | "expired";
export type DeliveryKind = "family_update" | "reminder" | "correction" | "cancellation" | "test";
export type DeliveryState =
  | "pending"
  | "claimed"
  | "sent"
  | "failed"
  | "missed"
  | "cancelled"
  | "unknown";

export interface AreaSelector {
  prefix: string;
  start: number;
  end: number;
  sourceText: string;
}

export interface ParsedOccurrence {
  sourceExpression: string;
  localDate: string | null;
  localStartTime: string | null;
  localEndTime: string | null;
  timezone: "Asia/Karachi";
  startUtc: string | null;
  endUtc: string | null;
  precision: Precision;
  confidence: number;
  ambiguityReasons: string[];
}

export interface ParsedMessage {
  status: ParseStatus;
  eventKind?: EventKind;
  areas: AreaSelector[];
  appliesToHome: boolean | "unknown";
  occurrences: ParsedOccurrence[];
  ambiguityReasons: string[];
  normalizedText: string;
  parserVersion: string;
}

export interface CandidateInput {
  messageKey: string;
  originalText: string;
  sourceTimestampUtc: string;
  isForwarded: boolean;
  quoted?: {
    messageKey: string;
    originalText: string;
    parsedContext?: ParsedMessage;
  };
}

export interface IncomingMessage {
  messageKey: string;
  revisionKey: string;
  chatId: string;
  senderId: string;
  sourceTimestampUtc: string;
  originalText: string;
  isForwarded: boolean;
  isEdited: boolean;
  quoted?: {
    messageKey: string;
    originalText: string;
  };
}

export interface OutgoingMessage {
  deliveryId: string;
  destinationChatId: string;
  body: string;
}

export interface GroupInfo {
  id: string;
  name: string;
}

export type ConnectionState =
  | "starting"
  | "qr_required"
  | "connecting"
  | "ready"
  | "disconnected"
  | "auth_failed";
