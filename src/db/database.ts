import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import BetterSqlite3 from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";

export type Database = ReturnType<typeof openDatabase>;

const IN_MEMORY_PATH = ":memory:";

/** Opens a SQLite connection. Pass ":memory:" for an in-memory database. */
export function openDatabase(path: string) {
  const isFile = path !== IN_MEMORY_PATH;
  if (isFile) mkdirSync(dirname(path), { recursive: true });

  const client = new BetterSqlite3(path);
  try {
    // In-memory databases do not support WAL.
    if (isFile) client.pragma("journal_mode = WAL");
    enableForeignKeys(client);
  } catch (error) {
    client.close();
    throw error;
  }

  return drizzle({ client });
}

export function closeDatabase(db: Database): void {
  db.$client.close();
}

// SQLite ignores an unsupported foreign_keys pragma without an error, so read
// the value back.
function enableForeignKeys(client: BetterSqlite3.Database): void {
  client.pragma("foreign_keys = ON");
  if (client.pragma("foreign_keys", { simple: true }) !== 1) {
    throw new Error("SQLite foreign key enforcement could not be enabled");
  }
}
