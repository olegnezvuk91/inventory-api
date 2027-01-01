import { expect, test } from "vitest";
import {
  createProduct,
  createTestShop,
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

test.each([
  ["the name", { name: " Wheat flour " }, { name: "Wheat flour" }],
  ["the SKU", { sku: " fl-2 " }, { sku: "FL-2" }],
  ["the unit", { unit: "pcs" }, { unit: "pcs" }],
  [
    "all fields",
    { name: "Milk", sku: "MI-1", unit: "l" },
    { name: "Milk", sku: "MI-1", unit: "l" },
  ],
])("an admin changes %s and nothing else", async (_case, changes, expected) => {
  const { app, adminCookie, flour } = await createShopWithProducts();

  const response = await updateProduct(app, adminCookie, 1, changes);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ ...flour, ...expected });
  const stored = await getProduct(app, adminCookie, 1);
  expect(stored.body).toEqual(response.body);
  expect((await getProduct(app, adminCookie, 2)).body).toMatchObject({
    name: "Sugar",
    sku: "SU-1",
    unit: "kg",
  });
});

test("the name and the SKU can change after a movement", async () => {
  const { app, adminCookie, flour } = await createShopWithProducts();
  await recordReceipt(app, adminCookie, 1, { quantity: 1.5 });

  const response = await updateProduct(app, adminCookie, 1, {
    name: "Wheat flour",
    sku: "fl-2",
    unit: "kg",
  });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    ...flour,
    name: "Wheat flour",
    sku: "FL-2",
    stock: 1.5,
  });
});

test.each([
  ["with stock", 0.5],
  ["with zero stock", 1.5],
])(
  "the unit of a product with movements and %s is locked",
  async (_case, writeOff) => {
    const { app, adminCookie } = await createShopWithProducts();
    await recordReceipt(app, adminCookie, 1, { quantity: 1.5 });
    await recordWriteOff(app, adminCookie, 1, { quantity: writeOff });
    const before = await getProduct(app, adminCookie, 1);

    const response = await updateProduct(app, adminCookie, 1, {
      name: "Changed",
      unit: "pcs",
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: {
        code: "UNIT_LOCKED",
        message: "The unit cannot be changed after the first movement",
      },
    });
    expect((await getProduct(app, adminCookie, 1)).body).toEqual(before.body);
  },
);

test("movements of another product do not lock the unit", async () => {
  const { app, adminCookie } = await createShopWithProducts();
  await recordReceipt(app, adminCookie, 2, { quantity: 1 });

  const response = await updateProduct(app, adminCookie, 1, { unit: "pcs" });

  expect(response.status).toBe(200);
});

test("a locked unit is reported before a taken SKU", async () => {
  const { app, adminCookie } = await createShopWithProducts();
  await recordReceipt(app, adminCookie, 1, { quantity: 1.5 });
  const before = await getProduct(app, adminCookie, 1);

  const response = await updateProduct(app, adminCookie, 1, {
    name: "Changed",
    sku: "SU-1",
    unit: "pcs",
  });

  expect(response.status).toBe(409);
  expect(response.body).toMatchObject({ error: { code: "UNIT_LOCKED" } });
  expect((await getProduct(app, adminCookie, 1)).body).toEqual(before.body);
});

test.each(["SU-1", "su-1"])(
  "a change to the taken SKU %s changes nothing",
  async (sku) => {
    const { app, adminCookie, flour } = await createShopWithProducts();

    const response = await updateProduct(app, adminCookie, 1, {
      name: "Changed",
      sku,
      unit: "pcs",
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "SKU_TAKEN", message: "SKU is already taken" },
    });
    expect((await getProduct(app, adminCookie, 1)).body).toEqual(flour);
  },
);

test("a product can keep its own SKU in another letter case", async () => {
  const { app, adminCookie, flour } = await createShopWithProducts();

  const response = await updateProduct(app, adminCookie, 1, { sku: "fl-1" });

  expect(response.status).toBe(200);
  expect(response.body).toEqual(flour);
});

test.each([
  ["an empty object", {}, "body must have at least one field"],
  ["an array", [], "body must be a JSON object"],
  ["the stock", { stock: 5 }, "body has unknown fields: stock"],
  [
    "a valid and an unknown field",
    { name: "Changed", id: 9 },
    "body has unknown fields: id",
  ],
  ["a blank name", { name: " " }, "name must have 1 to 200 characters"],
  ["a name of null", { name: null }, "name must be a string"],
  [
    "a Cyrillic letter in the SKU",
    { name: "Changed", sku: "А-1" },
    "sku must have 1 to 50 characters: Latin letters, digits, -, _, . or /",
  ],
  ["an unknown unit", { unit: "box" }, "unit must be one of: pcs, kg, l, m"],
])("a change with %s gives 400", async (_case, body, message) => {
  const { app, adminCookie, flour } = await createShopWithProducts();

  const response = await updateProduct(app, adminCookie, 1, body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "VALIDATION_ERROR", message },
  });
  expect((await getProduct(app, adminCookie, 1)).body).toEqual(flour);
});

test("changing a product that does not exist gives 404", async () => {
  const { app, adminCookie } = await createShopWithProducts();

  // The unit too, because its check also needs the product.
  for (const body of [{ name: "X" }, { unit: "pcs" }]) {
    const response = await updateProduct(app, adminCookie, 999, body);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: "NOT_FOUND", message: "Product not found" },
    });
  }
});

test.each(["abc", "0", "1.5", "%zz"])(
  "an admin who changes a product with the invalid id %s gets 400",
  async (id) => {
    const { app, adminCookie } = await createShopWithProducts();

    const response = await updateProduct(app, adminCookie, id, { name: "X" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "id must be a positive integer",
      },
    });
  },
);
