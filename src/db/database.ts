import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import type { AppPaths } from "../config/paths";
import { secureFile } from "../config/paths";

export type SqliteDatabase = Database.Database;

export function openDatabase(paths: AppPaths): SqliteDatabase {
  const database = new Database(paths.databaseFile);
  database.pragma("foreign_keys = ON");
  database.pragma("journal_mode = WAL");
  database.pragma("busy_timeout = 5000");
  runMigrations(database);
  secureFile(paths.databaseFile);
  secureFile(`${paths.databaseFile}-wal`);
  secureFile(`${paths.databaseFile}-shm`);
  return database;
}

export function runMigrations(
  database: SqliteDatabase,
  directory = join(process.cwd(), "migrations")
): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      filename TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )
  `);

  const applied = new Set(
    database
      .prepare("SELECT version FROM schema_migrations")
      .all()
      .map((row) => (row as { version: number }).version)
  );

  const migrations = readdirSync(directory)
    .filter((file) => /^\d+_.+\.sql$/.test(file))
    .sort();

  for (const filename of migrations) {
    const version = Number.parseInt(filename.split("_")[0] ?? "", 10);
    if (applied.has(version)) continue;

    const sql = readFileSync(join(directory, filename), "utf8");
    database.transaction(() => {
      database.exec(sql);
      database
        .prepare("INSERT INTO schema_migrations(version, filename, applied_at) VALUES (?, ?, ?)")
        .run(version, filename, new Date().toISOString());
    })();
  }
}

export function integrityCheck(database: SqliteDatabase): string[] {
  const rows = database.pragma("integrity_check") as Array<Record<string, unknown>>;
  return rows.map((row) => String(row.integrity_check));
}
