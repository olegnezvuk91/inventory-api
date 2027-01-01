import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { useTestDatabase } from "../testing/test-database.ts";
import { closeDatabase, openDatabase, type Database } from "./database.ts";
import { applyMigrations } from "./migrations.ts";

describe("in-memory database", () => {
  const db = useTestDatabase();

  test("enforces foreign keys", () => {
    expect(db.get(sql`PRAGMA foreign_keys`)).toEqual({ foreign_keys: 1 });
  });
});

describe("file database", () => {
  let directory: string;
  let path: string;
  let db: Database | undefined;

  function open(): Database {
    db = openDatabase(path);
    return db;
  }

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "inventory-api-"));
    path = join(directory, "nested", "test.db");
  });

  afterEach(() => {
    if (db) closeDatabase(db);
    db = undefined;
    rmSync(directory, { recursive: true });
  });

  test("creates the missing parent folder", () => {
    open();

    expect(existsSync(path)).toBe(true);
  });

  test("uses WAL journal mode", () => {
    expect(open().get(sql`PRAGMA journal_mode`)).toEqual({
      journal_mode: "wal",
    });
  });

  test("enforces foreign keys on every connection", () => {
    closeDatabase(open());

    expect(open().get(sql`PRAGMA foreign_keys`)).toEqual({ foreign_keys: 1 });
  });

  test("applies the migrations without an error", () => {
    const fileDb = open();

    expect(() => {
      applyMigrations(fileDb);
    }).not.toThrow();
  });
});
