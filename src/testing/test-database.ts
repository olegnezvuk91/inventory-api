import { afterAll, onTestFinished } from "vitest";
import { closeDatabase, openDatabase, type Database } from "../db/database.ts";
import { applyMigrations } from "../db/migrations.ts";

/**
 * Opens a migrated in-memory database for the calling test file and closes it
 * after the file's tests finish. It never touches the working database file.
 */
export function useTestDatabase(): Database {
  const db = openDatabase(":memory:");
  afterAll(() => {
    closeDatabase(db);
  });
  applyMigrations(db);
  return db;
}

/**
 * Opens a migrated in-memory database for the calling test only and closes it
 * when that test finishes. Call it inside a test or a `beforeEach` hook.
 */
export function createTestDatabase(): Database {
  const db = openDatabase(":memory:");
  onTestFinished(() => {
    closeDatabase(db);
  });
  applyMigrations(db);
  return db;
}
