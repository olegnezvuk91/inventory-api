import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { employees, sessions } from "../db/schema.ts";
import { employeeColumns, type Employee } from "../employees/employee.ts";

const TOKEN_BYTES = 32;
export const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

/** Creates a session and returns its token, which is not stored anywhere. */
export function createSession(db: Database, employeeId: number): string {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  db.insert(sessions)
    .values({
      tokenHash: hashToken(token),
      employeeId,
      expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
    })
    .run();
  return token;
}

/** Returns the employee if the session has not expired and they are active. */
export function findSessionEmployee(
  db: Database,
  token: string,
): Employee | undefined {
  return db
    .select(employeeColumns)
    .from(sessions)
    .innerJoin(employees, eq(sessions.employeeId, employees.id))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        gt(sessions.expiresAt, new Date()),
        eq(employees.isActive, true),
      ),
    )
    .get();
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
