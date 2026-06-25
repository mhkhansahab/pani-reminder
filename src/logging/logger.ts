import pino, { type Logger } from "pino";
import type { AppPaths } from "../config/paths";

const REDACT_PATHS = [
  "message.body",
  "originalText",
  "normalizedText",
  "senderId",
  "chatId",
  "sourceChatId",
  "familyChatId",
  "qr",
  "session"
];

export function createLogger(paths: AppPaths): Logger {
  const stream = pino.transport({
    target: "pino-roll",
    options: {
      file: paths.logFile,
      frequency: "daily",
      size: "10m",
      mkdir: true,
      limit: { count: 7 }
    }
  });

  return pino(
    {
      level: process.env.LOG_LEVEL ?? "info",
      redact: { paths: REDACT_PATHS, censor: "[REDACTED]" },
      base: null
    },
    stream
  );
}
