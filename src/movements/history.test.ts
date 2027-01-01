import type { Express } from "express";
import request from "supertest";
import { expect, test } from "vitest";
import {
  createProduct,
  createTestShop,
  getMovements,
  recordReceipt,
  updateEmployee,
} from "../testing/test-app.ts";

const STAFF_ID = 2;

/** A shop with two products and no movements. */
async function createShopWithProducts() {
  const shop = await createTestShop();
  await createProduct(shop.app, shop.adminCookie);
  await createProduct(shop.app, shop.adminCookie, {
    name: "Box",
    sku: "BX-1",
    unit: "pcs",
  });
  return shop;
}

/** Records receipts of product 1, one after another. */
async function recordReceipts(app: Express, cookie: string, count: number) {
  for (let i = 0; i < count; i++) {
    const { status } = await recordReceipt(app, cookie, 1, { quantity: 1 });
    expect(status).toBe(201);
  }
}

async function getIds(
  app: Express,
  cookie: string,
  query?: string,
): Promise<number[]> {
  const response = await getMovements(app, cookie, 1, query);
  expect(response.status).toBe(200);
  return (response.body as { id: number }[]).map(({ id }) => id);
}

/** The numbers from `first` down to `last`. */
function countDown(first: number, last: number): number[] {
  return Array.from({ length: first - last + 1 }, (_, i) => first - i);
}

test("an admin and staff see the movements of one product as they were recorded, newest first", async () => {
  const { app, adminCookie, staffCookie } = await createShopWithProducts();
  const first = await recordReceipt(app, staffCookie, 1, {
    quantity: 0.125,
    note: "Initial stock",
  });
  await recordReceipt(app, adminCookie, 2, { quantity: 7 });
  const third = await recordReceipt(app, adminCookie, 1, { quantity: 2 });

  for (const cookie of [adminCookie, staffCookie]) {
    const response = await getMovements(app, cookie, 1);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([third.body, first.body]);
    expect(response.text).not.toContain("@");
  }
});

test("a product without movements has an empty history", async () => {
  const { app, staffCookie } = await createShopWithProducts();
  await recordReceipt(app, staffCookie, 1, { quantity: 1 });

  const response = await getMovements(app, staffCookie, 2);

  expect(response.status).toBe(200);
  expect(response.body).toEqual([]);
});

test("the history shows the current name of a deactivated employee", async () => {
  const { app, adminCookie, staffCookie } = await createShopWithProducts();
  const receipt = await recordReceipt(app, staffCookie, 1, { quantity: 1 });
  const changes = { name: "Taras Melnyk", isActive: false };
  await updateEmployee(app, adminCookie, STAFF_ID, changes);

  const response = await getMovements(app, adminCookie, 1);

  expect(response.body).toEqual([
    {
      ...(receipt.body as object),
      employee: { id: STAFF_ID, name: "Taras Melnyk" },
    },
  ]);
});

test("a page has 50 movements by default and at most 200", async () => {
  const { app, staffCookie } = await createShopWithProducts();
  await recordReceipts(app, staffCookie, 201);

  expect(await getIds(app, staffCookie)).toEqual(countDown(201, 152));
  expect(await getIds(app, staffCookie, "?limit=1")).toEqual([201]);
  expect(await getIds(app, staffCookie, "?limit=200")).toEqual(
    countDown(201, 2),
  );
});

test("new movements do not shift the older pages", async () => {
  const { app, staffCookie } = await createShopWithProducts();
  await recordReceipts(app, staffCookie, 5);

  expect(await getIds(app, staffCookie, "?limit=2")).toEqual([5, 4]);
  await recordReceipts(app, staffCookie, 2);

  expect(await getIds(app, staffCookie, "?limit=2&before=4")).toEqual([3, 2]);
  expect(await getIds(app, staffCookie, "?limit=2&before=2")).toEqual([1]);
  expect(await getIds(app, staffCookie, "?limit=2&before=1")).toEqual([]);
  // The id in `before` does not have to exist.
  expect(await getIds(app, staffCookie, "?before=1000")).toEqual(
    countDown(7, 1),
  );
});

test.each([
  ...["0", "201", "-1", "1.5", "1e1", "abc", "", "5&limit=6"].map((value) => [
    `limit=${value}`,
    "limit must be an integer from 1 to 200",
  ]),
  ...["0", "-1", "1.5", "abc", "", "9007199254740993", "5&before=6"].map(
    (value) => [`before=${value}`, "before must be a positive integer"],
  ),
])("the query %s gives 400", async (query, message) => {
  const { app, staffCookie } = await createShopWithProducts();

  const response = await getMovements(app, staffCookie, 1, `?${query}`);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "VALIDATION_ERROR", message },
  });
});

test.each([
  ["999", 404, "NOT_FOUND", "Product not found"],
  ["abc", 400, "VALIDATION_ERROR", "id must be a positive integer"],
  ["%zz", 400, "VALIDATION_ERROR", "id must be a positive integer"],
])(
  "the history of the product id %s gives %i",
  async (id, status, code, message) => {
    const { app, staffCookie } = await createShopWithProducts();

    const response = await getMovements(app, staffCookie, id);

    expect(response.status).toBe(status);
    expect(response.body).toEqual({ error: { code, message } });
  },
);

test("viewing the history needs a session", async () => {
  const { app } = await createShopWithProducts();

  const response = await request(app).get("/products/1/movements");

  expect(response.status).toBe(401);
  expect(response.body).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
});
