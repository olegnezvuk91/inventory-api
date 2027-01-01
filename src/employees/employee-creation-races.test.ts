import type { Express } from "express";
import request from "supertest";
import { expect, test } from "vitest";
import {
  passwordHasher,
  type PasswordHasher,
} from "../auth/password-hasher.ts";
import {
  createEmployee,
  createTestAppWithAdmin,
  logIn,
  staffInput,
} from "../testing/test-app.ts";

/**
 * Wraps the real hasher and pauses `hash`, but not `verify`, so login works.
 * `started` resolves when `count` hashings have started. None of them finishes
 * before `resume` is called.
 */
function pauseNewHashes(count: number): {
  hasher: PasswordHasher;
  started: Promise<void>;
  resume: () => void;
} {
  const start = Promise.withResolvers<void>();
  const pause = Promise.withResolvers<void>();
  let startedCount = 0;
  return {
    hasher: {
      ...passwordHasher,
      async hash(password) {
        startedCount++;
        if (startedCount === count) start.resolve();
        await pause.promise;
        return passwordHasher.hash(password);
      },
    },
    started: start.promise,
    resume: pause.resolve,
  };
}

async function listEmails(app: Express, cookie: string): Promise<string[]> {
  const response = await request(app).get("/employees").set("Cookie", cookie);
  return (response.body as { email: string }[]).map(({ email }) => email);
}

test("two simultaneous requests with the same email create one employee", async () => {
  const { hasher, started, resume } = pauseNewHashes(2);
  const { app } = await createTestAppWithAdmin({ passwordHasher: hasher });
  const cookie = await logIn(app);

  // `Promise.all` sends both requests at once.
  const responses = Promise.all([
    createEmployee(app, cookie),
    createEmployee(app, cookie, { ...staffInput, email: "TARAS@shop.example" }),
  ]);
  await started;
  resume();

  const [created, rejected] = (await responses).sort(
    (a, b) => a.status - b.status,
  );
  expect(created.status).toBe(201);
  expect(rejected.status).toBe(409);
  expect(rejected.body).toMatchObject({ error: { code: "EMAIL_TAKEN" } });
  expect(await listEmails(app, cookie)).toEqual([
    "olena@shop.example",
    "taras@shop.example",
  ]);
});

test("a logout of the admin during hashing stops the creation", async () => {
  const { hasher, started, resume } = pauseNewHashes(1);
  const { app } = await createTestAppWithAdmin({ passwordHasher: hasher });
  const cookie = await logIn(app);

  const creation = Promise.all([createEmployee(app, cookie)]);
  await started;
  const logout = await request(app).post("/auth/logout").set("Cookie", cookie);
  expect(logout.status).toBe(204);
  resume();

  const [response] = await creation;
  expect(response.status).toBe(401);
  expect(response.body).toEqual({
    error: { code: "UNAUTHENTICATED", message: "Authentication is required" },
  });
  expect(await listEmails(app, await logIn(app))).toEqual([
    "olena@shop.example",
  ]);
});
