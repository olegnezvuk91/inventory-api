import request from "supertest";
import { expect, test } from "vitest";
import { createFirstAdmin } from "../employees/first-admin.ts";
import { startRequest } from "../testing/hold-body.ts";
import {
  adminInput,
  createProduct,
  createTestShop,
  getMovements,
  getProduct,
  logIn,
  recordReceipt,
  updateEmployee,
  updateProduct,
} from "../testing/test-app.ts";

const FIRST_ADMIN_ID = 1;

/** A shop with one product in kg that has no movements. */
async function createShopWithProduct() {
  const shop = await createTestShop();
  const product = await createProduct(shop.app, shop.adminCookie);
  return { ...shop, product: product.body as object };
}

test("changing a product needs a session", async () => {
  const { app, adminCookie, product } = await createShopWithProduct();

  const response = await request(app).patch("/products/1").send({ name: "X" });

  expect(response.status).toBe(401);
  expect(response.body).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
  expect((await getProduct(app, adminCookie, 1)).body).toEqual(product);
});

test.each([
  ["a valid body", "1", '{"name":"X"}'],
  ["an invalid body", "1", '{"name":""}'],
  ["malformed JSON", "1", '{"name": '],
  ["an invalid id", "abc", '{"name":"X"}'],
  ["an id that cannot be decoded", "%zz", '{"name":"X"}'],
  ["an unknown id", "999", '{"name":"X"}'],
])("staff cannot change a product with %s", async (_case, id, body) => {
  const { app, staffCookie, product } = await createShopWithProduct();

  const response = await request(app)
    .patch(`/products/${id}`)
    .set("Cookie", staffCookie)
    .type("json")
    .send(body);

  expect(response.status).toBe(403);
  expect(response.body).toMatchObject({ error: { code: "FORBIDDEN" } });
  expect((await getProduct(app, staffCookie, 1)).body).toEqual(product);
});

// Express ignores the letter case and a slash at the end of a path.
test.each(["/PRODUCTS/%zz", "/products/%zz/"])(
  "staff cannot change a product at %s",
  async (path) => {
    const { app, staffCookie } = await createShopWithProduct();

    const response = await request(app)
      .patch(path)
      .set("Cookie", staffCookie)
      .send({ name: "X" });

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ error: { code: "FORBIDDEN" } });
  },
);

test.each(["/products", "/products/1/receipts", "/products/1/unknown"])(
  "PATCH %s does not exist for staff and for an admin",
  async (path) => {
    const { app, adminCookie, staffCookie } = await createShopWithProduct();

    for (const cookie of [staffCookie, adminCookie]) {
      const response = await request(app)
        .patch(path)
        .set("Cookie", cookie)
        .send({ name: "X" });

      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ error: { code: "NOT_FOUND" } });
    }
  },
);

test("a logout while the body arrives stops the change", async () => {
  const { app, adminCookie, staffCookie, product } =
    await createShopWithProduct();

  const held = await startRequest(app, adminCookie, "PATCH", "/products/1");
  await request(app).post("/auth/logout").set("Cookie", adminCookie);
  const response = await held.sendBody({ name: "X" });

  expect(response.status).toBe(401);
  expect(response.body).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
  expect((await getProduct(app, staffCookie, 1)).body).toEqual(product);
});

test.each([
  ["a deactivation", { isActive: false }, 401, "UNAUTHENTICATED"],
  ["a demotion", { role: "staff" }, 403, "FORBIDDEN"],
])(
  "%s of the admin while the body arrives stops the change",
  async (_case, changes, status, code) => {
    const { app, db, adminCookie, product } = await createShopWithProduct();
    const other = { ...adminInput, name: "Petro", email: "petro@shop.example" };
    await createFirstAdmin(db, other);
    const otherCookie = await logIn(app, { email: other.email });

    const held = await startRequest(app, adminCookie, "PATCH", "/products/1");
    const update = await updateEmployee(
      app,
      otherCookie,
      FIRST_ADMIN_ID,
      changes,
    );
    expect(update.status).toBe(200);
    const response = await held.sendBody({ name: "X" });

    expect(response.status).toBe(status);
    expect(response.body).toMatchObject({ error: { code } });
    expect((await getProduct(app, otherCookie, 1)).body).toEqual(product);
  },
);

test("a first movement while the body arrives locks the unit", async () => {
  const { app, adminCookie, staffCookie, product } =
    await createShopWithProduct();

  const held = await startRequest(app, adminCookie, "PATCH", "/products/1");
  const receipt = await recordReceipt(app, staffCookie, 1, { quantity: 1.5 });
  expect(receipt.status).toBe(201);
  const response = await held.sendBody({ name: "X", unit: "pcs" });

  expect(response.status).toBe(409);
  expect(response.body).toMatchObject({ error: { code: "UNIT_LOCKED" } });
  expect((await getProduct(app, adminCookie, 1)).body).toEqual({
    ...product,
    stock: 1.5,
  });
});

test("a first receipt must fit a unit that changes while its body arrives", async () => {
  const { app, adminCookie, staffCookie } = await createShopWithProduct();

  const held = await startRequest(
    app,
    staffCookie,
    "POST",
    "/products/1/receipts",
  );
  const update = await updateProduct(app, adminCookie, 1, { unit: "pcs" });
  expect(update.status).toBe(200);
  const response = await held.sendBody({ quantity: 1.5 });

  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
  expect((await getMovements(app, adminCookie, 1)).body).toEqual([]);
});
