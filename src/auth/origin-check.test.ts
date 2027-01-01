import request from "supertest";
import { expect, test } from "vitest";
import {
  adminInput,
  createTestApp,
  createTestAppWithAdmin,
  getMe,
  logIn,
} from "../testing/test-app.ts";

const allowedOrigin = "https://shop.example";
const foreignOrigin = "https://evil.example";
const config = { cookieSecure: true, allowedOrigin };
const credentials = { email: adminInput.email, password: adminInput.password };
const originNotAllowed = {
  error: { code: "ORIGIN_NOT_ALLOWED", message: "Origin is not allowed" },
};

test("login and logout work from the configured origin", async () => {
  const { app } = await createTestAppWithAdmin({ config });

  const login = await request(app)
    .post("/auth/login")
    .set("Origin", allowedOrigin)
    .send(credentials);
  expect(login.status).toBe(200);

  const logout = await request(app)
    .post("/auth/logout")
    .set("Origin", allowedOrigin)
    .set("Cookie", await logIn(app));
  expect(logout.status).toBe(204);
});

test("login and logout work without an Origin", async () => {
  const { app } = await createTestAppWithAdmin({ config });

  const login = await request(app).post("/auth/login").send(credentials);
  expect(login.status).toBe(200);

  const logout = await request(app)
    .post("/auth/logout")
    .set("Cookie", await logIn(app));
  expect(logout.status).toBe(204);
});

test.each([
  ["another site", foreignOrigin],
  ["null", "null"],
  ["an empty value", ""],
  ["another scheme", "http://shop.example"],
  ["another port", "https://shop.example:8443"],
  ["a subdomain", "https://www.shop.example"],
  ["a longer host", "https://shop.example.evil.example"],
  ["a trailing slash", "https://shop.example/"],
])("login from %s is rejected and sets no cookie", async (_case, origin) => {
  const { app } = await createTestAppWithAdmin({ config });

  const response = await request(app)
    .post("/auth/login")
    .set("Origin", origin)
    .send(credentials);

  expect(response.status).toBe(403);
  expect(response.body).toEqual(originNotAllowed);
  expect(response.get("Set-Cookie")).toBeUndefined();
});

test.each([allowedOrigin, "null"])(
  "without a configured origin, login from %s is rejected",
  async (origin) => {
    const { app } = await createTestAppWithAdmin();

    const response = await request(app)
      .post("/auth/login")
      .set("Origin", origin)
      .send(credentials);

    expect(response.status).toBe(403);
    expect(response.body).toEqual(originNotAllowed);
  },
);

test("a rejected login keeps the session that the client already has", async () => {
  const { app } = await createTestAppWithAdmin({ config });
  const cookie = await logIn(app);

  const response = await request(app)
    .post("/auth/login")
    .set("Origin", foreignOrigin)
    .set("Cookie", cookie)
    .send(credentials);

  expect(response.status).toBe(403);
  expect((await getMe(app, cookie)).status).toBe(200);
});

test("a rejected logout keeps the session valid", async () => {
  const { app } = await createTestAppWithAdmin({ config });
  const cookie = await logIn(app);

  const response = await request(app)
    .post("/auth/logout")
    .set("Origin", foreignOrigin)
    .set("Cookie", cookie);

  expect(response.status).toBe(403);
  expect(response.body).toEqual(originNotAllowed);
  expect(response.get("Set-Cookie")).toBeUndefined();
  expect((await getMe(app, cookie)).status).toBe(200);
});

test.each(["post", "put", "patch", "delete"] as const)(
  "%s from a foreign origin is rejected before the session check",
  async (method) => {
    const { app } = createTestApp({ config });

    const client = request(app);
    const response = await client[method]("/unknown").set(
      "Origin",
      foreignOrigin,
    );

    expect(response.status).toBe(403);
    expect(response.body).toEqual(originNotAllowed);
  },
);

test("a foreign origin is rejected before malformed JSON", async () => {
  const { app } = createTestApp({ config });

  const response = await request(app)
    .post("/auth/login")
    .set("Origin", foreignOrigin)
    .set("Content-Type", "application/json")
    .send("{");

  expect(response.status).toBe(403);
  expect(response.body).toEqual(originNotAllowed);
});

test.each(["get", "head", "options"] as const)(
  "%s from a foreign origin is not checked",
  async (method) => {
    const { app } = await createTestAppWithAdmin({ config });

    const client = request(app);
    const response = await client[method]("/auth/me")
      .set("Origin", foreignOrigin)
      .set("Cookie", await logIn(app));

    expect(response.status).toBe(200);
  },
);

test("no CORS headers are sent, also to the configured origin", async () => {
  const { app } = await createTestAppWithAdmin({ config });
  const cookie = await logIn(app);

  const responses = [
    await request(app)
      .options("/auth/login")
      .set("Origin", allowedOrigin)
      .set("Access-Control-Request-Method", "POST"),
    await request(app)
      .post("/auth/login")
      .set("Origin", allowedOrigin)
      .send(credentials),
    await getMe(app, cookie).set("Origin", allowedOrigin),
  ];

  for (const response of responses) {
    const names = Object.keys(response.headers);
    expect(names.filter((name) => name.startsWith("access-control-"))).toEqual(
      [],
    );
  }
});
