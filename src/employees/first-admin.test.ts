import { expect, onTestFinished, test } from "vitest";
import { passwordHasher } from "../auth/password-hasher.ts";
import { closeDatabase, openDatabase } from "../db/database.ts";
import { employees } from "../db/schema.ts";
import { createTestDatabase } from "../testing/test-database.ts";
import { createFirstAdmin, FirstAdminError } from "./first-admin.ts";

const input = {
  name: "Olena Koval",
  email: "olena@shop.example",
  password: "correct horse battery staple",
};

test("creates an active admin with the email in lower case", async () => {
  const db = createTestDatabase();
  const before = Date.now();

  await createFirstAdmin(db, { ...input, email: "Olena@Shop.Example" });

  const [admin, ...others] = db.select().from(employees).all();
  expect(others).toEqual([]);
  expect(admin).toMatchObject({
    name: "Olena Koval",
    email: "olena@shop.example",
    role: "admin",
    isActive: true,
  });
  expect(admin?.createdAt.getTime()).toBeGreaterThanOrEqual(before);
  expect(admin?.createdAt.getTime()).toBeLessThanOrEqual(Date.now());
});

test.each([
  ["an empty name", { name: "" }, "name"],
  ["a blank name", { name: "   " }, "name"],
  ["a name of 101 characters", { name: "a".repeat(101) }, "name"],
  ["an empty email", { email: "" }, "email"],
  ["a malformed email", { email: "olena.shop.example" }, "email"],
  ["a password of 14 code points", { password: "a".repeat(14) }, "password"],
  ["a password of 129 code points", { password: "a".repeat(129) }, "password"],
  [
    "a password of 14 code points in 28 UTF-16 code units",
    { password: "🔑".repeat(14) },
    "password",
  ],
  [
    "a password with an unpaired surrogate",
    { password: "\ud800".repeat(15) },
    "password",
  ],
])("rejects %s and creates nothing", async (_case, invalid, field) => {
  const db = createTestDatabase();

  await expect(createFirstAdmin(db, { ...input, ...invalid })).rejects.toThrow(
    new RegExp(`^${field} must `),
  );

  expect(db.select().from(employees).all()).toEqual([]);
});

test("names every wrong field and does not repeat the submitted values", async () => {
  const db = createTestDatabase();
  const invalid = { name: "", email: "wrong-email", password: "short-secret" };

  const error = await createFirstAdmin(db, invalid).catch((e: unknown) => e);

  expect(error).toBeInstanceOf(FirstAdminError);
  const { message } = error as FirstAdminError;
  expect(message).toMatch(/name must .*\n.*email must .*\n.*password must /);
  expect(message).not.toContain("wrong-email");
  expect(message).not.toContain("short-secret");
});

test.each([
  ["15 code points", "a".repeat(15)],
  ["128 code points", "a".repeat(128)],
  ["128 code points in 256 UTF-16 code units", "🔑".repeat(128)],
])("accepts a password of %s", async (_case, password) => {
  const db = createTestDatabase();

  await createFirstAdmin(db, { ...input, password });

  const [admin] = db.select().from(employees).all();
  expect(await passwordHasher.verify(password, admin!.passwordHash)).toBe(true);
});

test.each(["a", "a".repeat(100)])("accepts the name %j", async (name) => {
  const db = createTestDatabase();

  await createFirstAdmin(db, { ...input, name });

  expect(db.select().from(employees).all()).toMatchObject([{ name }]);
});

test("keeps the spaces around the password", async () => {
  const db = createTestDatabase();
  const password = `  ${input.password} `;

  await createFirstAdmin(db, { ...input, password });

  const { passwordHash } = db.select().from(employees).all()[0]!;
  expect(await passwordHasher.verify(password, passwordHash)).toBe(true);
  expect(await passwordHasher.verify(input.password, passwordHash)).toBe(false);
});

test("creates another admin when employees already exist", async () => {
  const db = createTestDatabase();
  await createFirstAdmin(db, input);

  await createFirstAdmin(db, { ...input, email: "taras@shop.example" });

  expect(db.select().from(employees).all()).toMatchObject([
    { email: "olena@shop.example", role: "admin", isActive: true },
    { email: "taras@shop.example", role: "admin", isActive: true },
  ]);
});

test.each(["olena@shop.example", "OLENA@shop.example"])(
  "rejects the taken email %s and creates nothing",
  async (email) => {
    const db = createTestDatabase();
    await createFirstAdmin(db, input);

    await expect(
      createFirstAdmin(db, { ...input, name: "Taras Bondar", email }),
    ).rejects.toThrow(new FirstAdminError("email is already taken"));

    expect(db.select().from(employees).all()).toMatchObject([
      { name: "Olena Koval" },
    ]);
  },
);

test("explains that the migrations are not applied", async () => {
  const db = openDatabase(":memory:");
  onTestFinished(() => {
    closeDatabase(db);
  });

  await expect(createFirstAdmin(db, input)).rejects.toThrow(
    new FirstAdminError(
      "The database has no employees table. Run `npm run db:migrate` first",
    ),
  );
});
