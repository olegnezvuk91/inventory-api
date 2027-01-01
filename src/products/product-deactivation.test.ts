import request from "supertest";
import { expect, test } from "vitest";
import { startRequest } from "../testing/hold-body.ts";
import {
  createProduct,
  createTestShop,
  getMovements,
  getProduct,
  recordReceipt,
  recordWriteOff,
  updateProduct,
} from "../testing/test-app.ts";

/** A shop with flour (id 1, FL-1) and sugar (id 2, SU-1), both in kg. */
async function createShopWithProducts() {
  const shop = await createTestShop();
  const flour = await createProduct(shop.app, shop.adminCookie);
  await createProduct(shop.app, shop.adminCookie, {
    name: "Sugar",
    sku: "SU-1",
    unit: "kg",
  });
  return { ...shop, flour: flour.body as object };
}

test("an admin deactivates and reactivates a product without movements", async () => {
  const { app, adminCookie, flour } = await createShopWithProducts();

  // Each value twice, because repeating the current one is accepted.
  for (const isActive of [true, false, false, true]) {
    const response = await updateProduct(app, adminCookie, 1, { isActive });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...flour, isActive });
    const stored = await getProduct(app, adminCookie, 1);
    expect(stored.body).toEqual(response.body);
  }
  expect((await getProduct(app, adminCookie, 2)).body).toMatchObject({
    isActive: true,
  });
});

test.each([
  ["text", "false"],
  ["a number", 0],
  ["null", null],
])("a status that is %s gives 400", async (_case, isActive) => {
  const { app, adminCookie, flour } = await createShopWithProducts();

  const response = await updateProduct(app, adminCookie, 1, {
    name: "Changed",
    isActive,
  });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: {
      code: "VALIDATION_ERROR",
      message: "isActive must be true or false",
    },
  });
  expect((await getProduct(app, adminCookie, 1)).body).toEqual(flour);
});

test("a product with stock cannot be deactivated", async () => {
  const { app, adminCookie, flour } = await createShopWithProducts();
  await recordReceipt(app, adminCookie, 1, { quantity: 0.001 });

  const response = await updateProduct(app, adminCookie, 1, {
    name: "Changed",
    sku: "FL-2",
    isActive: false,
  });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: {
      code: "PRODUCT_HAS_STOCK",
      message: "A product with stock cannot be deactivated",
    },
  });
  expect((await getProduct(app, adminCookie, 1)).body).toEqual({
    ...flour,
    stock: 0.001,
  });
});

test.each([
  [
    "a locked unit before the stock and a taken SKU",
    { unit: "pcs" },
    "UNIT_LOCKED",
  ],
  ["the stock before a taken SKU", {}, "PRODUCT_HAS_STOCK"],
])("a change reports %s", async (_case, extra, code) => {
  const { app, adminCookie, flour } = await createShopWithProducts();
  await recordReceipt(app, adminCookie, 1, { quantity: 2 });

  const response = await updateProduct(app, adminCookie, 1, {
    name: "Changed",
    sku: "SU-1",
    isActive: false,
    ...extra,
  });

  expect(response.status).toBe(409);
  expect(response.body).toMatchObject({ error: { code } });
  expect((await getProduct(app, adminCookie, 1)).body).toEqual({
    ...flour,
    stock: 2,
  });
});

test("a receipt while the body arrives stops the deactivation", async () => {
  const { app, adminCookie, staffCookie, flour } =
    await createShopWithProducts();

  const held = await startRequest(app, adminCookie, "PATCH", "/products/1");
  const receipt = await recordReceipt(app, staffCookie, 1, { quantity: 2 });
  expect(receipt.status).toBe(201);
  const response = await held.sendBody({ isActive: false });

  expect(response.status).toBe(409);
  expect(response.body).toMatchObject({ error: { code: "PRODUCT_HAS_STOCK" } });
  expect((await getProduct(app, adminCookie, 1)).body).toEqual({
    ...flour,
    stock: 2,
  });
});

test("a status change of a product that does not exist gives 404", async () => {
  const { app, adminCookie } = await createShopWithProducts();

  for (const isActive of [false, true]) {
    const response = await updateProduct(app, adminCookie, 999, { isActive });

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ error: { code: "NOT_FOUND" } });
  }
});

test("a deactivated product stays visible and gets its history back after reactivation", async () => {
  const { app, adminCookie, staffCookie, flour } =
    await createShopWithProducts();
  await recordReceipt(app, staffCookie, 1, { quantity: 2 });
  await recordWriteOff(app, staffCookie, 1, { quantity: 2 });
  await recordReceipt(app, staffCookie, 2, { quantity: 5 });
  const history = await getMovements(app, staffCookie, 1);
  expect(history.body).toHaveLength(2);

  const deactivation = await updateProduct(app, adminCookie, 1, {
    isActive: false,
  });

  const deactivated = { ...flour, isActive: false, stock: 0 };
  expect(deactivation.status).toBe(200);
  expect(deactivation.body).toEqual(deactivated);
  const list = await request(app).get("/products").set("Cookie", staffCookie);
  expect(list.body).toEqual([
    deactivated,
    expect.objectContaining({ id: 2, isActive: true, stock: 5 }),
  ]);
  const one = await getProduct(app, staffCookie, 1);
  expect(one.status).toBe(200);
  expect(one.body).toEqual(deactivated);
  const whileDeactivated = await getMovements(app, staffCookie, 1);
  expect(whileDeactivated.status).toBe(200);
  expect(whileDeactivated.body).toEqual(history.body);

  const reactivation = await updateProduct(app, adminCookie, 1, {
    isActive: true,
  });
  const receipt = await recordReceipt(app, staffCookie, 1, { quantity: 1 });

  expect(reactivation.status).toBe(200);
  expect(reactivation.body).toEqual(flour);
  expect(receipt.status).toBe(201);
  expect((await getMovements(app, staffCookie, 1)).body).toEqual([
    receipt.body,
    ...(history.body as object[]),
  ]);
});

test("the name and the SKU of a deactivated product can change", async () => {
  const { app, adminCookie, flour } = await createShopWithProducts();
  await updateProduct(app, adminCookie, 1, { isActive: false });

  const response = await updateProduct(app, adminCookie, 1, {
    name: "Wheat flour",
    sku: "fl-2",
  });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    ...flour,
    name: "Wheat flour",
    sku: "FL-2",
    isActive: false,
  });
});

test("the SKU of a deactivated product stays taken", async () => {
  const { app, adminCookie } = await createShopWithProducts();
  await updateProduct(app, adminCookie, 1, { isActive: false });

  const creation = await createProduct(app, adminCookie, {
    name: "New flour",
    sku: "fl-1",
    unit: "kg",
  });
  const change = await updateProduct(app, adminCookie, 2, { sku: "fl-1" });

  for (const response of [creation, change]) {
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "SKU_TAKEN" } });
  }
  const list = await request(app).get("/products").set("Cookie", adminCookie);
  expect(list.body).toMatchObject([{ sku: "FL-1" }, { sku: "SU-1" }]);
});
