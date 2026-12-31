import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { homeId, homeLabel, parseHome, type Home } from "../domain/home";
import type { AppPaths } from "./paths";
import { secureFile } from "./paths";

/**
 * One message is sent per second and a reminder is missed after 60 seconds, so this
 * leaves room for every household to be reminded of the same announcement.
 */
export const MAX_HOUSEHOLDS = 30;

const householdSchema = z.object({
  home: z.object({
    prefix: z.string().regex(/^[A-Z]$/),
    number: z.number().int().min(1).max(9999)
  }),
  familyChatId: z.string().trim().min(1),
  successfulTestAt: z.string().datetime().optional()
});

const configSchema = z
  .object({
    sourceChatId: z.string().trim().min(1),
    households: z.array(householdSchema).max(MAX_HOUSEHOLDS).default([]),
    timezone: z.literal("Asia/Karachi").default("Asia/Karachi"),
    deliveryEnabled: z.boolean().default(false)
  })
  .superRefine((value, context) => {
    const seen = new Set<string>();
    for (const household of value.households) {
      const id = homeId(household.home);
      if (seen.has(id)) {
        context.addIssue({
          code: "custom",
          message: `Home ${homeLabel(household.home)} is configured more than once`
        });
      }
      seen.add(id);
      if (household.familyChatId === value.sourceChatId) {
        context.addIssue({
          code: "custom",
          message: "Source and family chat IDs must be different"
        });
      }
    }
  });

export type AppConfig = z.infer<typeof configSchema>;
export type Household = AppConfig["households"][number];

/** Converts the original single-household file, which only ever supported A 224. */
function upgradeLegacyConfig(value: unknown): unknown {
  if (typeof value !== "object" || value === null || !("familyChatId" in value)) return value;
  if ("households" in value) return value;
  const { familyChatId, home, successfulTestAt, ...rest } = value as Record<string, unknown>;
  return {
    ...rest,
    households: [
      {
        home: home ?? { prefix: "A", number: 224 },
        familyChatId,
        ...(successfulTestAt === undefined ? {} : { successfulTestAt })
      }
    ]
  };
}

export function parseConfig(value: unknown): AppConfig {
  return configSchema.parse(upgradeLegacyConfig(value));
}

export function findHousehold(config: AppConfig, id: string): Household | undefined {
  return config.households.find((household) => homeId(household.home) === id);
}

/** Picks the named household, or the only one when no home is named. */
export function selectHousehold(config: AppConfig, homeText?: string): Household {
  if (homeText !== undefined) {
    const home = parseHome(homeText);
    const household = findHousehold(config, homeId(home));
    if (!household) throw new Error(`Home ${homeLabel(home)} is not configured`);
    return household;
  }
  const [only, ...others] = config.households;
  if (!only) throw new Error("No household is configured. Run `household add` first");
  if (others.length > 0) throw new Error("Several homes are configured; choose one with --home");
  return only;
}

/** Adds a household, or moves an existing one to a new group and requires a new test. */
export function upsertHousehold(config: AppConfig, home: Home, familyChatId: string): AppConfig {
  const id = homeId(home);
  const existing = findHousehold(config, id);
  if (existing?.familyChatId === familyChatId) return config;
  const households = existing
    ? config.households.map((household) =>
        household === existing ? { home, familyChatId } : household
      )
    : [...config.households, { home, familyChatId }];
  return parseConfig({ ...config, households });
}

export function removeHousehold(config: AppConfig, home: Home): AppConfig {
  const existing = findHousehold(config, homeId(home));
  if (!existing) throw new Error(`Home ${homeLabel(home)} is not configured`);
  return {
    ...config,
    households: config.households.filter((household) => household !== existing)
  };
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
