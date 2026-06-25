import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { z } from "zod";
import type { AppPaths } from "./paths";
import { secureFile } from "./paths";

const configSchema = z
  .object({
    sourceChatId: z.string().trim().min(1),
    familyChatId: z.string().trim().min(1),
    home: z
      .object({
        prefix: z.literal("A"),
        number: z.literal(224)
      })
      .default({ prefix: "A", number: 224 }),
    timezone: z.literal("Asia/Karachi").default("Asia/Karachi"),
    deliveryEnabled: z.boolean().default(false),
    successfulTestAt: z.string().datetime().optional()
  })
  .refine((value) => value.sourceChatId !== value.familyChatId, {
    message: "Source and family chat IDs must be different"
  });

export type AppConfig = z.infer<typeof configSchema>;

export function parseConfig(value: unknown): AppConfig {
  return configSchema.parse(value);
}

export function loadConfig(paths: AppPaths): AppConfig {
  if (!existsSync(paths.configFile)) {
    throw new Error(`Configuration not found: ${paths.configFile}`);
  }
  secureFile(paths.configFile);
  return parseConfig(JSON.parse(readFileSync(paths.configFile, "utf8")));
}

export function writeConfig(paths: AppPaths, config: AppConfig): void {
  const validated = parseConfig(config);
  const temporary = `${paths.configFile}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(validated, null, 2)}\n`, { mode: 0o600 });
  renameSync(temporary, paths.configFile);
  secureFile(paths.configFile);
}
