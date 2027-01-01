import type { Express } from "express";
import request from "supertest";
import { createApp, type AppDependencies } from "../app.ts";
import { passwordHasher } from "../auth/password-hasher.ts";
import type { Database } from "../db/database.ts";
import { createFirstAdmin } from "../employees/first-admin.ts";
import { createTestDatabase } from "./test-database.ts";

export const adminInput = {
  name: "Olena Koval",
  email: "olena@shop.example",
  password: "correct horse battery staple",
};

/**
 * Creates an application with its own database for the calling test only.
 * The database has no employees.
 */
export function createTestApp(overrides: Partial<AppDependencies> = {}): {
  app: Express;
  db: Database;
} {
  const db = createTestDatabase();
  const app = createApp({
    db,
    config: { cookieSecure: true },
    passwordHasher,
    ...overrides,
  });
  return { app, db };
}

/** Like `createTestApp`, with an admin that has the details of `adminInput`. */
export async function createTestAppWithAdmin(
  overrides: Partial<AppDependencies> = {},
): Promise<{ app: Express; db: Database }> {
  const testApp = createTestApp(overrides);
  await createFirstAdmin(testApp.db, adminInput);
  return testApp;
}

/** Logs in as the admin and returns the value for the `Cookie` header. */
export async function logIn(app: Express): Promise<string> {
  const { email, password } = adminInput;
  const response = await request(app)
    .post("/auth/login")
    .send({ email, password });
  const [cookie = ""] = response.get("Set-Cookie") ?? [];
  // Cookie stores do not send a Secure cookie over HTTP, so pass it by hand.
  return cookie.split(";", 1)[0]!;
}
