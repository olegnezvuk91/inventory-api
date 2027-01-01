import type { Express } from "express";
import request from "supertest";
import { expect, test } from "vitest";
import {
  adminInput,
  createEmployee,
  createTestAppWithAdmin,
  getMe,
  logIn,
  resetPassword,
  staffInput,
  updateEmployee,
} from "../testing/test-app.ts";
import { passwordHasher } from "./password-hasher.ts";

const STAFF_ID = 2;
const { email, password } = staffInput;

test("a deactivated employee, a wrong password and an unknown email fail identically, and all hash", async () => {
  let hashings = 0;
  const { app } = await createTestAppWithAdmin({
    passwordHasher: {
      hash: (...args) => {
        hashings++;
        return passwordHasher.hash(...args);
      },
      verify: (...args) => {
        hashings++;
        return passwordHasher.verify(...args);
      },
    },
  });
  const adminCookie = await logIn(app);
  await createEmployee(app, adminCookie);
  await updateEmployee(app, adminCookie, STAFF_ID, { isActive: false });

  const responses: request.Response[] = [];
  for (const body of [
    { email, password },
    { email: adminInput.email, password: `${password}!` },
    { email: "nobody@shop.example", password },
  ]) {
    hashings = 0;
    responses.push(await request(app).post("/auth/login").send(body));
    expect(hashings).toBe(1);
  }

  const [deactivated, ...others] = responses.map((response) => ({
    status: response.status,
    text: response.text,
    headers: { ...(response.headers as object), date: undefined },
  }));
  expect(deactivated).toMatchObject({ status: 401 });
  expect(deactivated!.text).toContain("INVALID_CREDENTIALS");
  for (const other of others) expect(other).toEqual(deactivated);
});

test.each([
  [
    "a deactivation",
    (app: Express, cookie: string) =>
      updateEmployee(app, cookie, STAFF_ID, { isActive: false }),
  ],
  [
    "a password reset",
    (app: Express, cookie: string) =>
      resetPassword(app, cookie, STAFF_ID, {
        password: "another long passphrase",
      }),
  ],
])(
  "%s while the password is verified creates no session and counts as a failed login",
  async (_case, revokeAccess) => {
    const started = Promise.withResolvers<void>();
    const resumed = Promise.withResolvers<void>();
    let isPaused = false;
    const { app } = await createTestAppWithAdmin({
      passwordHasher: {
        ...passwordHasher,
        verify: async (...args) => {
          if (isPaused) {
            started.resolve();
            await resumed.promise;
          }
          return passwordHasher.verify(...args);
        },
      },
    });
    const adminCookie = await logIn(app);
    await createEmployee(app, adminCookie);
    // The client already has a session, which a failed login must not end.
    const clientCookie = await logIn(app);

    isPaused = true;
    // `Promise.all` sends the request at once.
    const login = Promise.all([
      request(app)
        .post("/auth/login")
        .set("Cookie", clientCookie)
        .send({ email, password }),
    ]);
    await started.promise;
    expect((await revokeAccess(app, adminCookie)).ok).toBe(true);
    resumed.resolve();

    const [response] = await login;
    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: {
        code: "INVALID_CREDENTIALS",
        message: "Email or password is incorrect",
      },
    });
    expect(response.get("Set-Cookie")).toBeUndefined();
    expect((await getMe(app, clientCookie)).status).toBe(200);

    // That login was the first of the 10 failures that the limit allows.
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) {
      const next = await request(app)
        .post("/auth/login")
        .send({ email, password });
      statuses.push(next.status);
    }
    expect(statuses).toEqual([...(Array(9).fill(401) as number[]), 429]);
  },
);
