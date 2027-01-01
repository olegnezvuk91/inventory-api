import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import type { AppDependencies } from "../app.ts";
import type { Database } from "../db/database.ts";
import { employees } from "../db/schema.ts";
import {
  emailSchema,
  newPasswordSchema,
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
  unauthenticated,
} from "./require-session.ts";
import {
  clearSessionCookie,
  readSessionCookie,
  setSessionCookie,
} from "./session-cookie.ts";
import {
  createSession,
  deleteOtherSessions,
  deleteSession,
  findSessionEmployee,
} from "./sessions.ts";

const loginSchema = z.object(
  { email: emailSchema, password: submittedPasswordSchema },
  "must be a JSON object",
);

const changePasswordSchema = z.object(
  { currentPassword: submittedPasswordSchema, newPassword: newPasswordSchema },
  "must be a JSON object",
);

const MAX_LOGIN_REQUESTS = 100;
const MAX_FAILED_LOGINS = 10;
const TOO_MANY_LOGINS = "Too many login attempts, try again later";
const MAX_FAILED_PASSWORD_CHANGES = 10;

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
  const limitFailedPasswordChanges = limitFailures(
    MAX_FAILED_PASSWORD_CHANGES,
    "INVALID_CURRENT_PASSWORD",
    "Too many password change attempts, try again later",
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

  router.put("/auth/password", jsonBody, async (req, res) => {
    const passwords = validateBody(changePasswordSchema, req.body);
    await limitFailedPasswordChanges(String(getCurrentEmployee(res).id), () =>
      changePassword(getCurrentSessionToken(res), passwords),
    );
    res.status(204).end();
  });

  return router;

  async function changePassword(
    sessionToken: string,
    { currentPassword, newPassword }: z.output<typeof changePasswordSchema>,
  ): Promise<void> {
    // The session can end while the body arrives and during each hashing.
    const verified = readCredentials(db, sessionToken);
    const isPasswordCorrect = await passwordHasher.verify(
      currentPassword,
      verified.passwordHash,
    );
    // An ended session must not reveal whether the password is correct.
    readCredentials(db, sessionToken);
    if (!isPasswordCorrect) throw invalidCurrentPassword();
    const passwordHash = await passwordHasher.hash(newPassword);

    // Immediate, so that no other process can write between the check and the
    // update.
    db.transaction(
      (tx) => {
        const current = readCredentials(tx, sessionToken);
        // Another request has changed the password in the meantime.
        if (current.passwordHash !== verified.passwordHash) {
          throw invalidCurrentPassword();
        }
        tx.update(employees)
          .set({ passwordHash })
          .where(eq(employees.id, current.id))
          .run();
        deleteOtherSessions(tx, current.id, sessionToken);
      },
      { behavior: "immediate" },
    );
  }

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

/** Rejects if the session has ended or its employee is not active anymore. */
function readCredentials(tx: Pick<Database, "select">, sessionToken: string) {
  const employee = findSessionEmployee(tx, sessionToken);
  const credentials =
    employee &&
    tx
      .select({ id: employees.id, passwordHash: employees.passwordHash })
      .from(employees)
      .where(eq(employees.id, employee.id))
      .get();
  if (!credentials) throw unauthenticated();
  return credentials;
}

function invalidCurrentPassword(): HttpError {
  return new HttpError(
    400,
    "INVALID_CURRENT_PASSWORD",
    "Current password is incorrect",
  );
}

// The same for every reason, so that the response does not reveal it.
function invalidCredentials(): HttpError {
  return new HttpError(
    401,
    "INVALID_CREDENTIALS",
    "Email or password is incorrect",
  );
}
