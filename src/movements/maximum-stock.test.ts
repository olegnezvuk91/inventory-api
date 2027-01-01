import { sql } from "drizzle-orm";
import type { Express } from "express";
import { expect, test } from "vitest";
import type { Database } from "../db/database.ts";
import { startRequest } from "../testing/hold-body.ts";
import {
  createProduct,
  createTestShop,
  getMovements,
  getStock,
  recordReceipt,
  recordWriteOff,
} from "../testing/test-app.ts";

// Most requests sum a million movements, which is slow when all test files run
// at the same time.
const TIMEOUT_MS = 30_000;

const stockLimitExceeded = {
  error: {
    code: "STOCK_LIMIT_EXCEEDED",
    message: "The stock of a product can be at most 1000000000000 kg",
  },
};

/**
 * Inserts 999,999 receipts of 1,000,000 kg for product 1. This is the only
 * setup that bypasses the API: so many requests would take too long. Every row
 * is a valid receipt that the API could have recorded.
 */
function fillAlmostToMaximum(db: Database): void {
  db.run(sql`
    WITH RECURSIVE counter(n) AS (
      SELECT 1 UNION ALL SELECT n + 1 FROM counter WHERE n < 999999
    )
    INSERT INTO movements
      (product_id, type, quantity_thousandths, note, employee_id, created_at)
    SELECT 1, 'receipt', 1000000000, NULL, 1, ${Date.now()} FROM counter
  `);
}

/** A shop where product 1 in kilograms has a stock of 999,999,000,000. */
async function createShopNearMaximum() {
  const shop = await createTestShop();
  await createProduct(shop.app, shop.adminCookie);
  fillAlmostToMaximum(shop.db);
  return shop;
}

async function getNewestMovement(app: Express, cookie: string) {
  const response = await getMovements(app, cookie, 1, "?limit=1");
  return (response.body as unknown[])[0];
}

test(
  "receipts can reach the maximum stock but not exceed it",
  { timeout: TIMEOUT_MS },
  async () => {
    const { app, staffCookie } = await createShopNearMaximum();
    expect(await getStock(app, staffCookie)).toBe(999999000000);

    const toMaximum = await recordReceipt(app, staffCookie, 1, {
      quantity: 1000000,
    });
    expect(toMaximum.status).toBe(201);
    expect(await getStock(app, staffCookie)).toBe(1000000000000);

    const aboveMaximum = await recordReceipt(app, staffCookie, 1, {
      quantity: 0.001,
    });
    expect(aboveMaximum.status).toBe(409);
    expect(aboveMaximum.body).toEqual(stockLimitExceeded);
    expect(await getStock(app, staffCookie)).toBe(1000000000000);
    expect(await getNewestMovement(app, staffCookie)).toEqual(toMaximum.body);

    const writeOff = await recordWriteOff(app, staffCookie, 1, {
      quantity: 0.001,
    });
    expect(writeOff.status).toBe(201);
    expect(await getStock(app, staffCookie)).toBe(999999999999.999);

    const tooLarge = await recordReceipt(app, staffCookie, 1, {
      quantity: 0.002,
    });
    expect(tooLarge.status).toBe(409);
    expect(tooLarge.body).toEqual(stockLimitExceeded);
    expect(await getStock(app, staffCookie)).toBe(999999999999.999);
    expect(await getNewestMovement(app, staffCookie)).toEqual(writeOff.body);

    const fits = await recordReceipt(app, staffCookie, 1, { quantity: 0.001 });
    expect(fits.status).toBe(201);
    expect(await getStock(app, staffCookie)).toBe(1000000000000);
  },
);

test(
  "of two receipts at once that exceed the maximum stock, the later one is rejected",
  { timeout: TIMEOUT_MS },
  async () => {
    const { app, adminCookie, staffCookie } = await createShopNearMaximum();

    const held = await startRequest(
      app,
      staffCookie,
      "POST",
      "/products/1/receipts",
    );
    const first = await recordReceipt(app, adminCookie, 1, {
      quantity: 600000,
    });
    const later = await held.sendBody({ quantity: 600000 });

    expect(first.status).toBe(201);
    expect(later.status).toBe(409);
    expect(later.body).toEqual(stockLimitExceeded);
    expect(await getStock(app, staffCookie)).toBe(999999600000);
    expect(await getNewestMovement(app, staffCookie)).toEqual(first.body);
  },
);
