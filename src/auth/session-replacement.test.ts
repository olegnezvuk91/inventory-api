import request from "supertest";
import { expect, onTestFinished, test, vi } from "vitest";
import { sessions } from "../db/schema.ts";
import { createFirstAdmin } from "../employees/first-admin.ts";
import { captureOutput } from "../testing/capture-output.ts";
import {
  adminInput,
  createTestAppWithAdmin,
  getMe,
  logIn,
} from "../testing/test-app.ts";

const { email, password } = adminInput;

test("a login replaces the session that the client had", async () => {
  const { app } = await createTestAppWithAdmin();
  const oldCookie = await logIn(app);

  const newCookie = await logIn(app, { cookie: oldCookie });

  expect((await getMe(app, oldCookie)).status).toBe(401);
  expect((await getMe(app, newCookie)).status).toBe(200);
});

test("a login replaces the session of another employee on the same client", async () => {
  const { app, db } = await createTestAppWithAdmin();
  const other = { ...adminInput, name: "Petro", email: "petro@shop.example" };
  await createFirstAdmin(db, other);
  const oldCookie = await logIn(app);

  const newCookie = await logIn(app, { email: other.email, cookie: oldCookie });

  expect((await getMe(app, oldCookie)).status).toBe(401);
  expect((await getMe(app, newCookie)).body).toMatchObject({
    email: "petro@shop.example",
  });
});

test.each([
  ["a wrong password", { email, password: `${password}!` }, 401],
  ["an unknown email", { email: "nobody@shop.example", password }, 401],
  ["invalid input", { email, password: "" }, 400],
])(
  "a login that fails because of %s keeps the current session",
  async (_case, body, status) => {
    const { app } = await createTestAppWithAdmin();
    const cookie = await logIn(app);

    const response = await request(app)
      .post("/auth/login")
      .set("Cookie", cookie)
      .send(body);

    expect(response.status).toBe(status);
    expect(response.get("Set-Cookie")).toBeUndefined();
    expect((await getMe(app, cookie)).status).toBe(200);
  },
);

test("the current session stays valid if the new one cannot be stored", async () => {
  captureOutput();
  const { app, db } = await createTestAppWithAdmin();
  const cookie = await logIn(app);
  db.$client.exec(`
    CREATE TRIGGER fail_insert BEFORE INSERT ON sessions
    BEGIN SELECT RAISE(ABORT, 'insert failed on purpose'); END
  `);

  const response = await request(app)
    .post("/auth/login")
    .set("Cookie", cookie)
    .send({ email, password });

  expect(response.status).toBe(500);
  expect((await getMe(app, cookie)).status).toBe(200);
});

test("a login deletes all expired sessions and no other valid ones", async () => {
  const { app, db } = await createTestAppWithAdmin();
  // Without fake timers this replaces only the date.
  onTestFinished(() => {
    vi.useRealTimers();
  });
  vi.setSystemTime("2026-03-02T09:00:00.000Z");
  await logIn(app);
  await logIn(app);
  vi.setSystemTime("2026-03-02T09:00:00.001Z");
  const validCookie = await logIn(app);
  expect(await db.$count(sessions)).toBe(3);

  // The first two sessions end exactly now, the third one 1 ms later.
  vi.setSystemTime("2026-03-09T09:00:00.000Z");
  const newCookie = await logIn(app);

  expect(await db.$count(sessions)).toBe(2);
  expect((await getMe(app, validCookie)).status).toBe(200);
  expect((await getMe(app, newCookie)).status).toBe(200);
});
