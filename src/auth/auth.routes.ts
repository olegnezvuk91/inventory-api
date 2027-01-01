import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import type { AppDependencies } from "../app.ts";
import { employees } from "../db/schema.ts";
import {
  emailSchema,
  submittedPasswordSchema,
} from "../employees/employee-rules.ts";
import { toEmployeeResponse } from "../employees/employee.ts";
import { HttpError } from "../http/errors.ts";
import { jsonBody, validateBody } from "../http/json-body.ts";
import {
  getCurrentEmployee,
  getCurrentSessionToken,
} from "./require-session.ts";
import {
  clearSessionCookie,
  readSessionCookie,
  setSessionCookie,
} from "./session-cookie.ts";
import { createSession, deleteSession } from "./sessions.ts";

const loginSchema = z.object(
  { email: emailSchema, password: submittedPasswordSchema },
  "must be a JSON object",
);

export function createAuthRouter({
  db,
  config,
  passwordHasher,
}: AppDependencies): Router {
  const router = Router();

  router.post("/auth/login", jsonBody, async (req, res) => {
    const { email, password } = validateBody(loginSchema, req.body);
    const employee = db
      .select()
      .from(employees)
      .where(eq(employees.email, email))
      .get();

    const isPasswordCorrect = employee
      ? await passwordHasher.verify(password, employee.passwordHash)
      : await spendHashingTime(password);
    if (!employee?.isActive || !isPasswordCorrect) {
      throw new HttpError(
        401,
        "INVALID_CREDENTIALS",
        "Email or password is incorrect",
      );
    }

    const token = createSession(db, employee.id, readSessionCookie(req));
    setSessionCookie(res, token, config.cookieSecure);
    res.json(toEmployeeResponse(employee));
  });

  router.post("/auth/logout", (_req, res) => {
    deleteSession(db, getCurrentSessionToken(res));
    clearSessionCookie(res, config.cookieSecure);
    res.status(204).end();
  });

  router.get("/auth/me", (_req, res) => {
    res.json(toEmployeeResponse(getCurrentEmployee(res)));
  });

  return router;

  // Without this, a fast response would reveal that the email is unknown.
  async function spendHashingTime(password: string): Promise<false> {
    await passwordHasher.hash(password);
    return false;
  }
}
