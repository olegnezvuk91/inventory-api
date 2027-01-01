import { resolve } from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import type { Database } from "./database.ts";

const migrationsFolder = resolve(import.meta.dirname, "../../drizzle");

export function applyMigrations(db: Database): void {
  migrate(db, { migrationsFolder });
}
