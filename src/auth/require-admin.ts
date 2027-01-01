import type { RequestHandler } from "express";
import type { Database } from "../db/database.ts";
import type { Employee } from "../employees/employee.ts";
import { HttpError } from "../http/errors.ts";
import { getCurrentEmployee, unauthenticated } from "./require-session.ts";
import { findSessionEmployee } from "./sessions.ts";

/** Rejects every employee who is not an admin. Needs `requireSession`. */
export const requireAdmin: RequestHandler = (_req, res, next) => {
  checkIsAdmin(getCurrentEmployee(res));
  next();
};

/**
 * Reads the session, the status and the role again. Call it in the transaction
 * that writes: they can change after `requireAdmin`, for example during hashing
 * or while the body arrives. Returns the current admin.
 */
export function recheckAdmin(
  tx: Pick<Database, "select">,
  sessionToken: string,
): Employee {
  const employee = findSessionEmployee(tx, sessionToken);
  if (!employee) throw unauthenticated();
  checkIsAdmin(employee);
  return employee;
}

function checkIsAdmin(employee: Employee): void {
  if (employee.role !== "admin") {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Your role does not allow this action",
    );
  }
}
