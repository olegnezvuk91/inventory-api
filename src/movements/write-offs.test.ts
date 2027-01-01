import type { Express } from "express";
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
} from "../testing/test-app.ts";

const WRITE_OFFS_PATH = "/products/1/write-offs";

/**
 * A shop where product 1 has receipts of 0.1 and 0.2 kg, and product 2 is in
 * pieces and has no movements.
 */
async function createShopWithStock() {
  const shop = await createTestShop();
  const { app, adminCookie } = shop;
  await createProduct(app, adminCookie);
  await createProduct(app, adminCookie, {
    name: "Box",
    sku: "BX-1",
    unit: "pcs",
  });
  await recordReceipt(app, adminCookie, 1, { quantity: 0.1 });
  await recordReceipt(app, adminCookie, 1, { quantity: 0.2 });
  return shop;
}

async function getStock(app: Express, cookie: string, productId = 1) {
  const response = await getProduct(app, cookie, productId);
  return (response.body as { stock: number }).stock;
}

async function countMovements(app: Express, cookie: string, productId = 1) {
  const response = await getMovements(app, cookie, productId);
  return (response.body as unknown[]).length;
}

test("an admin and staff record write-offs and the stock shrinks to exactly zero", async () => {
  const { app, adminCookie, staffCookie } = await createShopWithStock();

  const first = await recordWriteOff(app, staffCookie, 1, {
    quantity: 0.1,
    note: " Sale ",
  });
  expect(await getStock(app, staffCookie)).toBe(0.2);
  const second = await recordWriteOff(app, adminCookie, 1, { quantity: 0.2 });

  expect(first.status).toBe(201);
  expect(first.body).toEqual({
    id: 3,
    type: "write_off",
    quantity: 0.1,
    note: "Sale",
    createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/) as string,
    employee: { id: 2, name: "Taras Bondar" },
  });
  expect(second.status).toBe(201);
  expect(second.body).toMatchObject({
    note: null,
    employee: { id: 1, name: "Olena Koval" },
  });
  const list = await request(app).get("/products").set("Cookie", staffCookie);
  expect(list.body).toMatchObject([
    { id: 1, stock: 0 },
    { id: 2, stock: 0 },
  ]);
  const history = await getMovements(app, staffCookie, 1, "?limit=2");
  expect(history.body).toEqual([second.body, first.body]);
});

test("the whole stock can be written off at once", async () => {
  const { app, staffCookie } = await createShopWithStock();

  const response = await recordWriteOff(app, staffCookie, 1, { quantity: 0.3 });

  expect(response.status).toBe(201);
  expect(await getStock(app, staffCookie)).toBe(0);
});

test.each([
  ["one thousandth more than the stock", 1, 0.301, "0.3 kg", 2],
  ["the maximum quantity", 1, 1000000, "0.3 kg", 2],
  ["a product without movements", 2, 1, "0 pcs", 0],
])(
  "a write-off of %s is rejected as a whole",
  async (_case, productId, quantity, stock, movementCount) => {
    const { app, staffCookie } = await createShopWithStock();
    const before = await getStock(app, staffCookie, productId);

    const response = await recordWriteOff(app, staffCookie, productId, {
      quantity,
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: {
        code: "INSUFFICIENT_STOCK",
        message: `The write-off is larger than the stock: ${stock}`,
      },
    });
    expect(await getStock(app, staffCookie, productId)).toBe(before);
    expect(await countMovements(app, staffCookie, productId)).toBe(
      movementCount,
    );
  },
);

test("a mistake is corrected with an opposite movement and both stay in the history", async () => {
  const { app, staffCookie } = await createShopWithStock();
  const mistake = await recordWriteOff(app, staffCookie, 1, { quantity: 0.2 });

  const correction = await recordReceipt(app, staffCookie, 1, {
    quantity: 0.2,
    note: "Correction: the sale was cancelled",
  });

  expect(correction.status).toBe(201);
  expect(await getStock(app, staffCookie)).toBe(0.3);
  const history = await getMovements(app, staffCookie, 1, "?limit=2");
  expect(history.body).toEqual([correction.body, mistake.body]);
});

test.each([
  ["a quantity of zero", 1, { quantity: 0 }, /^quantity must /],
  ["a negative quantity", 1, { quantity: -0.1 }, /^quantity must /],
  ["4 decimal places", 1, { quantity: 0.0001 }, /^quantity must /],
  ["a quantity in a string", 1, { quantity: "0.1" }, /^quantity must /],
  ["more than the maximum", 1, { quantity: 1000001 }, /^quantity must /],
  ["a fraction of a piece", 2, { quantity: 0.5 }, /whole number .* pcs$/],
  [
    "a note of 501 characters",
    1,
    { quantity: 0.1, note: "a".repeat(501) },
    /^note must /,
  ],
  [
    "an unknown field",
    1,
    { quantity: 0.1, employee: { id: 1 } },
    /fields: employee$/,
  ],
])(
  "a write-off with %s gives 400 and is not recorded",
  async (_case, productId, body, message) => {
    const { app, staffCookie } = await createShopWithStock();
    const before = await countMovements(app, staffCookie, productId);

    const response = await recordWriteOff(app, staffCookie, productId, body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: expect.stringMatching(message) as string,
      },
    });
    expect(await countMovements(app, staffCookie, productId)).toBe(before);
  },
);

test.each([
  ["999", 404, "NOT_FOUND", "Product not found"],
  ["abc", 400, "VALIDATION_ERROR", "id must be a positive integer"],
  ["%zz", 400, "VALIDATION_ERROR", "id must be a positive integer"],
])(
  "a write-off for the product id %s gives %i",
  async (id, status, code, message) => {
    const { app, staffCookie } = await createShopWithStock();

    const response = await recordWriteOff(app, staffCookie, id, {
      quantity: 1,
    });

    expect(response.status).toBe(status);
    expect(response.body).toEqual({ error: { code, message } });
  },
);

test("of two write-offs at once that are larger than the stock, the later one is rejected", async () => {
  const { app, adminCookie, staffCookie } = await createShopWithStock();

  const held = await startRequest(app, staffCookie, "POST", WRITE_OFFS_PATH);
  const first = await recordWriteOff(app, adminCookie, 1, { quantity: 0.2 });
  const later = await held.sendBody({ quantity: 0.2 });

  expect(first.status).toBe(201);
  expect(later.status).toBe(409);
  expect(later.body).toMatchObject({ error: { code: "INSUFFICIENT_STOCK" } });
  expect(await getStock(app, staffCookie)).toBe(0.1);
  expect(await countMovements(app, staffCookie)).toBe(3);
});
