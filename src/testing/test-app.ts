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

type Overrides = Partial<Omit<AppDependencies, "config">> & {
  config?: Partial<AppDependencies["config"]>;
};

/**
 * Creates an application with its own database for the calling test only.
 * The database has no employees.
 */
export function createTestApp({ config, ...overrides }: Overrides = {}): {
  app: Express;
  db: Database;
} {
  const db = createTestDatabase();
  const app = createApp({
    db,
    config: { cookieSecure: true, trustProxyHops: 0, ...config },
    passwordHasher,
    ...overrides,
  });
  return { app, db };
}

/** Like `createTestApp`, with an admin that has the details of `adminInput`. */
export async function createTestAppWithAdmin(
  overrides: Overrides = {},
): Promise<{ app: Express; db: Database }> {
  const testApp = createTestApp(overrides);
  await createFirstAdmin(testApp.db, adminInput);
  return testApp;
}

/**
 * Logs in as the admin, or as the employee with `email` and the same password.
 * Returns the value for the `Cookie` header. `cookie` is the value that the
 * client already has.
 */
export async function logIn(
  app: Express,
  { email = adminInput.email, cookie: currentCookie = "" } = {},
): Promise<string> {
  const response = await request(app)
    .post("/auth/login")
    .set("Cookie", currentCookie)
    .send({ email, password: adminInput.password });
  const [cookie = ""] = response.get("Set-Cookie") ?? [];
  // Cookie stores do not send a Secure cookie over HTTP, so pass it by hand.
  return cookie.split(";", 1)[0]!;
}

/** Requests the current employee with the value for the `Cookie` header. */
export function getMe(app: Express, cookie: string): request.Test {
  return request(app).get("/auth/me").set("Cookie", cookie);
}

/** The input for a staff employee, with the same password as the admin. */
export const staffInput = {
  name: "Taras Bondar",
  email: "taras@shop.example",
  role: "staff",
  password: adminInput.password,
};

/** Creates an employee through the API. `cookie` is the session of an admin. */
export function createEmployee(
  app: Express,
  cookie: string,
  body: object = staffInput,
): request.Test {
  return request(app).post("/employees").set("Cookie", cookie).send(body);
}

/** Changes an employee through the API. `cookie` is the session of an admin. */
export function updateEmployee(
  app: Express,
  cookie: string,
  id: number | string,
  body: object,
): request.Test {
  return request(app)
    .patch(`/employees/${id}`)
    .set("Cookie", cookie)
    .send(body);
}

/** Resets a password through the API. `cookie` is the session of an admin. */
export function resetPassword(
  app: Express,
  cookie: string,
  id: number | string,
  body: object,
): request.Test {
  return request(app)
    .put(`/employees/${id}/password`)
    .set("Cookie", cookie)
    .send(body);
}

/** Changes the own password through the API. */
export function changePassword(
  app: Express,
  cookie: string,
  body: object,
): request.Test {
  return request(app).put("/auth/password").set("Cookie", cookie).send(body);
}

/** An application with an admin and a staff employee, both logged in. */
export async function createTestShop(overrides: Overrides = {}) {
  const { app, db } = await createTestAppWithAdmin(overrides);
  const adminCookie = await logIn(app);
  await createEmployee(app, adminCookie);
  const staffCookie = await logIn(app, { email: staffInput.email });
  return { app, db, adminCookie, staffCookie };
}

/** The input for a product that is counted in kilograms. */
export const productInput = { name: "Flour", sku: "FL-1", unit: "kg" };

/** Creates a product through the API. `cookie` is the session of an admin. */
export function createProduct(
  app: Express,
  cookie: string,
  body: object = productInput,
): request.Test {
  return request(app).post("/products").set("Cookie", cookie).send(body);
}

/** Changes a product through the API. `cookie` is the session of an admin. */
export function updateProduct(
  app: Express,
  cookie: string,
  id: number | string,
  body: object,
): request.Test {
  return request(app).patch(`/products/${id}`).set("Cookie", cookie).send(body);
}

/** Records a receipt through the API. `cookie` is the session of an employee. */
export function recordReceipt(
  app: Express,
  cookie: string,
  productId: number | string,
  body: object,
): request.Test {
  return request(app)
    .post(`/products/${productId}/receipts`)
    .set("Cookie", cookie)
    .send(body);
}

/** Views one product through the API. */
export function getProduct(
  app: Express,
  cookie: string,
  id: number,
): request.Test {
  return request(app).get(`/products/${id}`).set("Cookie", cookie);
}

/** The stock of one product, as the API shows it. */
export async function getStock(
  app: Express,
  cookie: string,
  productId = 1,
): Promise<number> {
  const response = await getProduct(app, cookie, productId);
  return (response.body as { stock: number }).stock;
}

/** Views the movements of one product. `query` starts with "?" if it is set. */
export function getMovements(
  app: Express,
  cookie: string,
  productId: number | string,
  query = "",
): request.Test {
  return request(app)
    .get(`/products/${productId}/movements${query}`)
    .set("Cookie", cookie);
}

/** Records a write-off through the API. `cookie` is the session of an employee. */
export function recordWriteOff(
  app: Express,
  cookie: string,
  productId: number | string,
  body: object,
): request.Test {
  return request(app)
    .post(`/products/${productId}/write-offs`)
    .set("Cookie", cookie)
    .send(body);
}
