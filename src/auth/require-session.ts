import type { RequestHandler, Response } from "express";
import type { Database } from "../db/database.ts";
import type { Employee } from "../employees/employee.ts";
import { HttpError } from "../http/errors.ts";
import { readSessionCookie } from "./session-cookie.ts";
import { findSessionEmployee } from "./sessions.ts";

/**
 * Rejects every request without a valid session, except requests that match a
 * public endpoint exactly. An endpoint is written as "GET /path".
 */
export function requireSession(
  db: Database,
  publicEndpoints: ReadonlySet<string>,
): RequestHandler {
  return (req, res, next) => {
    if (publicEndpoints.has(`${req.method} ${req.path}`)) {
      next();
      return;
    }

    const token = readSessionCookie(req);
    const employee =
      token === undefined ? undefined : findSessionEmployee(db, token);
    if (token === undefined || !employee) {
      throw unauthenticated();
    }

    res.locals.employee = employee;
    res.locals.sessionToken = token;
    next();
  };
}

export function unauthenticated(): HttpError {
  return new HttpError(401, "UNAUTHENTICATED", "Authentication is required");
}

/**
 * Reads the session and the status again. Call it in the transaction that
 * writes: they can change while the body arrives. Returns the current employee.
 */
export function recheckSession(
  tx: Pick<Database, "select">,
  sessionToken: string,
): Employee {
  const employee = findSessionEmployee(tx, sessionToken);
  if (!employee) throw unauthenticated();
  return employee;
}

/** The logged-in employee. Use it only behind `requireSession`. */
export function getCurrentEmployee(res: Response): Employee {
  return res.locals.employee as Employee;
}

/** The token of the current session. Use it only behind `requireSession`. */
export function getCurrentSessionToken(res: Response): string {
  return res.locals.sessionToken as string;
}
