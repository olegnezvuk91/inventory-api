import { SqliteError } from "better-sqlite3";

/** Whether a write failed because a value in a unique column is taken. */
export function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof SqliteError && error.code === "SQLITE_CONSTRAINT_UNIQUE"
  );
}
