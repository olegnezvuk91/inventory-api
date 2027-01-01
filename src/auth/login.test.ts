import request from "supertest";
import { expect, test } from "vitest";
import { captureOutput } from "../testing/capture-output.ts";
import { adminInput, createTestAppWithAdmin } from "../testing/test-app.ts";
import { passwordHasher } from "./password-hasher.ts";

const { email, password } = adminInput;

test("login returns the employee with exactly the public fields", async () => {
  const { app } = await createTestAppWithAdmin();

  const response = await request(app)
    .post("/auth/login")
    .send({ email, password });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    id: 1,
    name: "Olena Koval",
    email: "olena@shop.example",
    role: "admin",
    isActive: true,
    createdAt: expect.stringMatching(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    ) as string,
  });
});

test("login ignores the letter case of the email", async () => {
  const { app } = await createTestAppWithAdmin();

  const response = await request(app)
    .post("/auth/login")
    .send({ email: "OLENA@Shop.Example", password });

  expect(response.status).toBe(200);
});

test.each([
  ["with Secure", true],
  ["without Secure", false],
])("login sets a strict cookie for 7 days %s", async (_case, cookieSecure) => {
  const { app } = await createTestAppWithAdmin({ config: { cookieSecure } });

  const response = await request(app)
    .post("/auth/login")
    .send({ email, password });

  const cookies = response.get("Set-Cookie") ?? [];
  expect(cookies).toHaveLength(1);
  const [pair, ...attributes] = cookies[0]!.split("; ");
  // 43 Base64url characters hold 32 bytes.
  expect(pair).toMatch(/^session=[A-Za-z0-9_-]{43,}$/);
  expect(
    attributes.filter((attribute) => !attribute.startsWith("Expires=")).sort(),
  ).toEqual(
    [
      "HttpOnly",
      "Max-Age=604800",
      "Path=/",
      "SameSite=Strict",
      ...(cookieSecure ? ["Secure"] : []),
    ].sort(),
  );
});

test("a wrong password and an unknown email fail identically, and both hash", async () => {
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

  const wrongPassword = await request(app)
    .post("/auth/login")
    .send({ email, password: `${password}!` });
  expect(hashings).toBe(1);

  const unknownEmail = await request(app)
    .post("/auth/login")
    .send({ email: "nobody@shop.example", password });
  expect(hashings).toBe(2);

  for (const response of [wrongPassword, unknownEmail]) {
    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: {
        code: "INVALID_CREDENTIALS",
        message: "Email or password is incorrect",
      },
    });
    expect(response.get("Set-Cookie")).toBeUndefined();
  }
  expect(headersWithoutDate(unknownEmail)).toEqual(
    headersWithoutDate(wrongPassword),
  );
});

test.each([
  ["1 character", "a"],
  ["14 characters", "a".repeat(14)],
  ["128 code points in 256 UTF-16 code units", "🔑".repeat(128)],
])("a wrong password of %s is a normal failed login", async (_case, wrong) => {
  const { app } = await createTestAppWithAdmin();

  const response = await request(app)
    .post("/auth/login")
    .send({ email, password: wrong });

  expect(response.status).toBe(401);
  expect(response.body).toMatchObject({
    error: { code: "INVALID_CREDENTIALS" },
  });
});

test("login does not trim the password", async () => {
  const { app } = await createTestAppWithAdmin();

  const response = await request(app)
    .post("/auth/login")
    .send({ email, password: ` ${password} ` });

  expect(response.status).toBe(401);
});

test.each([
  ["an empty password", { email, password: "" }, ["password"]],
  [
    "a password of 129 code points",
    { email, password: "s".repeat(129) },
    ["password"],
  ],
  ["a password that is not text", { email, password: 12345 }, ["password"]],
  ["a missing password", { email }, ["password"]],
  ["a malformed email", { email: "wrong-email", password }, ["email"]],
  ["an empty object", {}, ["email", "password"]],
  ["an array", ["wrong-item"], ["body"]],
])(
  "login rejects %s and names the wrong fields",
  async (_case, body, fields) => {
    const { app } = await createTestAppWithAdmin();

    const response = await request(app).post("/auth/login").send(body);

    expect(response.status).toBe(400);
    const { error } = response.body as {
      error: { code: string; message: string };
    };
    expect(error.code).toBe("VALIDATION_ERROR");
    const named = error.message
      .split("; ")
      .map((part) => part.split(" ", 1)[0]);
    expect(named).toEqual(fields);
    expect(error.message).not.toMatch(/wrong-|sss|12345|correct horse/);
  },
);

test("login without a body is a validation error", async () => {
  const { app } = await createTestAppWithAdmin();

  const response = await request(app)
    .post("/auth/login")
    .set("Content-Type", "application/json");

  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
});

test("malformed JSON is rejected, and its password is not repeated or logged", async () => {
  const output = captureOutput();
  const { app } = await createTestAppWithAdmin();

  const response = await request(app)
    .post("/auth/login")
    .set("Content-Type", "application/json")
    .send(`{"email":"${email}","password":"${password}"`);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "INVALID_JSON", message: "Request body is malformed JSON" },
  });
  expect(output()).toBe("");
});

test("a body over the limit is rejected with 413", async () => {
  const { app } = await createTestAppWithAdmin();

  const response = await request(app)
    .post("/auth/login")
    .send({ email, password: "a".repeat(200_000) });

  expect(response.status).toBe(413);
  expect(response.body).toEqual({
    error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" },
  });
});

test.each([
  ["a form", "application/x-www-form-urlencoded"],
  ["plain text", "text/plain"],
  ["JSON in an unsupported charset", "application/json; charset=latin1"],
])("%s is rejected with 415", async (_case, contentType) => {
  const { app } = await createTestAppWithAdmin();

  const response = await request(app)
    .post("/auth/login")
    .set("Content-Type", contentType)
    .send(JSON.stringify({ email, password }));

  expect(response.status).toBe(415);
  expect(response.body).toEqual({
    error: {
      code: "UNSUPPORTED_MEDIA_TYPE",
      message:
        "Request body must be application/json in a supported charset and encoding",
    },
  });
});

test("a body that cannot be decompressed is a client error", async () => {
  const output = captureOutput();
  const { app } = await createTestAppWithAdmin();

  const response = await request(app)
    .post("/auth/login")
    .set("Content-Type", "application/json")
    .set("Content-Encoding", "gzip")
    .send(JSON.stringify({ email, password }));

  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({ error: { code: "INVALID_JSON" } });
  expect(output()).toBe("");
});

function headersWithoutDate(response: request.Response) {
  return { ...(response.headers as Record<string, string>), date: undefined };
}
