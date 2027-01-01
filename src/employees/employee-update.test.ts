import type { Express } from "express";
import request from "supertest";
import { expect, test } from "vitest";
import { captureOutput } from "../testing/capture-output.ts";
import {
  adminInput,
  createEmployee,
  createTestAppWithAdmin,
  getMe,
  logIn,
  staffInput,
  updateEmployee,
} from "../testing/test-app.ts";

const ADMIN_ID = 1;
const STAFF_ID = 2;

/** An application with an admin and a staff employee, both logged in. */
async function createTestShop() {
  const { app, db } = await createTestAppWithAdmin();
  const adminCookie = await logIn(app);
  await createEmployee(app, adminCookie);
  const staffCookie = await logIn(app, { email: staffInput.email });
  return { app, db, adminCookie, staffCookie };
}

async function listEmployees(app: Express, cookie: string): Promise<unknown> {
  const response = await request(app).get("/employees").set("Cookie", cookie);
  expect(response.status).toBe(200);
  return response.body;
}

async function viewEmployee(
  app: Express,
  cookie: string,
  id: number,
): Promise<object> {
  const response = await request(app)
    .get(`/employees/${id}`)
    .set("Cookie", cookie);
  expect(response.status).toBe(200);
  return response.body as object;
}

test.each([
  ["the name", { name: "  Taras Shevchuk " }, { name: "Taras Shevchuk" }],
  ["the email", { email: "T.B@Shop.Example" }, { email: "t.b@shop.example" }],
  ["the role", { role: "admin" }, { role: "admin" }],
  ["the status", { isActive: false }, { isActive: false }],
  [
    "all fields at once",
    { name: "Ira", email: "ira@shop.example", role: "admin", isActive: false },
    { name: "Ira", email: "ira@shop.example", role: "admin", isActive: false },
  ],
])("an admin changes %s and nothing else", async (_case, body, changes) => {
  const { app, adminCookie } = await createTestShop();
  const adminBefore = await viewEmployee(app, adminCookie, ADMIN_ID);
  const staffBefore = await viewEmployee(app, adminCookie, STAFF_ID);

  const response = await updateEmployee(app, adminCookie, STAFF_ID, body);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ ...staffBefore, ...changes });
  expect(await listEmployees(app, adminCookie)).toEqual([
    adminBefore,
    { ...staffBefore, ...changes },
  ]);
});

test.each([
  ["an empty object", {}, "body"],
  ["an array", [{ name: "Ira" }], "body"],
  ["an unknown field", { name: "Ira", salary: "wrong-1" }, "body"],
  ["a password", { name: "Ira", password: "wrong-password-123" }, "body"],
  ["an id", { name: "Ira", id: 500 }, "body"],
  ["a blank name", { name: " ", role: "admin" }, "name"],
  ["a malformed email", { email: "wrong-email", role: "admin" }, "email"],
  ["an unknown role", { name: "Ira", role: "wrong-role" }, "role"],
  ["null as a name", { name: null, role: "admin" }, "name"],
  ["a status that is text", { name: "Ira", isActive: "false" }, "isActive"],
  ["a status that is a number", { name: "Ira", isActive: 0 }, "isActive"],
])(
  "an update rejects %s, names the field and changes nothing",
  async (_case, body, field) => {
    const { app, adminCookie } = await createTestShop();
    const before = await listEmployees(app, adminCookie);

    const response = await updateEmployee(app, adminCookie, STAFF_ID, body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: expect.stringMatching(
          new RegExp(`^${field} (must|has) [^;]*$`),
        ) as string,
      },
    });
    expect(response.text).not.toContain("wrong-");
    expect(await listEmployees(app, adminCookie)).toEqual(before);
  },
);

test("an update names the unknown fields", async () => {
  const { app, adminCookie } = await createTestShop();

  const response = await updateEmployee(app, adminCookie, STAFF_ID, {
    salary: 1,
    phone: 2,
  });

  expect(response.body).toEqual({
    error: {
      code: "VALIDATION_ERROR",
      message: "body has unknown fields: salary, phone",
    },
  });
});

test("an update without a body is a validation error", async () => {
  const { app, adminCookie } = await createTestShop();

  const response = await request(app)
    .patch(`/employees/${STAFF_ID}`)
    .set("Cookie", adminCookie)
    .set("Content-Type", "application/json");

  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
});

test.each([
  ["abc", 400, "VALIDATION_ERROR"],
  ["0", 400, "VALIDATION_ERROR"],
  ["%zz", 400, "VALIDATION_ERROR"],
  ["999", 404, "NOT_FOUND"],
])("an update with the id %s gives %i", async (id, status, code) => {
  const { app, adminCookie } = await createTestShop();

  const response = await updateEmployee(app, adminCookie, id, { name: "Ira" });

  expect(response.status).toBe(status);
  expect(response.body).toMatchObject({ error: { code } });
});

test("staff cannot change anyone, also not themselves", async () => {
  const { app, adminCookie, staffCookie } = await createTestShop();
  const before = await listEmployees(app, adminCookie);

  for (const [id, body] of [
    [ADMIN_ID, { role: "staff" }],
    [STAFF_ID, { role: "admin" }],
    ["abc", {}],
  ] as const) {
    const response = await updateEmployee(app, staffCookie, id, body);
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ error: { code: "FORBIDDEN" } });
  }
  expect(await listEmployees(app, adminCookie)).toEqual(before);
});

test.each(["olena@shop.example", "OLENA@SHOP.EXAMPLE"])(
  "an update to the taken email %s changes nothing",
  async (email) => {
    const { app, adminCookie } = await createTestShop();
    const before = await listEmployees(app, adminCookie);

    const response = await updateEmployee(app, adminCookie, STAFF_ID, {
      name: "Ira",
      email,
      isActive: false,
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "EMAIL_TAKEN", message: "Email is already taken" },
    });
    expect(await listEmployees(app, adminCookie)).toEqual(before);
  },
);

test("an employee can keep their own email in an update", async () => {
  const { app, adminCookie } = await createTestShop();

  const response = await updateEmployee(app, adminCookie, STAFF_ID, {
    name: "Ira",
    email: staffInput.email,
  });

  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({ name: "Ira", email: staffInput.email });
});

test("only one of two simultaneous updates gets the same email", async () => {
  const { app, adminCookie } = await createTestShop();
  const email = "shared@shop.example";

  // `Promise.all` sends both requests at once.
  const responses = await Promise.all([
    updateEmployee(app, adminCookie, ADMIN_ID, { email }),
    updateEmployee(app, adminCookie, STAFF_ID, { email }),
  ]);

  const [updated, rejected] = responses.sort((a, b) => a.status - b.status);
  expect(updated.status).toBe(200);
  expect(rejected.status).toBe(409);
  expect(rejected.body).toMatchObject({ error: { code: "EMAIL_TAKEN" } });
});

test("a new role takes effect on the next request and keeps the session", async () => {
  const { app, adminCookie, staffCookie } = await createTestShop();
  const listAsStaff = () =>
    request(app).get("/employees").set("Cookie", staffCookie);
  expect((await listAsStaff()).status).toBe(403);

  await updateEmployee(app, adminCookie, STAFF_ID, { role: "admin" });
  expect((await listAsStaff()).status).toBe(200);

  await updateEmployee(app, adminCookie, STAFF_ID, { role: "staff" });
  expect((await listAsStaff()).status).toBe(403);
  expect((await getMe(app, staffCookie)).status).toBe(200);
});

test("a new email keeps the session and replaces the old one at login", async () => {
  const { app, adminCookie, staffCookie } = await createTestShop();
  const email = "new@shop.example";

  await updateEmployee(app, adminCookie, STAFF_ID, { email });

  expect((await getMe(app, staffCookie)).body).toMatchObject({ email });
  const logInWith = (email: string) =>
    request(app)
      .post("/auth/login")
      .send({ email, password: adminInput.password });
  expect((await logInWith(email)).status).toBe(200);
  expect((await logInWith(staffInput.email)).status).toBe(401);
});

test("a deactivation ends all sessions at once and keeps the record", async () => {
  const { app, adminCookie, staffCookie } = await createTestShop();
  const secondStaffCookie = await logIn(app, { email: staffInput.email });

  await updateEmployee(app, adminCookie, STAFF_ID, { isActive: false });

  expect((await getMe(app, staffCookie)).status).toBe(401);
  expect((await getMe(app, secondStaffCookie)).status).toBe(401);
  expect((await getMe(app, adminCookie)).status).toBe(200);
  expect(await viewEmployee(app, adminCookie, STAFF_ID)).toMatchObject({
    email: staffInput.email,
    isActive: false,
  });
  expect(await listEmployees(app, adminCookie)).toHaveLength(2);
});

test("a reactivated employee can log in, but the old sessions stay ended", async () => {
  const { app, adminCookie, staffCookie } = await createTestShop();

  await updateEmployee(app, adminCookie, STAFF_ID, { isActive: false });
  await updateEmployee(app, adminCookie, STAFF_ID, { isActive: true });

  expect((await getMe(app, staffCookie)).status).toBe(401);
  const newCookie = await logIn(app, { email: staffInput.email });
  expect((await getMe(app, newCookie)).status).toBe(200);
});

test("an employee stays active if their sessions cannot be deleted", async () => {
  captureOutput();
  const { app, db, adminCookie, staffCookie } = await createTestShop();
  db.$client.exec(`
    CREATE TRIGGER fail_delete BEFORE DELETE ON sessions
    BEGIN SELECT RAISE(ABORT, 'delete failed on purpose'); END
  `);

  const response = await updateEmployee(app, adminCookie, STAFF_ID, {
    isActive: false,
  });

  expect(response.status).toBe(500);
  expect((await getMe(app, staffCookie)).status).toBe(200);
});

test.each([
  ["their role", { role: "staff" }],
  ["their status", { isActive: false }],
  ["their role together with a name", { name: "Ira", role: "staff" }],
  [
    "their status together with a taken email",
    { email: staffInput.email, isActive: false },
  ],
])("an admin cannot change %s", async (_case, body) => {
  const { app, adminCookie } = await createTestShop();
  const before = await listEmployees(app, adminCookie);

  const response = await updateEmployee(app, adminCookie, ADMIN_ID, body);

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: {
      code: "CANNOT_MODIFY_SELF",
      message: "You cannot change your own role or status",
    },
  });
  // The session still works, and nothing else has changed.
  expect(await listEmployees(app, adminCookie)).toEqual(before);
});

test.each([
  ["alone", {}],
  ["with their current role and status", { role: "admin", isActive: true }],
])("an admin changes their own name and email %s", async (_case, repeated) => {
  const { app, adminCookie } = await createTestShop();
  const changes = { name: "Olena Bondar", email: "o.bondar@shop.example" };

  const response = await updateEmployee(app, adminCookie, ADMIN_ID, {
    ...changes,
    ...repeated,
  });

  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({
    ...changes,
    role: "admin",
    isActive: true,
  });
  expect((await getMe(app, adminCookie)).body).toEqual(response.body);
});
