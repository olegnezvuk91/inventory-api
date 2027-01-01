import type { Express } from "express";
import request from "supertest";
import { expect, test } from "vitest";
import { employees } from "../db/schema.ts";
import { captureOutput } from "../testing/capture-output.ts";
import {
  createEmployee,
  createTestAppWithAdmin,
  logIn,
  staffInput,
} from "../testing/test-app.ts";

const isoDate = expect.stringMatching(
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
) as string;

const admin = {
  id: 1,
  name: "Olena Koval",
  email: "olena@shop.example",
  role: "admin",
  isActive: true,
  createdAt: isoDate,
};

const staff = {
  id: 2,
  name: "Taras Bondar",
  email: "taras@shop.example",
  role: "staff",
  isActive: true,
  createdAt: isoDate,
};

function get(app: Express, path: string, cookie: string): request.Test {
  return request(app).get(path).set("Cookie", cookie);
}

test("an admin creates an active employee who can log in at once", async () => {
  const { app } = await createTestAppWithAdmin();
  const cookie = await logIn(app);

  const response = await createEmployee(app, cookie, {
    ...staffInput,
    email: "Taras@Shop.Example",
  });

  expect(response.status).toBe(201);
  expect(response.body).toEqual(staff);
  const login = await request(app)
    .post("/auth/login")
    .send({ email: staffInput.email, password: staffInput.password });
  expect(login.status).toBe(200);
  expect(login.body).toEqual(response.body);
});

test("an admin lists all employees and views one", async () => {
  const { app } = await createTestAppWithAdmin();
  const cookie = await logIn(app);
  await createEmployee(app, cookie);

  const list = await get(app, "/employees", cookie);
  const one = await get(app, "/employees/2", cookie);

  expect(list.status).toBe(200);
  expect(list.body).toEqual([admin, staff]);
  expect(one.status).toBe(200);
  expect(one.body).toEqual(staff);
});

test("a created admin can manage employees", async () => {
  const { app } = await createTestAppWithAdmin();
  await createEmployee(app, await logIn(app), { ...staffInput, role: "admin" });

  const cookie = await logIn(app, { email: staffInput.email });

  expect((await get(app, "/employees", cookie)).status).toBe(200);
});

test.each([
  ["creating an employee", "post", "/employees", staffInput],
  ["creating with an invalid body", "post", "/employees", { name: "" }],
  ["listing employees", "get", "/employees", undefined],
  ["viewing an employee", "get", "/employees/1", undefined],
  ["viewing an invalid id", "get", "/employees/abc", undefined],
  ["viewing a malformed path", "get", "/employees/%zz", undefined],
  ["viewing an unknown id", "get", "/employees/999", undefined],
] as const)(
  "%s is only for admins with a session",
  async (_case, method, path, body) => {
    const { app } = await createTestAppWithAdmin();
    const adminCookie = await logIn(app);
    await createEmployee(app, adminCookie);
    const staffCookie = await logIn(app, { email: staffInput.email });

    const client = request(app);
    const asStaff = await client[method](path)
      .set("Cookie", staffCookie)
      .send(body);
    const withoutSession = await client[method](path).send(body);

    expect(asStaff.status).toBe(403);
    expect(asStaff.body).toEqual({
      error: {
        code: "FORBIDDEN",
        message: "Your role does not allow this action",
      },
    });
    expect(withoutSession.status).toBe(401);
    expect(withoutSession.body).toMatchObject({
      error: { code: "UNAUTHENTICATED" },
    });
    expect(await countEmployees(app, adminCookie)).toBe(2);
  },
);

test("staff get 403 before the body is parsed", async () => {
  const { app } = await createTestAppWithAdmin();
  await createEmployee(app, await logIn(app));
  const cookie = await logIn(app, { email: staffInput.email });

  const response = await request(app)
    .post("/employees")
    .set("Cookie", cookie)
    .type("json")
    .send('{"password": ');

  expect(response.status).toBe(403);
});

test.each([
  ["an empty name", { name: "" }, "name"],
  ["a blank name", { name: "   " }, "name"],
  ["a name of 101 characters", { name: "a".repeat(101) }, "name"],
  ["a missing name", { name: undefined }, "name"],
  ["a malformed email", { email: "wrong-email" }, "email"],
  ["a missing email", { email: undefined }, "email"],
  ["an unknown role", { role: "wrong-role" }, "role"],
  ["a missing role", { role: undefined }, "role"],
  ["a password of 14 code points", { password: "s".repeat(14) }, "password"],
  ["a password of 129 code points", { password: "s".repeat(129) }, "password"],
  [
    "a password of 14 code points in 28 UTF-16 code units",
    { password: "🔑".repeat(14) },
    "password",
  ],
  ["a password that is not text", { password: 123456789012345 }, "password"],
])(
  "creation rejects %s, names the field and creates nothing",
  async (_case, invalid, field) => {
    const { app } = await createTestAppWithAdmin();
    const cookie = await logIn(app);

    const response = await createEmployee(app, cookie, {
      ...staffInput,
      ...invalid,
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: expect.stringMatching(
          new RegExp(`^${field} must [^;]*$`),
        ) as string,
      },
    });
    expect(response.text).not.toMatch(/wrong-|sss|🔑|12345/);
    expect(await countEmployees(app, cookie)).toBe(1);
  },
);

test.each([
  ["15 code points", "a".repeat(15)],
  ["128 code points in 256 UTF-16 code units", "🔑".repeat(128)],
])(
  "a new employee can log in with a password of %s",
  async (_case, password) => {
    const { app } = await createTestAppWithAdmin();

    const created = await createEmployee(app, await logIn(app), {
      ...staffInput,
      password,
    });

    expect(created.status).toBe(201);
    const login = await request(app)
      .post("/auth/login")
      .send({ email: staffInput.email, password });
    expect(login.status).toBe(200);
  },
);

test("creation keeps the spaces at both ends of the password", async () => {
  const { app } = await createTestAppWithAdmin();
  const password = `  ${staffInput.password} `;
  await createEmployee(app, await logIn(app), { ...staffInput, password });

  const exact = await request(app)
    .post("/auth/login")
    .send({ email: staffInput.email, password });
  const trimmed = await request(app)
    .post("/auth/login")
    .send({ email: staffInput.email, password: password.trim() });

  expect(exact.status).toBe(200);
  expect(trimmed.status).toBe(401);
});

test.each([
  "abc",
  "0",
  "-1",
  "1.5",
  "1e0",
  "0x1",
  "%201",
  "9007199254740993",
  "%zz",
])("viewing an employee with the invalid id %s gives 400", async (id) => {
  const { app } = await createTestAppWithAdmin();

  const response = await get(app, `/employees/${id}`, await logIn(app));

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: {
      code: "VALIDATION_ERROR",
      message: "id must be a positive integer",
    },
  });
});

test("viewing an employee that does not exist gives 404", async () => {
  const { app } = await createTestAppWithAdmin();

  const response = await get(app, "/employees/999", await logIn(app));

  expect(response.status).toBe(404);
  expect(response.body).toEqual({
    error: { code: "NOT_FOUND", message: "Employee not found" },
  });
});

test.each(["olena@shop.example", "OLENA@SHOP.EXAMPLE"])(
  "creation rejects the taken email %s",
  async (email) => {
    const { app } = await createTestAppWithAdmin();
    const cookie = await logIn(app);

    const response = await createEmployee(app, cookie, {
      ...staffInput,
      email,
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "EMAIL_TAKEN", message: "Email is already taken" },
    });
    expect(await countEmployees(app, cookie)).toBe(1);
  },
);

async function countEmployees(app: Express, cookie: string): Promise<number> {
  const response = await get(app, "/employees", cookie);
  return (response.body as unknown[]).length;
}

test("passwords and hashes are absent from responses and logs, also after an unexpected error", async () => {
  const getOutput = captureOutput();
  const { app, db } = await createTestAppWithAdmin();
  const cookie = await logIn(app);

  const responses = [
    await createEmployee(app, cookie),
    await createEmployee(app, cookie),
    await get(app, "/employees", cookie),
    await get(app, "/employees/2", cookie),
  ];
  db.$client.exec(`
    CREATE TRIGGER fail_insert BEFORE INSERT ON employees
    BEGIN SELECT RAISE(ABORT, 'insert failed on purpose'); END
  `);
  responses.push(await createEmployee(app, cookie));

  expect(responses.map(({ status }) => status)).toEqual([
    201, 409, 200, 200, 500,
  ]);
  const stored = db.select({ hash: employees.passwordHash }).from(employees);
  const hashes = stored.all().map(({ hash }) => hash);
  expect(hashes).toHaveLength(2);
  const output = getOutput();
  expect(output).toContain("insert failed on purpose");
  for (const text of [...responses.map((response) => response.text), output]) {
    expect(text).not.toContain(staffInput.password);
    expect(text).not.toContain("$argon2id$");
    for (const hash of hashes) expect(text).not.toContain(hash);
  }
});

test("creation ignores the fields that only the server sets", async () => {
  const { app } = await createTestAppWithAdmin();
  const before = Date.now();

  const response = await createEmployee(app, await logIn(app), {
    ...staffInput,
    id: 500,
    isActive: false,
    createdAt: "2001-01-01T00:00:00.000Z",
    passwordHash: "chosen-by-the-client",
  });

  expect(response.status).toBe(201);
  expect(response.body).toEqual(staff);
  const { createdAt } = response.body as { createdAt: string };
  expect(Date.parse(createdAt)).toBeGreaterThanOrEqual(before);
  // The login proves that the hash belongs to the given password.
  const login = await request(app)
    .post("/auth/login")
    .send({ email: staffInput.email, password: staffInput.password });
  expect(login.status).toBe(200);
});
