import { createServer, request as sendHttp, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Express } from "express";
import request from "supertest";
import { expect, onTestFinished, test, vi } from "vitest";
import { createFirstAdmin } from "../employees/first-admin.ts";
import { captureOutput } from "../testing/capture-output.ts";
import { adminInput, createTestAppWithAdmin } from "../testing/test-app.ts";
import { passwordHasher, type PasswordHasher } from "./password-hasher.ts";

const { email, password } = adminInput;
const unknownEmail = "nobody@shop.example";
const wrongPassword = "wrong";
const tooManyRequests = {
  error: {
    code: "TOO_MANY_REQUESTS",
    message: "Too many login attempts, try again later",
  },
};

test.each([
  ["a known email", email],
  ["an unknown email", unknownEmail],
])("the 11th login after 10 failures is rejected for %s", async (_case, to) => {
  const { app } = await createTestAppWithAdmin();

  expect(await failLogins(app, 10, to)).toEqual(Array(10).fill(401));
  const response = await sendLogin(app, { email: to });

  expect(response.status).toBe(429);
  expect(response.body).toEqual(tooManyRequests);
  expect(response.get("Set-Cookie")).toBeUndefined();
});

test("the letter case of the email does not give new attempts", async () => {
  const { app } = await createTestAppWithAdmin();
  await failLogins(app, 10);

  const response = await sendLogin(app, { email: "OLENA@Shop.Example" });

  expect(response.status).toBe(429);
});

test("another email from the same address is not affected", async () => {
  const { app, db } = await createTestAppWithAdmin();
  const colleague = { ...adminInput, email: "petro@shop.example" };
  await createFirstAdmin(db, colleague);
  await failLogins(app, 10);

  expect((await sendLogin(app, { email: colleague.email })).status).toBe(200);
});

test("successful logins and validation errors are not failed attempts", async () => {
  const { app } = await createTestAppWithAdmin();
  await failLogins(app, 9);

  for (let i = 0; i < 11; i++) {
    expect((await sendLogin(app)).status).toBe(200);
    expect((await sendLogin(app, { password: "" })).status).toBe(400);
  }

  expect(await failLogins(app, 2)).toEqual([401, 429]);
});

test("unexpected errors are not failed attempts", async () => {
  captureOutput();
  let isBroken = true;
  const { app } = await createTestAppWithAdmin({
    passwordHasher: {
      ...passwordHasher,
      verify: (...args) =>
        isBroken
          ? Promise.reject(new Error("failed on purpose"))
          : passwordHasher.verify(...args),
    },
  });

  expect(await failLogins(app, 11)).toEqual(Array(11).fill(500));

  isBroken = false;
  expect((await sendLogin(app)).status).toBe(200);
});

test("the 101st login request from one address is rejected, whatever the first 100 were", async () => {
  const { app } = await createTestAppWithAdmin();
  const counted: [number, () => request.Test][] = [
    [200, () => sendLogin(app)],
    [400, () => sendLogin(app, { password: "" })],
    [400, () => sendRaw(app, "application/json", "{")],
    [415, () => sendRaw(app, "text/plain", "text")],
  ];
  for (let i = 0; i < 25; i++) {
    for (const [status, send] of counted) {
      expect((await send()).status).toBe(status);
    }
  }

  // The body is not parsed or validated any more.
  for (const [, send] of counted) {
    const response = await send();
    expect(response.status).toBe(429);
    expect(response.body).toEqual(tooManyRequests);
  }
});

test("other endpoints are not limited", async () => {
  const { app } = await createTestAppWithAdmin();
  await sendInvalidLogins(app, 101);

  expect((await request(app).get("/health")).status).toBe(200);
  expect((await request(app).get("/auth/me")).status).toBe(401);
});

test("requests from a foreign origin count towards no limit", async () => {
  const { app } = await createTestAppWithAdmin();
  for (let i = 0; i < 101; i++) {
    const response = await sendLogin(app, { password: wrongPassword }).set(
      "Origin",
      "https://evil.example",
    );
    expect(response.status).toBe(403);
  }

  expect(await failLogins(app, 1)).toEqual([401]);
  expect((await sendLogin(app)).status).toBe(200);
});

test.each([
  ["10 failures", (app: Express) => failLogins(app, 10)],
  ["100 requests", (app: Express) => sendInvalidLogins(app, 100)],
])("login works again 15 minutes after %s", async (_case, useUpLimit) => {
  const { app } = await createTestAppWithAdmin();
  // Without fake timers this replaces only the date.
  onTestFinished(() => {
    vi.useRealTimers();
  });
  vi.setSystemTime("2026-03-02T09:00:00.000Z");
  await useUpLimit(app);

  vi.setSystemTime("2026-03-02T09:14:59.999Z");
  expect((await sendLogin(app)).status).toBe(429);

  vi.setSystemTime("2026-03-02T09:15:00.000Z");
  expect((await sendLogin(app)).status).toBe(200);
});

test.each([
  ["a known email", email],
  ["an unknown email", unknownEmail],
])("parallel failures for %s run only 10 hashings", async (_case, to) => {
  const hasher = createPausedHasher();
  const { app } = await createTestAppWithAdmin({ passwordHasher: hasher });

  const logins = Array.from({ length: 15 }, () =>
    sendLogin(app, { email: to, password: wrongPassword }).then(getStatus),
  );
  // These five respond while all the others still wait for their hashing.
  await vi.waitFor(() => {
    expect(hasher.calls()).toBe(10);
  });
  const rejected = await firstSettled(logins, 5);
  expect(rejected).toEqual(Array(5).fill(429));

  hasher.resume();
  const statuses = await Promise.all(logins);
  expect(statuses.filter((status) => status === 401)).toHaveLength(10);
  expect(hasher.calls()).toBe(10);
  expect((await sendLogin(app, { email: to })).status).toBe(429);
});

test("parallel successful logins are limited only while they run", async () => {
  const hasher = createPausedHasher();
  const { app } = await createTestAppWithAdmin({ passwordHasher: hasher });

  const logins = Array.from({ length: 12 }, () =>
    sendLogin(app).then(getStatus),
  );
  expect(await firstSettled(logins, 2)).toEqual([429, 429]);

  hasher.resume();
  const statuses = await Promise.all(logins);
  expect(statuses.filter((status) => status === 200)).toHaveLength(10);
  // Neither the successful nor the rejected requests used up an attempt.
  expect(await failLogins(app, 11)).toEqual([
    ...(Array(10).fill(401) as number[]),
    429,
  ]);
});

test("the end of the 15 minutes does not allow more than 10 hashings at once", async () => {
  const hasher = createPausedHasher();
  const { app } = await createTestAppWithAdmin({ passwordHasher: hasher });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  vi.setSystemTime("2026-03-02T09:00:00.000Z");
  const running = Array.from({ length: 10 }, () =>
    sendLogin(app).then(getStatus),
  );
  await vi.waitFor(() => {
    expect(hasher.calls()).toBe(10);
  });

  vi.setSystemTime("2026-03-02T09:15:00.000Z");
  const next = sendLogin(app).then(getStatus);
  await Promise.race([
    next,
    vi.waitFor(() => {
      expect(hasher.calls()).toBe(11);
    }),
  ]);
  hasher.resume();

  expect(await next).toBe(429);
  expect(await Promise.all(running)).toEqual(Array(10).fill(200));
  expect((await sendLogin(app)).status).toBe(200);
});

test("parallel requests cannot bypass the limit for the address", async () => {
  const { app } = await createTestAppWithAdmin();

  const statuses = await Promise.all(
    Array.from({ length: 110 }, () =>
      sendLogin(app, { password: "" }).then(getStatus),
    ),
  );

  expect(statuses.filter((status) => status === 400)).toHaveLength(100);
  expect(statuses.filter((status) => status === 429)).toHaveLength(10);
});

test("without a proxy, X-Forwarded-For gives no new attempts and no log", async () => {
  const output = captureOutput();
  const { app } = await createTestAppWithAdmin();
  await failLogins(app, 10, email, (i) => `203.0.113.${i}`);
  const pairLimit = await sendLogin(app).set("X-Forwarded-For", "203.0.113.99");
  expect(pairLimit.status).toBe(429);

  await sendInvalidLogins(app, 89);
  const addressLimit = await sendLogin(app, { email: unknownEmail }).set(
    "X-Forwarded-For",
    "203.0.113.99",
  );
  expect(addressLimit.status).toBe(429);
  expect(output()).toBe("");
});

test("with one proxy, only the address that the proxy added counts", async () => {
  const { app } = await createTestAppWithAdmin({
    config: { trustProxyHops: 1 },
  });
  await failLogins(app, 10, email, (i) => `198.51.100.${i}, 203.0.113.1`);

  const sameClient = await sendLogin(app).set(
    "X-Forwarded-For",
    "198.51.100.99, 203.0.113.1",
  );
  const otherClient = await sendLogin(app).set(
    "X-Forwarded-For",
    "198.51.100.1, 203.0.113.2",
  );

  expect(sameClient.status).toBe(429);
  expect(otherClient.status).toBe(200);
});

test.each([
  ["failed logins", 10, { password: wrongPassword }, 401],
  ["login requests", 100, { password: "" }, 400],
])(
  "the limit of %s is shared in an IPv6 /56 network, but not between networks",
  async (_case, limit, body, status) => {
    const { app } = await createTestAppWithAdmin({
      config: { trustProxyHops: 1 },
    });
    // 2001:db8:0:100::/56 contains 2001:db8:0:100:: to 2001:db8:0:1ff:ffff::.
    for (let i = 0; i < limit; i++) {
      const subnet = (0x100 + i).toString(16);
      const response = await sendLogin(app, body).set(
        "X-Forwarded-For",
        `2001:db8:0:${subnet}::1`,
      );
      expect(response.status).toBe(status);
    }

    const sameNetwork = await sendLogin(app).set(
      "X-Forwarded-For",
      "2001:db8:0:1ff:ffff:ffff:ffff:ffff",
    );
    const nextNetwork = await sendLogin(app).set(
      "X-Forwarded-For",
      "2001:db8:0:200::1",
    );

    expect(sameNetwork.status).toBe(429);
    expect(nextNetwork.status).toBe(200);
  },
);

test("correct logins of clients that disconnect are not failed attempts", async () => {
  const hasher = createPausedHasher();
  const { app } = await createTestAppWithAdmin({ passwordHasher: hasher });

  await disconnectDuringLogins(app, hasher, 10, password);

  expect(await failLogins(app, 11)).toEqual([
    ...(Array(10).fill(401) as number[]),
    429,
  ]);
});

test("failed logins of clients that disconnect still count", async () => {
  const hasher = createPausedHasher();
  const { app } = await createTestAppWithAdmin({ passwordHasher: hasher });

  await disconnectDuringLogins(app, hasher, 10, wrongPassword);

  expect((await sendLogin(app)).status).toBe(429);
});

test("the 15 minutes start with the first attempt, not with the last one", async () => {
  const { app } = await createTestAppWithAdmin();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  vi.setSystemTime("2026-03-02T09:00:00.000Z");
  await failLogins(app, 1);
  vi.setSystemTime("2026-03-02T09:14:59.999Z");
  expect(await failLogins(app, 10)).toEqual([
    ...(Array(9).fill(401) as number[]),
    429,
  ]);

  vi.setSystemTime("2026-03-02T09:15:00.000Z");
  expect(await failLogins(app, 11)).toEqual([
    ...(Array(10).fill(401) as number[]),
    429,
  ]);
});

test("each application has its own counters", async () => {
  const first = await createTestAppWithAdmin();
  const second = await createTestAppWithAdmin();
  await failLogins(first.app, 10);

  expect((await sendLogin(first.app)).status).toBe(429);
  expect((await sendLogin(second.app)).status).toBe(200);
});

function sendLogin(app: Express, overrides: object = {}): request.Test {
  return request(app)
    .post("/auth/login")
    .send({ email, password, ...overrides });
}

function sendRaw(app: Express, contentType: string, body: string) {
  return request(app)
    .post("/auth/login")
    .set("Content-Type", contentType)
    .send(body);
}

/**
 * Sends logins with a wrong password and returns their statuses.
 * `forwardedFor` gives the X-Forwarded-For header of each request.
 */
async function failLogins(
  app: Express,
  count: number,
  to = email,
  forwardedFor?: (index: number) => string,
): Promise<number[]> {
  const statuses: number[] = [];
  for (let i = 0; i < count; i++) {
    const login = sendLogin(app, { email: to, password: wrongPassword });
    if (forwardedFor) void login.set("X-Forwarded-For", forwardedFor(i));
    statuses.push((await login).status);
  }
  return statuses;
}

/** Uses up requests without failed attempts and without slow hashing. */
async function sendInvalidLogins(app: Express, count: number): Promise<void> {
  for (let i = 0; i < count; i++) await sendLogin(app, { password: "" });
}

/**
 * Starts logins, closes their connections while the passwords are being
 * verified, and waits until the verifications have finished.
 */
async function disconnectDuringLogins(
  app: Express,
  hasher: ReturnType<typeof createPausedHasher>,
  count: number,
  submittedPassword: string,
): Promise<void> {
  const server = createServer(app);
  let disconnected = 0;
  server.on("request", (_req, res) => {
    res.once("close", () => {
      if (!res.writableEnded) disconnected++;
    });
  });
  await listen(server);
  const { port } = server.address() as AddressInfo;

  const clients = Array.from({ length: count }, () => {
    const client = sendHttp({
      host: "127.0.0.1",
      port,
      path: "/auth/login",
      method: "POST",
      headers: { "Content-Type": "application/json" },
    });
    // Closing the connection on purpose is an error for the client.
    client.on("error", () => undefined);
    client.end(JSON.stringify({ email, password: submittedPassword }));
    return client;
  });
  await vi.waitFor(() => {
    expect(hasher.calls()).toBe(count);
  });
  for (const client of clients) client.destroy();
  await vi.waitFor(() => {
    expect(disconnected).toBe(count);
  });

  hasher.resume();
  await vi.waitFor(() => {
    expect(hasher.finished()).toBe(count);
  });
}

function listen(server: Server): Promise<void> {
  onTestFinished(() => {
    server.close();
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
}

function getStatus(response: request.Response): number {
  return response.status;
}

/** Waits until `count` of the promises are fulfilled and returns their values. */
function firstSettled<T>(promises: Promise<T>[], count: number): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const values: T[] = [];
    for (const promise of promises) {
      promise.then((value) => {
        values.push(value);
        if (values.length === count) resolve([...values]);
      }, reject);
    }
  });
}

/** The real hasher, but every call waits until `resume` is called. */
function createPausedHasher(): PasswordHasher & {
  calls(): number;
  finished(): number;
  resume(): void;
} {
  const { promise: resumed, resolve: resume } = Promise.withResolvers<void>();
  let calls = 0;
  let finished = 0;
  return {
    calls: () => calls,
    finished: () => finished,
    resume,
    hash: async (...args) => {
      calls++;
      await resumed;
      return passwordHasher.hash(...args).finally(() => finished++);
    },
    verify: async (...args) => {
      calls++;
      await resumed;
      return passwordHasher.verify(...args).finally(() => finished++);
    },
  };
}
