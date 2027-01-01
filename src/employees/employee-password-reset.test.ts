import type { Express } from "express";
import request from "supertest";
import { expect, test } from "vitest";
import { employees } from "../db/schema.ts";
import { captureOutput } from "../testing/capture-output.ts";
import {
  adminInput,
  createTestShop,
  getMe,
  logIn,
  resetPassword,
  staffInput,
  updateEmployee,
} from "../testing/test-app.ts";

const ADMIN_ID = 1;
const STAFF_ID = 2;
const oldPassword = staffInput.password;
const newPassword = "another long passphrase";

/** Returns the status of a login. */
async function tryLogin(
  app: Express,
  password: string,
  email = staffInput.email,
): Promise<number> {
  const response = await request(app)
    .post("/auth/login")
    .send({ email, password });
  return response.status;
}

test("a reset replaces the password and ends all sessions of the employee", async () => {
  const { app, adminCookie, staffCookie } = await createTestShop();
  const secondStaffCookie = await logIn(app, { email: staffInput.email });

  const response = await resetPassword(app, adminCookie, STAFF_ID, {
    password: newPassword,
  });

  expect(response.status).toBe(204);
  expect(response.text).toBe("");
  expect((await getMe(app, staffCookie)).status).toBe(401);
  expect((await getMe(app, secondStaffCookie)).status).toBe(401);
  expect((await getMe(app, adminCookie)).status).toBe(200);
  expect(await tryLogin(app, oldPassword)).toBe(401);
  expect(await tryLogin(app, newPassword)).toBe(200);
  // The password of the admin is the same as before.
  expect(await tryLogin(app, oldPassword, adminInput.email)).toBe(200);
});

test("a reset keeps the spaces at both ends of the password", async () => {
  const { app, adminCookie } = await createTestShop();
  const password = `  ${newPassword} `;

  await resetPassword(app, adminCookie, STAFF_ID, { password });

  expect(await tryLogin(app, password)).toBe(200);
  expect(await tryLogin(app, password.trim())).toBe(401);
});

// Every emoji here is one code point, but two UTF-16 code units.
test.each([
  ["15 letters", "a".repeat(15)],
  ["15 emoji", "🔑".repeat(15)],
  ["128 letters", "a".repeat(128)],
  ["128 emoji", "🔑".repeat(128)],
])("a reset accepts a password of %s", async (_case, password) => {
  const { app, adminCookie } = await createTestShop();

  const response = await resetPassword(app, adminCookie, STAFF_ID, {
    password,
  });

  expect(response.status).toBe(204);
  expect(await tryLogin(app, password)).toBe(200);
});

test.each([
  ["a password of 14 letters", { password: "s".repeat(14) }, "password"],
  ["a password of 14 emoji", { password: "🔑".repeat(14) }, "password"],
  ["a password of 129 letters", { password: "s".repeat(129) }, "password"],
  ["a password of 129 emoji", { password: "🔑".repeat(129) }, "password"],
  ["a password that is not text", { password: 123456789012345 }, "password"],
  ["a missing password", {}, "password"],
  ["an array", ["sss"], "body"],
])("a reset rejects %s and changes nothing", async (_case, body, field) => {
  const { app, adminCookie, staffCookie } = await createTestShop();

  const response = await resetPassword(app, adminCookie, STAFF_ID, body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: {
      code: "VALIDATION_ERROR",
      message: expect.stringMatching(
        new RegExp(`^${field} must [^;]*$`),
      ) as string,
    },
  });
  expect(response.text).not.toMatch(/sss|🔑|12345/);
  expect((await getMe(app, staffCookie)).status).toBe(200);
  expect(await tryLogin(app, oldPassword)).toBe(200);
});

test("an admin cannot reset their own password", async () => {
  const { app, adminCookie } = await createTestShop();
  const secondAdminCookie = await logIn(app);

  const response = await resetPassword(app, adminCookie, ADMIN_ID, {
    password: newPassword,
  });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: {
      code: "CANNOT_MODIFY_SELF",
      message: "You cannot reset your own password",
    },
  });
  expect((await getMe(app, adminCookie)).status).toBe(200);
  expect((await getMe(app, secondAdminCookie)).status).toBe(200);
  expect(await tryLogin(app, oldPassword, adminInput.email)).toBe(200);
  expect(await tryLogin(app, newPassword, adminInput.email)).toBe(401);
});

test.each([
  ["abc", 400, "VALIDATION_ERROR"],
  ["0", 400, "VALIDATION_ERROR"],
  ["%zz", 400, "VALIDATION_ERROR"],
  ["999", 404, "NOT_FOUND"],
])("a reset with the id %s gives %i", async (id, status, code) => {
  const { app, adminCookie } = await createTestShop();

  const response = await resetPassword(app, adminCookie, id, {
    password: newPassword,
  });

  expect(response.status).toBe(status);
  expect(response.body).toMatchObject({ error: { code } });
});

test("staff cannot reset any password, also not their own", async () => {
  const { app, adminCookie, staffCookie } = await createTestShop();

  for (const [id, body] of [
    [ADMIN_ID, { password: newPassword }],
    [STAFF_ID, { password: newPassword }],
    ["abc", {}],
  ] as const) {
    const response = await resetPassword(app, staffCookie, id, body);
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ error: { code: "FORBIDDEN" } });
  }
  expect((await getMe(app, adminCookie)).status).toBe(200);
  expect((await getMe(app, staffCookie)).status).toBe(200);
  expect(await tryLogin(app, oldPassword)).toBe(200);
  expect(await tryLogin(app, oldPassword, adminInput.email)).toBe(200);
});

test("a reset for a deactivated employee does not reactivate them", async () => {
  const { app, adminCookie } = await createTestShop();
  await updateEmployee(app, adminCookie, STAFF_ID, { isActive: false });

  const response = await resetPassword(app, adminCookie, STAFF_ID, {
    password: newPassword,
  });

  expect(response.status).toBe(204);
  expect(await tryLogin(app, newPassword)).toBe(401);
  await updateEmployee(app, adminCookie, STAFF_ID, { isActive: true });
  expect(await tryLogin(app, newPassword)).toBe(200);
  expect(await tryLogin(app, oldPassword)).toBe(401);
});

test("the password stays the same if the sessions cannot be deleted", async () => {
  captureOutput();
  const { app, db, adminCookie, staffCookie } = await createTestShop();
  db.$client.exec(`
    CREATE TRIGGER fail_delete BEFORE DELETE ON sessions
    BEGIN SELECT RAISE(ABORT, 'delete failed on purpose'); END
  `);

  const response = await resetPassword(app, adminCookie, STAFF_ID, {
    password: newPassword,
  });

  expect(response.status).toBe(500);
  expect((await getMe(app, staffCookie)).status).toBe(200);
  expect(await tryLogin(app, oldPassword)).toBe(200);
  expect(await tryLogin(app, newPassword)).toBe(401);
});

test("passwords and hashes are absent from the responses and logs of a reset, also after an unexpected error", async () => {
  const getOutput = captureOutput();
  const { app, db, adminCookie } = await createTestShop();
  const shortPassword = "too-short-pass";

  const responses = [
    await resetPassword(app, adminCookie, STAFF_ID, {
      password: shortPassword,
    }),
    await request(app)
      .put(`/employees/${STAFF_ID}/password`)
      .set("Cookie", adminCookie)
      .type("json")
      .send(`{"password":"${newPassword}"`),
    await resetPassword(app, adminCookie, STAFF_ID, { password: newPassword }),
    await resetPassword(app, adminCookie, ADMIN_ID, { password: newPassword }),
    await resetPassword(app, adminCookie, 999, { password: newPassword }),
  ];
  db.$client.exec(`
    CREATE TRIGGER fail_update BEFORE UPDATE ON employees
    BEGIN SELECT RAISE(ABORT, 'update failed on purpose'); END
  `);
  responses.push(
    await resetPassword(app, adminCookie, STAFF_ID, { password: newPassword }),
  );

  expect(responses.map(({ status }) => status)).toEqual([
    400, 400, 204, 409, 404, 500,
  ]);
  const stored = db.select({ hash: employees.passwordHash }).from(employees);
  const hashes = stored.all().map(({ hash }) => hash);
  expect(hashes).toHaveLength(2);
  const output = getOutput();
  expect(output).toContain("update failed on purpose");
  for (const text of [...responses.map((response) => response.text), output]) {
    expect(text).not.toContain(newPassword);
    expect(text).not.toContain(shortPassword);
    expect(text).not.toContain("$argon2id$");
    for (const hash of hashes) expect(text).not.toContain(hash);
  }
});
