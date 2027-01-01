import type { Express } from "express";
import request from "supertest";
import { expect, test, vi } from "vitest";
import type { Database } from "../db/database.ts";
import { employees } from "../db/schema.ts";
import { captureOutput } from "../testing/capture-output.ts";
import { startRequest } from "../testing/hold-body.ts";
import { createPausableHasher } from "../testing/pause-hashes.ts";
import {
  adminInput,
  changePassword,
  createTestAppWithAdmin,
  createTestShop,
  getMe,
  logIn,
  resetPassword,
  staffInput,
  updateEmployee,
} from "../testing/test-app.ts";
import { passwordHasher, type PasswordHasher } from "./password-hasher.ts";

const STAFF_ID = 2;
const currentPassword = staffInput.password;
const newPassword = "another long passphrase";
const wrongPassword = "wrong current password";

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

test.each(["admin", "staff"])(
  "%s replaces their password and keeps only the current session",
  async (role) => {
    const { app, adminCookie, staffCookie } = await createTestShop();
    const [cookie, colleagueCookie, email, colleagueEmail] =
      role === "admin"
        ? [adminCookie, staffCookie, adminInput.email, staffInput.email]
        : [staffCookie, adminCookie, staffInput.email, adminInput.email];
    const otherCookie = await logIn(app, { email });

    const response = await changePassword(app, cookie, {
      currentPassword,
      newPassword,
    });

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    expect((await getMe(app, cookie)).status).toBe(200);
    expect((await getMe(app, otherCookie)).status).toBe(401);
    expect(await tryLogin(app, currentPassword, email)).toBe(401);
    expect(await tryLogin(app, newPassword, email)).toBe(200);
    // The colleague had the same password, and keeps it and their session.
    expect((await getMe(app, colleagueCookie)).status).toBe(200);
    expect(await tryLogin(app, currentPassword, colleagueEmail)).toBe(200);
  },
);

test("a wrong current password changes nothing", async () => {
  const { app, staffCookie } = await createTestShop();
  const otherCookie = await logIn(app, { email: staffInput.email });

  const response = await changePassword(app, staffCookie, {
    currentPassword: wrongPassword,
    newPassword,
  });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: {
      code: "INVALID_CURRENT_PASSWORD",
      message: "Current password is incorrect",
    },
  });
  expect((await getMe(app, staffCookie)).status).toBe(200);
  expect((await getMe(app, otherCookie)).status).toBe(200);
  expect(await tryLogin(app, currentPassword)).toBe(200);
  expect(await tryLogin(app, newPassword)).toBe(401);
});

test("the spaces at both ends of both passwords are kept", async () => {
  const { app, staffCookie } = await createTestShop();
  const spaced = `  ${newPassword} `;
  await changePassword(app, staffCookie, {
    currentPassword,
    newPassword: spaced,
  });

  expect(await tryLogin(app, spaced)).toBe(200);
  expect(await tryLogin(app, newPassword)).toBe(401);
  const trimmed = await changePassword(app, staffCookie, {
    currentPassword: newPassword,
    newPassword: currentPassword,
  });
  expect(trimmed.body).toMatchObject({
    error: { code: "INVALID_CURRENT_PASSWORD" },
  });
});

// Every emoji here is one code point, but two UTF-16 code units.
test.each([
  ["15 letters", "a".repeat(15)],
  ["15 emoji", "🔑".repeat(15)],
  ["128 letters", "a".repeat(128)],
  ["128 emoji", "🔑".repeat(128)],
])("a new password of %s is accepted", async (_case, password) => {
  const { app, staffCookie } = await createTestShop();

  const response = await changePassword(app, staffCookie, {
    currentPassword,
    newPassword: password,
  });

  expect(response.status).toBe(204);
  expect(await tryLogin(app, password)).toBe(200);
});

test.each([
  ["14 letters", { newPassword: "s".repeat(14) }, "newPassword"],
  ["14 emoji", { newPassword: "🔑".repeat(14) }, "newPassword"],
  ["129 letters", { newPassword: "s".repeat(129) }, "newPassword"],
  ["129 emoji", { newPassword: "🔑".repeat(129) }, "newPassword"],
  ["no new password", { newPassword: undefined }, "newPassword"],
  ["no current password", { currentPassword: undefined }, "currentPassword"],
  ["an empty current password", { currentPassword: "" }, "currentPassword"],
  [
    "a current password of 129 letters",
    { currentPassword: "s".repeat(129) },
    "currentPassword",
  ],
])("%s is a validation error", async (_case, overrides, field) => {
  const { app, staffCookie } = await createTestShop();

  const response = await changePassword(app, staffCookie, {
    currentPassword,
    newPassword,
    ...overrides,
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
  expect(response.text).not.toMatch(/sss|🔑/);
  expect(await tryLogin(app, currentPassword)).toBe(200);
});

test("without a session the result is 401, also for an invalid body", async () => {
  const { app } = await createTestAppWithAdmin();

  for (const body of [{ currentPassword, newPassword }, {}]) {
    const response = await request(app).put("/auth/password").send(body);
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
  }
});

test("the password stays the same if the other sessions cannot be deleted", async () => {
  captureOutput();
  const { app, db, staffCookie } = await createTestShop();
  const otherCookie = await logIn(app, { email: staffInput.email });
  db.$client.exec(`
    CREATE TRIGGER fail_delete BEFORE DELETE ON sessions
    BEGIN SELECT RAISE(ABORT, 'delete failed on purpose'); END
  `);

  const response = await changePassword(app, staffCookie, {
    currentPassword,
    newPassword,
  });

  expect(response.status).toBe(500);
  expect((await getMe(app, otherCookie)).status).toBe(200);
  expect(await tryLogin(app, currentPassword)).toBe(200);
  expect(await tryLogin(app, newPassword)).toBe(401);
});

const revocations = [
  [
    "a logout",
    (app: Express, cookie: string) =>
      request(app).post("/auth/logout").set("Cookie", cookie),
  ],
  [
    "a deactivation",
    (app: Express, _cookie: string, adminCookie: string) =>
      updateEmployee(app, adminCookie, STAFF_ID, { isActive: false }),
  ],
  [
    "a password reset",
    (app: Express, _cookie: string, adminCookie: string) =>
      resetPassword(app, adminCookie, STAFF_ID, {
        password: "password from the admin",
      }),
  ],
] as const;

test.each(
  revocations.flatMap(
    ([name, revoke]) =>
      [
        [
          name,
          "the new password is hashed",
          newPassword,
          currentPassword,
          revoke,
        ],
        [
          name,
          "the correct password is verified",
          currentPassword,
          currentPassword,
          revoke,
        ],
        [
          name,
          "a wrong password is verified",
          wrongPassword,
          wrongPassword,
          revoke,
        ],
      ] as const,
  ),
)(
  "%s while %s gives 401 and changes nothing",
  async (_name, _stage, heldPassword, submittedPassword, revoke) => {
    const held = holdPassword(heldPassword);
    const { app, db, adminCookie, staffCookie } = await createTestShop({
      passwordHasher: held.hasher,
    });

    held.hold();
    // `Promise.all` sends the request at once.
    const change = Promise.all([
      changePassword(app, staffCookie, {
        currentPassword: submittedPassword,
        newPassword,
      }),
    ]);
    await held.started;
    expect((await revoke(app, staffCookie, adminCookie)).ok).toBe(true);
    const hashesBefore = readHashes(db);
    held.resume();

    const [response] = await change;
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
    expect(readHashes(db)).toEqual(hashesBefore);
  },
);

test("a logout while the body arrives gives 401 without hashing", async () => {
  const { hasher, pause, started } = createPausableHasher();
  const { app, staffCookie } = await createTestShop({ passwordHasher: hasher });

  const held = await startRequest(app, staffCookie, "PUT", "/auth/password");
  await request(app).post("/auth/logout").set("Cookie", staffCookie);
  pause();
  const response = await held.sendBody({ currentPassword, newPassword });

  expect(response.status).toBe(401);
  expect(started()).toBe(0);
});

test("of two parallel changes with the same current password, one succeeds", async () => {
  const { hasher, pause, resume, started } = createPausableHasher();
  const { app, staffCookie } = await createTestShop({ passwordHasher: hasher });
  const newPasswords = ["first new passphrase", "second new passphrase"];

  pause();
  const changes = Promise.all(
    newPasswords.map((password) =>
      changePassword(app, staffCookie, {
        currentPassword,
        newPassword: password,
      }).then((response) => response),
    ),
  );
  await vi.waitFor(() => {
    expect(started()).toBe(2);
  });
  resume();

  const responses = await changes;
  const winner = responses.findIndex(({ status }) => status === 204);
  expect(winner).not.toBe(-1);
  const loser = 1 - winner;
  expect(responses[loser]!.status).toBe(400);
  expect(responses[loser]!.body).toMatchObject({
    error: { code: "INVALID_CURRENT_PASSWORD" },
  });
  expect(await tryLogin(app, newPasswords[winner]!)).toBe(200);
  expect(await tryLogin(app, newPasswords[loser]!)).toBe(401);
  expect((await getMe(app, staffCookie)).status).toBe(200);
});

test("passwords and hashes are absent from responses and logs, also after an unexpected error", async () => {
  const getOutput = captureOutput();
  const { app, db, staffCookie } = await createTestShop();
  const hashes = readHashes(db);

  const responses = [
    await changePassword(app, staffCookie, {
      currentPassword,
      newPassword: "too-short-pass",
    }),
    await request(app)
      .put("/auth/password")
      .set("Cookie", staffCookie)
      .type("json")
      .send(`{"currentPassword":"${currentPassword}"`),
    await changePassword(app, staffCookie, {
      currentPassword: wrongPassword,
      newPassword,
    }),
    await changePassword(app, staffCookie, { currentPassword, newPassword }),
  ];
  hashes.push(...readHashes(db));
  db.$client.exec(`
    CREATE TRIGGER fail_update BEFORE UPDATE ON employees
    BEGIN SELECT RAISE(ABORT, 'update failed on purpose'); END
  `);
  responses.push(
    await changePassword(app, staffCookie, {
      currentPassword: newPassword,
      newPassword: currentPassword,
    }),
  );

  expect(responses.map(({ status }) => status)).toEqual([
    400, 400, 400, 204, 500,
  ]);
  const output = getOutput();
  expect(output).toContain("update failed on purpose");
  for (const text of [...responses.map((response) => response.text), output]) {
    for (const secret of [
      currentPassword,
      newPassword,
      wrongPassword,
      "too-short-pass",
      "$argon2id$",
      ...hashes,
    ]) {
      expect(text).not.toContain(secret);
    }
  }
});

function readHashes(db: Database): string[] {
  return db
    .select({ hash: employees.passwordHash })
    .from(employees)
    .orderBy(employees.id)
    .all()
    .map(({ hash }) => hash);
}

/**
 * Wraps the real hasher. After `hold`, calls with `heldPassword` wait until
 * `resume`. Calls with other passwords do not wait.
 */
function holdPassword(heldPassword: string) {
  const start = Promise.withResolvers<void>();
  const pause = Promise.withResolvers<void>();
  let isHolding = false;

  async function wait(password: string): Promise<void> {
    if (!isHolding || password !== heldPassword) return;
    start.resolve();
    await pause.promise;
  }

  const hasher: PasswordHasher = {
    async hash(password) {
      await wait(password);
      return passwordHasher.hash(password);
    },
    async verify(password, storedHash) {
      await wait(password);
      return passwordHasher.verify(password, storedHash);
    },
  };
  return {
    hasher,
    hold: () => {
      isHolding = true;
    },
    started: start.promise,
    resume: pause.resolve,
  };
}
