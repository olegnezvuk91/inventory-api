import request from "supertest";
import { expect, test } from "vitest";
import {
  createProduct,
  createTestShop,
  getProduct,
  productInput,
  recordReceipt,
} from "../testing/test-app.ts";

const isoDate = expect.stringMatching(
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
) as string;

const piecesInput = { name: "Box", sku: "BX-1", unit: "pcs" };

/** A shop with product 1 in kilograms and product 2 in pieces. */
async function createShopWithProducts() {
  const shop = await createTestShop();
  await createProduct(shop.app, shop.adminCookie, productInput);
  await createProduct(shop.app, shop.adminCookie, piecesInput);
  return shop;
}

test("an admin and staff record receipts and the stock grows", async () => {
  const { app, adminCookie, staffCookie } = await createShopWithProducts();
  const before = Date.now();

  const first = await recordReceipt(app, staffCookie, 1, {
    quantity: 0.1,
    note: "Initial stock",
  });
  const second = await recordReceipt(app, adminCookie, 1, { quantity: 0.2 });

  expect(first.status).toBe(201);
  expect(first.body).toEqual({
    id: 1,
    type: "receipt",
    quantity: 0.1,
    note: "Initial stock",
    createdAt: isoDate,
    employee: { id: 2, name: "Taras Bondar" },
  });
  const { createdAt } = first.body as { createdAt: string };
  expect(Date.parse(createdAt)).toBeGreaterThanOrEqual(before);
  expect(second.status).toBe(201);
  expect(second.body).toMatchObject({
    id: 2,
    note: null,
    employee: { id: 1, name: "Olena Koval" },
  });
  expect((await getProduct(app, staffCookie, 1)).body).toMatchObject({
    stock: 0.3,
  });
  const list = await request(app).get("/products").set("Cookie", staffCookie);
  expect(list.body).toMatchObject([
    { id: 1, stock: 0.3 },
    { id: 2, stock: 0 },
  ]);
});

test.each([0.001, 1.001, 4.35, 999999.999, 1000000])(
  "a receipt of %d kg is recorded exactly",
  async (quantity) => {
    const { app, staffCookie } = await createShopWithProducts();

    const response = await recordReceipt(app, staffCookie, 1, { quantity });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ quantity });
    expect((await getProduct(app, staffCookie, 1)).body).toMatchObject({
      stock: quantity,
    });
  },
);

test.each(["l", "m"])("a receipt in %s can have decimals", async (unit) => {
  const { app, adminCookie } = await createTestShop();
  await createProduct(app, adminCookie, { ...productInput, unit });

  const response = await recordReceipt(app, adminCookie, 1, {
    quantity: 2.125,
  });

  expect(response.status).toBe(201);
  expect(response.body).toMatchObject({ quantity: 2.125 });
});

test.each([
  ["zero", 0],
  ["a negative number", -1],
  ["less than one thousandth", 0.0004],
  ["4 decimal places", 1.0001],
  ["4 decimal places that round up", 1.9999],
  ["4 decimal places near the maximum", 999999.9999],
  ["more than the maximum", 1000000.001],
  ["a number in a string", "5"],
  ["null", null],
  ["nothing", undefined],
])("a quantity of %s is rejected", async (_case, quantity) => {
  const { app, staffCookie } = await createShopWithProducts();

  const response = await recordReceipt(app, staffCookie, 1, { quantity });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: {
      code: "VALIDATION_ERROR",
      message: expect.stringMatching(/^quantity must [^;]*$/) as string,
    },
  });
  expect((await getProduct(app, staffCookie, 1)).body).toMatchObject({
    stock: 0,
  });
});

test("pieces are counted only in whole numbers", async () => {
  const { app, staffCookie } = await createShopWithProducts();

  const fraction = await recordReceipt(app, staffCookie, 2, { quantity: 1.5 });
  const whole = await recordReceipt(app, staffCookie, 2, { quantity: 10 });

  expect(fraction.status).toBe(400);
  expect(fraction.body).toEqual({
    error: {
      code: "VALIDATION_ERROR",
      message: "quantity must be a whole number for a product in pcs",
    },
  });
  expect(whole.status).toBe(201);
  expect((await getProduct(app, staffCookie, 2)).body).toMatchObject({
    stock: 10,
  });
});

test.each([
  ["500 code points", "🍞".repeat(500), "🍞".repeat(500)],
  ["500 characters and spaces around", ` ${"a".repeat(500)} `, "a".repeat(500)],
  ["an empty text", "", null],
  ["only spaces", "   ", null],
  ["null", null, null],
])("a note of %s is accepted", async (_case, note, expected) => {
  const { app, staffCookie } = await createShopWithProducts();

  const response = await recordReceipt(app, staffCookie, 1, {
    quantity: 1,
    note,
  });

  expect(response.status).toBe(201);
  expect(response.body).toMatchObject({ note: expected });
});

test.each([
  ["a note of 501 characters", { note: "a".repeat(501) }, /^note must /],
  ["a note that is not text", { note: 5 }, /^note must /],
  ["the field createdAt", { createdAt: "2001-01-01" }, /fields: createdAt$/],
  ["the field employee", { employee: { id: 1 } }, /fields: employee$/],
  ["the field unit", { unit: "kg" }, /fields: unit$/],
  ["the field notes", { notes: "typo" }, /fields: notes$/],
])(
  "a receipt with %s is rejected and not recorded",
  async (_case, extra, message) => {
    const { app, staffCookie } = await createShopWithProducts();

    const response = await recordReceipt(app, staffCookie, 1, {
      quantity: 1,
      ...extra,
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: expect.stringMatching(message) as string,
      },
    });
    expect((await getProduct(app, staffCookie, 1)).body).toMatchObject({
      stock: 0,
    });
  },
);

test.each([
  ["999", 404, "NOT_FOUND", "Product not found"],
  ["abc", 400, "VALIDATION_ERROR", "id must be a positive integer"],
  ["0", 400, "VALIDATION_ERROR", "id must be a positive integer"],
  ["%zz", 400, "VALIDATION_ERROR", "id must be a positive integer"],
])(
  "a receipt for the product id %s gives %i",
  async (id, status, code, message) => {
    const { app, staffCookie } = await createShopWithProducts();

    const response = await recordReceipt(app, staffCookie, id, { quantity: 1 });

    expect(response.status).toBe(status);
    expect(response.body).toEqual({ error: { code, message } });
  },
);

test("digits that JSON parsing loses are not detected", async () => {
  const { app, staffCookie } = await createShopWithProducts();

  const response = await request(app)
    .post("/products/1/receipts")
    .set("Cookie", staffCookie)
    .type("json")
    .send('{"quantity": 1.00000000000000000001}');

  expect(response.status).toBe(201);
  expect(response.body).toMatchObject({ quantity: 1 });
});
