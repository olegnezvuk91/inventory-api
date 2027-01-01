import request from "supertest";
import { expect, test } from "vitest";
import { createFirstAdmin } from "../employees/first-admin.ts";
import { startRequest } from "../testing/hold-body.ts";
import {
  adminInput,
  createProduct,
  createTestShop,
  logIn,
  productInput,
  updateEmployee,
} from "../testing/test-app.ts";

const FIRST_ADMIN_ID = 1;

test.each([
  ["post", "/products"],
  ["get", "/products"],
  ["get", "/products/1"],
] as const)("%s %s needs a session", async (method, path) => {
  const { app, adminCookie } = await createTestShop();
  await createProduct(app, adminCookie);

  const response = await request(app)[method](path);

  expect(response.status).toBe(401);
  expect(response.body).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
});

test.each([
  ["a valid body", JSON.stringify(productInput)],
  ["an invalid body", '{"name":""}'],
  ["malformed JSON", '{"name": '],
])("staff cannot create a product with %s", async (_case, body) => {
  const { app, adminCookie, staffCookie } = await createTestShop();

  const response = await request(app)
    .post("/products")
    .set("Cookie", staffCookie)
    .type("json")
    .send(body);

  expect(response.status).toBe(403);
  expect(response.body).toMatchObject({ error: { code: "FORBIDDEN" } });
  const list = await request(app).get("/products").set("Cookie", adminCookie);
  expect(list.body).toEqual([]);
});

test("a logout while the body arrives stops the creation", async () => {
  const { app, adminCookie, staffCookie } = await createTestShop();

  const held = await startRequest(app, adminCookie, "POST", "/products");
  await request(app).post("/auth/logout").set("Cookie", adminCookie);
  const response = await held.sendBody(productInput);

  expect(response.status).toBe(401);
  expect(response.body).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
  const list = await request(app).get("/products").set("Cookie", staffCookie);
  expect(list.body).toEqual([]);
});

test.each([
  ["a deactivation", { isActive: false }, 401, "UNAUTHENTICATED"],
  ["a demotion", { role: "staff" }, 403, "FORBIDDEN"],
])(
  "%s of the admin while the body arrives stops the creation",
  async (_case, changes, status, code) => {
    const { app, db, adminCookie } = await createTestShop();
    const other = { ...adminInput, name: "Petro", email: "petro@shop.example" };
    await createFirstAdmin(db, other);
    const otherCookie = await logIn(app, { email: other.email });

    const held = await startRequest(app, adminCookie, "POST", "/products");
    const update = await updateEmployee(
      app,
      otherCookie,
      FIRST_ADMIN_ID,
      changes,
    );
    expect(update.status).toBe(200);
    const response = await held.sendBody(productInput);

    expect(response.status).toBe(status);
    expect(response.body).toMatchObject({ error: { code } });
    const list = await request(app).get("/products").set("Cookie", otherCookie);
    expect(list.body).toEqual([]);
  },
);
