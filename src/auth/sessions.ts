import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lte, ne, or } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { employees, sessions } from "../db/schema.ts";
import { employeeColumns, type Employee } from "../employees/employee.ts";

const TOKEN_BYTES = 32;
export const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

/** The employee and the stored hash that their password was verified against. */
type Credentials = Pick<typeof employees.$inferSelect, "id" | "passwordHash">;

/**
 * Creates a session and returns its token, which is not stored anywhere. In the
 * same transaction it deletes the session that the client had before, whoever
 * it belongs to, and all expired sessions. If the employee is not active
 * anymore, or `passwordHash` is not their current one, it changes nothing and
 * returns `undefined`.
 */
export function createSession(
  db: Database,
  { id: employeeId, passwordHash }: Credentials,
  previousToken: string | undefined,
): string | undefined {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const now = Date.now();
  // Immediate, so that no other process can write between the check and the
  // insert.
  return db.transaction(
    (tx) => {
      const employee = tx
        .select({
          isActive: employees.isActive,
          passwordHash: employees.passwordHash,
        })
        .from(employees)
        .where(eq(employees.id, employeeId))
        .get();
      if (!employee?.isActive || employee.passwordHash !== passwordHash) {
        return undefined;
      }

      tx.delete(sessions)
        .where(
          or(
            lte(sessions.expiresAt, new Date(now)),
            previousToken === undefined
              ? undefined
              : eq(sessions.tokenHash, hashToken(previousToken)),
          ),
        )
        .run();
      tx.insert(sessions)
        .values({
          tokenHash: hashToken(token),
          employeeId,
          expiresAt: new Date(now + SESSION_DURATION_MS),
        })
        .run();
      return token;
    },
    { behavior: "immediate" },
  );
}

/** Returns the employee if the session has not expired and they are active. */
export function findSessionEmployee(
  db: Pick<Database, "select">,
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

export function deleteSession(db: Database, token: string): void {
  db.delete(sessions)
    .where(eq(sessions.tokenHash, hashToken(token)))
    .run();
}

/** Ends every session of the employee. */
export function deleteEmployeeSessions(
  tx: Pick<Database, "delete">,
  employeeId: number,
): void {
  tx.delete(sessions).where(eq(sessions.employeeId, employeeId)).run();
}

/** Ends every session of the employee except the one with `currentToken`. */
export function deleteOtherSessions(
  tx: Pick<Database, "delete">,
  employeeId: number,
  currentToken: string,
): void {
  tx.delete(sessions)
    .where(
      and(
        eq(sessions.employeeId, employeeId),
        ne(sessions.tokenHash, hashToken(currentToken)),
      ),
    )
    .run();
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
