import type { Express } from "express";
import request from "supertest";
import { expect, test } from "vitest";
import { startRequest } from "../testing/hold-body.ts";
import { pauseNewHashes } from "../testing/pause-hashes.ts";
import {
  adminInput,
  createTestAppWithAdmin,
  getMe,
  logIn,
  resetPassword,
  updateEmployee,
} from "../testing/test-app.ts";
import { createFirstAdmin } from "./first-admin.ts";

const ADMIN_ID = 1;
const OTHER_ID = 2;
const other = { ...adminInput, name: "Petro", email: "petro@shop.example" };

// The cookies belong to the admin who resets and to the other admin.
const revocations = [
  [
    "a logout",
    (app: Express, cookie: string) =>
      request(app).post("/auth/logout").set("Cookie", cookie),
    401,
    "UNAUTHENTICATED",
  ],
  [
    "a deactivation",
    (app: Express, _cookie: string, otherCookie: string) =>
      updateEmployee(app, otherCookie, ADMIN_ID, { isActive: false }),
    401,
    "UNAUTHENTICATED",
  ],
  [
    "a demotion",
    (app: Express, _cookie: string, otherCookie: string) =>
      updateEmployee(app, otherCookie, ADMIN_ID, { role: "staff" }),
    403,
    "FORBIDDEN",
  ],
] as const;

test.each(revocations)(
  "%s of the admin during hashing stops the reset",
  async (_case, revokeAccess, status, code) => {
    const { hasher, started, resume } = pauseNewHashes(1);
    const { app, db } = await createTestAppWithAdmin({
      passwordHasher: hasher,
    });
    await createFirstAdmin(db, other);
    const cookie = await logIn(app);
    const otherCookie = await logIn(app, { email: other.email });

    // `Promise.all` sends the request at once.
    const reset = Promise.all([
      resetPassword(app, cookie, OTHER_ID, {
        password: "another long passphrase",
      }),
    ]);
    await started;
    expect((await revokeAccess(app, cookie, otherCookie)).ok).toBe(true);
    resume();

    const [response] = await reset;
    expect(response.status).toBe(status);
    expect(response.body).toMatchObject({ error: { code } });
    expect((await getMe(app, otherCookie)).status).toBe(200);
    // `logIn` uses the old password.
    const newCookie = await logIn(app, { email: other.email });
    expect((await getMe(app, newCookie)).status).toBe(200);
  },
);

test.each(revocations)(
  "%s of the admin while the body arrives is reported before their own id",
  async (_case, revokeAccess, status, code) => {
    const { app, db } = await createTestAppWithAdmin();
    await createFirstAdmin(db, other);
    const cookie = await logIn(app);
    const otherCookie = await logIn(app, { email: other.email });

    const held = await startRequest(
      app,
      cookie,
      "PUT",
      `/employees/${ADMIN_ID}/password`,
    );
    expect((await revokeAccess(app, cookie, otherCookie)).ok).toBe(true);
    const response = await held.sendBody({
      password: "another long passphrase",
    });

    expect(response.status).toBe(status);
    expect(response.body).toMatchObject({ error: { code } });
  },
);
