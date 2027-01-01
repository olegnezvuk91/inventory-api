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
  getAddressKey,
  limitFailures,
  limitRequests,
} from "../http/rate-limits.ts";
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

const MAX_LOGIN_REQUESTS = 100;
const MAX_FAILED_LOGINS = 10;
const TOO_MANY_LOGINS = "Too many login attempts, try again later";

export function createAuthRouter({
  db,
  config,
  passwordHasher,
}: AppDependencies): Router {
  const router = Router();
  const limitLoginRequests = limitRequests(MAX_LOGIN_REQUESTS, TOO_MANY_LOGINS);
  const limitFailedLogins = limitFailures(
    MAX_FAILED_LOGINS,
    "INVALID_CREDENTIALS",
    TOO_MANY_LOGINS,
  );

  // The limit must stay before the body is parsed.
  router.post("/auth/login", limitLoginRequests, jsonBody, async (req, res) => {
    const { email, password } = validateBody(loginSchema, req.body);
    const { employee, token } = await limitFailedLogins(
      `${getAddressKey(req)} ${email}`,
      async () => {
        const employee = await verifyCredentials(email, password);
        const token = createSession(db, employee, readSessionCookie(req));
        // They were deactivated, or their password was changed, while the
        // password was being verified.
        if (token === undefined) throw invalidCredentials();
        return { employee, token };
      },
    );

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

  async function verifyCredentials(email: string, password: string) {
    const employee = db
      .select()
      .from(employees)
      .where(eq(employees.email, email))
      .get();

    const isPasswordCorrect = employee
      ? await passwordHasher.verify(password, employee.passwordHash)
      : await spendHashingTime(password);
    if (!employee?.isActive || !isPasswordCorrect) {
      throw invalidCredentials();
    }
    return employee;
  }

  // Without this, a fast response would reveal that the email is unknown.
  async function spendHashingTime(password: string): Promise<false> {
    await passwordHasher.hash(password);
    return false;
  }
}

// The same for every reason, so that the response does not reveal it.
function invalidCredentials(): HttpError {
  return new HttpError(
    401,
    "INVALID_CREDENTIALS",
    "Email or password is incorrect",
  );
}
