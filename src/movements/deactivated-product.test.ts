import { expect, test } from "vitest";
import { startRequest } from "../testing/hold-body.ts";
import {
  createProduct,
  createTestShop,
  getMovements,
  getStock,
  recordReceipt,
  recordWriteOff,
  updateProduct,
} from "../testing/test-app.ts";

const productDeactivated = {
  error: {
    code: "PRODUCT_DEACTIVATED",
    message: "The product is deactivated",
  },
};

/** A shop with one active product in pieces that has no movements. */
async function createShopWithProduct() {
  const shop = await createTestShop();
  await createProduct(shop.app, shop.adminCookie, {
    name: "Box",
    sku: "BX-1",
    unit: "pcs",
  });
  return shop;
}

test.each([
  ["a receipt", recordReceipt, 1],
  ["a receipt of the maximum quantity", recordReceipt, 1000000],
  ["a receipt that does not fit the unit", recordReceipt, 0.5],
  // Not INSUFFICIENT_STOCK, although the stock is 0.
  ["a write-off", recordWriteOff, 1],
])(
  "%s for a deactivated product is rejected and not recorded",
  async (_case, record, quantity) => {
    const { app, adminCookie, staffCookie } = await createShopWithProduct();
    await recordReceipt(app, staffCookie, 1, { quantity: 2 });
    await recordWriteOff(app, staffCookie, 1, { quantity: 2 });
    const before = await getMovements(app, staffCookie, 1);
    await updateProduct(app, adminCookie, 1, { isActive: false });

    for (const cookie of [staffCookie, adminCookie]) {
      const response = await record(app, cookie, 1, { quantity });

      expect(response.status).toBe(409);
      expect(response.body).toEqual(productDeactivated);
    }
    expect(await getStock(app, staffCookie)).toBe(0);
    const after = await getMovements(app, staffCookie, 1);
    expect(after.body).toEqual(before.body);
  },
);

test("a deactivation while the body arrives stops the receipt", async () => {
  const { app, adminCookie, staffCookie } = await createShopWithProduct();

  const held = await startRequest(
    app,
    staffCookie,
    "POST",
    "/products/1/receipts",
  );
  const update = await updateProduct(app, adminCookie, 1, { isActive: false });
  expect(update.status).toBe(200);
  const response = await held.sendBody({ quantity: 1 });

  expect(response.status).toBe(409);
  expect(response.body).toEqual(productDeactivated);
  expect(await getStock(app, staffCookie)).toBe(0);
  expect((await getMovements(app, staffCookie, 1)).body).toEqual([]);
});
