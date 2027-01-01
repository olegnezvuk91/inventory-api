import { createHash } from "node:crypto";
import request from "supertest";
import { onTestFinished, expect, test, vi } from "vitest";
import { employees, sessions } from "../db/schema.ts";
import { healthRouter } from "../health/health.routes.ts";
import { captureOutput } from "../testing/capture-output.ts";
import {
  adminInput,
  createTestApp,
  createTestAppWithAdmin,
  logIn,
} from "../testing/test-app.ts";

const SEVEN_DAYS_MS = 604_800_000;
const unauthenticated = {
  error: { code: "UNAUTHENTICATED", message: "Authentication is required" },
};

test("the session from login gives access to the current employee", async () => {
  const { app } = await createTestAppWithAdmin();
  const login = await request(app)
    .post("/auth/login")
    .send({ email: adminInput.email, password: adminInput.password });
  const cookie = login.get("Set-Cookie")![0]!.split(";", 1)[0]!;

  const response = await request(app).get("/auth/me").set("Cookie", cookie);

  expect(response.status).toBe(200);
  expect(response.body).toEqual(login.body);
  expect(response.body).toMatchObject({ email: "olena@shop.example" });
});

test("the role is read from the database on each request", async () => {
  const { app, db } = await createTestAppWithAdmin();
  const cookie = await logIn(app);

  db.update(employees).set({ role: "staff" }).run();

  const response = await request(app).get("/auth/me").set("Cookie", cookie);
  expect(response.body).toMatchObject({ role: "staff" });
});

test("the status is read from the database on each request", async () => {
  const { app, db } = await createTestAppWithAdmin();
  const cookie = await logIn(app);

  db.update(employees).set({ isActive: false }).run();

  const response = await request(app).get("/auth/me").set("Cookie", cookie);
  expect(response.status).toBe(401);
  expect(response.body).toEqual(unauthenticated);
});

test("the database stores only the SHA-256 hash of the token", async () => {
  const { app, db } = await createTestAppWithAdmin();

  const token = (await logIn(app)).replace("session=", "");

  const stored = db.select().from(sessions).all();
  expect(stored).toHaveLength(1);
  expect(stored[0]!.tokenHash).toBe(
    createHash("sha256").update(token).digest("hex"),
  );
  expect(JSON.stringify(stored)).not.toContain(token);
});

test("a session ends 7 days after login, and use does not extend it", async () => {
  const { app } = await createTestAppWithAdmin();
  // Without fake timers this replaces only the date.
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const loginTime = Date.parse("2026-03-02T09:00:00.000Z");
  vi.setSystemTime(loginTime);
  const cookie = await logIn(app);
  const requestAt = (time: number) => {
    vi.setSystemTime(time);
    return request(app).get("/auth/me").set("Cookie", cookie);
  };

  const justBefore = await requestAt(loginTime + SEVEN_DAYS_MS - 1);
  const atTheEnd = await requestAt(loginTime + SEVEN_DAYS_MS);

  expect(justBefore.status).toBe(200);
  expect(atTheEnd.status).toBe(401);
  expect(atTheEnd.body).toEqual(unauthenticated);
});

test.each([
  ["a missing cookie", undefined],
  ["another cookie only", "theme=dark"],
  ["an empty session cookie", "session="],
  ["an unknown token", `session=${"A".repeat(43)}`],
  ["a malformed token", "session=%E0%A4%A"],
  ["a cookie without a value", "session"],
])("%s gives 401", async (_case, cookie) => {
  const { app } = await createTestAppWithAdmin();
  await logIn(app);

  const pending = request(app).get("/auth/me");
  const response = await (cookie ? pending.set("Cookie", cookie) : pending);

  expect(response.status).toBe(401);
  expect(response.body).toEqual(unauthenticated);
});

test("the stored hash cannot be used as a token", async () => {
  const { app, db } = await createTestAppWithAdmin();
  await logIn(app);
  const { tokenHash } = db.select().from(sessions).get()!;

  const response = await request(app)
    .get("/auth/me")
    .set("Cookie", `session=${tokenHash}`);

  expect(response.status).toBe(401);
});

test.each([
  ["head", "/health"],
  ["options", "/health"],
  ["post", "/health"],
  ["options", "/auth/login"],
  ["head", "/auth/login"],
  ["get", "/auth/login"],
  ["get", "/auth/me"],
  ["get", "/unknown"],
  ["post", "/unknown"],
] as const)("%s %s without a session gives 401", async (method, path) => {
  const { app } = createTestApp();

  const response = await request(app)[method](path);

  expect(response.status).toBe(401);
  // A response to HEAD has no body.
  if (method !== "head") expect(response.body).toEqual(unauthenticated);
});

test("HEAD /health with a session behaves like GET without a body", async () => {
  const { app } = await createTestAppWithAdmin();
  const cookie = await logIn(app);

  const head = await request(app).head("/health").set("Cookie", cookie);
  const get = await request(app).get("/health").set("Cookie", cookie);

  expect(head.status).toBe(200);
  expect(head.text).toBeUndefined();
  expect(head.get("Content-Type")).toBe(get.get("Content-Type"));
  expect(head.get("Content-Length")).toBe(get.get("Content-Length"));
});

test("a route added to an existing router is protected automatically", async () => {
  // Nothing but the route itself is added, as a developer would do it. The
  // router of the public health check is the easiest one to expose by mistake.
  // The router is shared, so the route stays for the rest of this file.
  healthRouter.get("/added-later", (_req, res) => {
    res.json({ reached: true });
  });
  const { app } = await createTestAppWithAdmin();

  const anonymous = await request(app).get("/added-later");
  const loggedIn = await request(app)
    .get("/added-later")
    .set("Cookie", await logIn(app));

  expect(anonymous.status).toBe(401);
  expect(anonymous.body).toEqual(unauthenticated);
  expect(loggedIn.status).toBe(200);
  expect(loggedIn.body).toEqual({ reached: true });
});

test("secrets stay out of responses and logs", async () => {
  const output = captureOutput();
  const { app, db } = await createTestAppWithAdmin();
  const { email, password } = adminInput;
  const send = (body: object) => request(app).post("/auth/login").send(body);

  const login = await send({ email, password });
  const setCookie = login.get("Set-Cookie")![0]!;
  const cookie = setCookie.split(";", 1)[0]!;
  const responses = [
    login,
    await send({ email, password: `${password}!` }),
    await send({ email: "nobody@shop.example", password }),
    await send({ email: "malformed", password }),
    await request(app).get("/auth/me").set("Cookie", cookie),
    await request(app).get("/unknown").set("Cookie", cookie),
  ];
  const { passwordHash } = db.select().from(employees).get()!;
  const { tokenHash } = db.select().from(sessions).get()!;
  // The insert fails after a new token and its hash have been generated.
  db.$client.exec(`
    CREATE TRIGGER fail_insert BEFORE INSERT ON sessions
    BEGIN SELECT RAISE(ABORT, 'insert failed on purpose'); END
  `);
  const failedLogin = await send({ email, password });
  db.$client.exec("DROP TABLE sessions");
  const failures = [
    failedLogin,
    await request(app).get("/auth/me").set("Cookie", cookie),
  ];

  expect(responses.map((response) => response.status)).toEqual([
    200, 401, 401, 400, 200, 404,
  ]);
  expect(failures.map((response) => response.status)).toEqual([500, 500]);
  // The failures were logged, so the check of the log is not empty.
  expect(output()).toContain("insert failed on purpose");
  expect(output()).toContain("no such table: sessions");
  // The token of the failed login is unknown here, so look for its format. The
  // pattern also matches the hash in hex.
  for (const text of [output(), failedLogin.text]) {
    expect(text).not.toMatch(/[A-Za-z0-9_-]{43}/);
  }
  const secrets = [
    password,
    passwordHash,
    tokenHash,
    cookie.replace("session=", ""),
  ];
  for (const secret of secrets) {
    expect(output()).not.toContain(secret);
    for (const { text } of [...responses, ...failures]) {
      expect(text).not.toContain(secret);
    }
  }
});
