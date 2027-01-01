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
    if (!employee) {
      throw new HttpError(401, "UNAUTHENTICATED", "Authentication is required");
    }

    res.locals.employee = employee;
    next();
  };
}

/** The logged-in employee. Use it only behind `requireSession`. */
export function getCurrentEmployee(res: Response): Employee {
  return res.locals.employee as Employee;
}
