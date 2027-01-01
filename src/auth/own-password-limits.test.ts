import { once } from "node:events";
import { createServer, request as sendHttp } from "node:http";
import type { AddressInfo } from "node:net";
import type { Express } from "express";
import request from "supertest";
import { expect, onTestFinished, test, vi } from "vitest";
import { captureOutput } from "../testing/capture-output.ts";
import { createPausableHasher } from "../testing/pause-hashes.ts";
import {
  changePassword,
  createTestShop,
  logIn,
  staffInput,
} from "../testing/test-app.ts";

const { email, password: currentPassword } = staffInput;
const newPassword = "another long passphrase";
const wrongPassword = "wrong current password";
const correct = { currentPassword, newPassword };
const wrong = { currentPassword: wrongPassword, newPassword };

test("the 11th change after 10 failures is rejected, also from another session and with the correct password", async () => {
  const { app, adminCookie, staffCookie } = await createTestShop();
  const otherCookie = await logIn(app, { email });

  expect(await failChanges(app, staffCookie, 10)).toEqual(Array(10).fill(400));

  for (const cookie of [staffCookie, otherCookie]) {
    const response = await changePassword(app, cookie, correct);
    expect(response.status).toBe(429);
    expect(response.body).toEqual({
      error: {
        code: "TOO_MANY_REQUESTS",
        message: "Too many password change attempts, try again later",
      },
    });
  }
  // Validation comes before the limit.
  expect((await changePassword(app, staffCookie, {})).status).toBe(400);
  // Another employee is not affected.
  expect((await changePassword(app, adminCookie, correct)).status).toBe(204);
});

test("failed password changes do not use up the login limit", async () => {
  const { app, staffCookie } = await createTestShop();
  await failChanges(app, staffCookie, 10);

  expect(await failLogins(app, 11)).toEqual([...repeat(401, 10), 429]);
});

test("failed logins do not use up the limit of password changes", async () => {
  const { app, staffCookie } = await createTestShop();
  expect(await failLogins(app, 11)).toEqual([...repeat(401, 10), 429]);

  expect(await failChanges(app, staffCookie, 9)).toEqual(repeat(400, 9));
  expect((await changePassword(app, staffCookie, correct)).status).toBe(204);
});

test("successful changes and validation errors are not failed attempts", async () => {
  const { app, staffCookie } = await createTestShop();
  await failChanges(app, staffCookie, 9);

  let [from, to] = [currentPassword, newPassword];
  for (let i = 0; i < 11; i++) {
    const change = { currentPassword: from, newPassword: to };
    expect((await changePassword(app, staffCookie, change)).status).toBe(204);
    const invalid = { ...wrong, newPassword: "short" };
    expect((await changePassword(app, staffCookie, invalid)).status).toBe(400);
    [from, to] = [to, from];
  }

  expect(await failChanges(app, staffCookie, 2)).toEqual([400, 429]);
});

test("unexpected errors are not failed attempts", async () => {
  captureOutput();
  const { app, db, staffCookie } = await createTestShop();
  await failChanges(app, staffCookie, 9);
  db.$client.exec(`
    CREATE TRIGGER fail_update BEFORE UPDATE ON employees
    BEGIN SELECT RAISE(ABORT, 'update failed on purpose'); END
  `);

  for (let i = 0; i < 2; i++) {
    expect((await changePassword(app, staffCookie, correct)).status).toBe(500);
  }

  expect(await failChanges(app, staffCookie, 2)).toEqual([400, 429]);
});

test("a change that a logout stopped is not a failed attempt", async () => {
  const { hasher, pause, resume, started } = createPausableHasher();
  const { app, staffCookie } = await createTestShop({ passwordHasher: hasher });
  const otherCookie = await logIn(app, { email });
  await failChanges(app, staffCookie, 9);

  pause();
  const change = changePassword(app, staffCookie, correct).then(getStatus);
  await vi.waitFor(() => {
    expect(started()).toBe(1);
  });
  await request(app).post("/auth/logout").set("Cookie", staffCookie);
  resume();

  expect(await change).toBe(401);
  expect(await failChanges(app, otherCookie, 2)).toEqual([400, 429]);
});

test.each([
  // A correct change also hashes the new password.
  ["a correct change", correct, 2, [400, 429]],
  ["a wrong password", wrong, 1, [429, 429]],
])(
  "%s of a client that disconnects has its usual effect on the limit",
  async (_case, body, hashings, statusesAfter) => {
    const pausable = createPausableHasher();
    const { app, staffCookie } = await createTestShop({
      passwordHasher: pausable.hasher,
    });
    await failChanges(app, staffCookie, 9);

    pausable.pause();
    await disconnectDuringChange(app, staffCookie, body, pausable);
    await vi.waitFor(() => {
      expect(pausable.finished()).toBe(hashings);
    });

    expect(await failChanges(app, staffCookie, 2)).toEqual(statusesAfter);
  },
);

test("parallel failures run only 10 verifications, also from two sessions", async () => {
  const { hasher, pause, resume, started } = createPausableHasher();
  const { app, staffCookie } = await createTestShop({ passwordHasher: hasher });
  const otherCookie = await logIn(app, { email });

  pause();
  let rejected = 0;
  const changes = Array.from({ length: 15 }, (_, i) =>
    changePassword(app, i % 2 ? staffCookie : otherCookie, wrong).then(
      ({ status }) => {
        if (status === 429) rejected++;
        return status;
      },
    ),
  );
  // These five respond while all the others still wait for their hashing.
  await vi.waitFor(() => {
    expect([started(), rejected]).toEqual([10, 5]);
  });
  resume();

  const statuses = await Promise.all(changes);
  expect(statuses.filter((status) => status === 400)).toHaveLength(10);
  expect(started()).toBe(10);
  expect((await changePassword(app, staffCookie, correct)).status).toBe(429);
});

test("the window starts with the first attempt and gives all attempts back when it ends", async () => {
  const { app, staffCookie } = await createTestShop();
  useFakeDate("2026-03-02T09:00:00.000Z");
  await failChanges(app, staffCookie, 1);

  vi.setSystemTime("2026-03-02T09:14:59.999Z");
  expect(await failChanges(app, staffCookie, 10)).toEqual([
    ...repeat(400, 9),
    429,
  ]);

  vi.setSystemTime("2026-03-02T09:15:00.000Z");
  expect(await failChanges(app, staffCookie, 11)).toEqual([
    ...repeat(400, 10),
    429,
  ]);
});

test("the end of the window does not allow more than 10 verifications at once", async () => {
  const { hasher, pause, resume, started } = createPausableHasher();
  const { app, staffCookie } = await createTestShop({ passwordHasher: hasher });
  useFakeDate("2026-03-02T09:00:00.000Z");
  pause();
  const running = Array.from({ length: 10 }, () =>
    changePassword(app, staffCookie, wrong).then(getStatus),
  );
  await vi.waitFor(() => {
    expect(started()).toBe(10);
  });

  vi.setSystemTime("2026-03-02T09:15:00.000Z");
  const next = changePassword(app, staffCookie, correct).then(getStatus);
  // Without the limit this request would wait for its hashing.
  await Promise.race([
    next,
    vi.waitFor(() => {
      expect(started()).toBe(11);
    }),
  ]);
  expect(started()).toBe(10);
  resume();

  expect(await next).toBe(429);
  expect(await Promise.all(running)).toEqual(repeat(400, 10));
  // The failures belong to the window in which they started.
  expect((await changePassword(app, staffCookie, correct)).status).toBe(204);
});

test("each application has its own counters", async () => {
  const first = await createTestShop();
  const second = await createTestShop();
  await failChanges(first.app, first.staffCookie, 10);

  const statuses = [first, second].map(({ app, staffCookie }) =>
    changePassword(app, staffCookie, correct).then(getStatus),
  );
  expect(await Promise.all(statuses)).toEqual([429, 204]);
});

async function failChanges(
  app: Express,
  cookie: string,
  count: number,
): Promise<number[]> {
  const statuses: number[] = [];
  for (let i = 0; i < count; i++) {
    statuses.push((await changePassword(app, cookie, wrong)).status);
  }
  return statuses;
}

async function failLogins(app: Express, count: number): Promise<number[]> {
  const statuses: number[] = [];
  for (let i = 0; i < count; i++) {
    const login = await request(app)
      .post("/auth/login")
      .send({ email, password: wrongPassword });
    statuses.push(login.status);
  }
  return statuses;
}

/** Closes the connection of a change while the password is being verified. */
async function disconnectDuringChange(
  app: Express,
  cookie: string,
  body: object,
  { started, resume }: ReturnType<typeof createPausableHasher>,
): Promise<void> {
  const disconnected = Promise.withResolvers<boolean>();
  const server = createServer((req, res) => {
    res.once("close", () => {
      disconnected.resolve(!res.writableEnded);
    });
    app(req, res);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  onTestFinished(() => {
    server.close();
  });

  const client = sendHttp({
    host: "127.0.0.1",
    port: (server.address() as AddressInfo).port,
    path: "/auth/password",
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: cookie },
  });
  // Closing the connection on purpose is an error for the client.
  client.on("error", () => undefined);
  client.end(JSON.stringify(body));
  await vi.waitFor(() => {
    expect(started()).toBe(1);
  });
  client.destroy();
  expect(await disconnected.promise).toBe(true);
  resume();
}

/** Replaces only the date, because hashing and HTTP need real timers. */
function useFakeDate(date: string): void {
  onTestFinished(() => {
    vi.useRealTimers();
  });
  vi.setSystemTime(date);
}

function repeat(status: number, count: number): number[] {
  return Array<number>(count).fill(status);
}

function getStatus(response: request.Response): number {
  return response.status;
}
