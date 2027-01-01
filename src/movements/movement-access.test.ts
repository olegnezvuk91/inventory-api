import request from "supertest";
import { describe, expect, test } from "vitest";
import { startRequest } from "../testing/hold-body.ts";
import {
  createProduct,
  createTestShop,
  getProduct,
  recordReceipt,
  updateEmployee,
} from "../testing/test-app.ts";

const STAFF_ID = 2;

/** A shop with one product that has a stock of 5. */
async function createShopWithStock() {
  const shop = await createTestShop();
  await createProduct(shop.app, shop.adminCookie);
  await recordReceipt(shop.app, shop.adminCookie, 1, { quantity: 5 });
  return shop;
}

describe.each(["/products/1/receipts", "/products/1/write-offs"])(
  "POST %s",
  (path) => {
    test("needs a session", async () => {
      const { app, adminCookie } = await createShopWithStock();

      const response = await request(app).post(path).send({ quantity: 1 });

      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({
        error: { code: "UNAUTHENTICATED" },
      });
      expect((await getProduct(app, adminCookie, 1)).body).toMatchObject({
        stock: 5,
      });
    });

    test.each(["logout", "deactivation"])(
      "records nothing after a %s of the employee while the body arrives",
      async (reason) => {
        const { app, adminCookie, staffCookie } = await createShopWithStock();

        const held = await startRequest(app, staffCookie, "POST", path);
        const ended =
          reason === "logout"
            ? await request(app).post("/auth/logout").set("Cookie", staffCookie)
            : await updateEmployee(app, adminCookie, STAFF_ID, {
                isActive: false,
              });
        expect(ended.ok).toBe(true);
        const response = await held.sendBody({ quantity: 1 });

        expect(response.status).toBe(401);
        expect(response.body).toMatchObject({
          error: { code: "UNAUTHENTICATED" },
        });
        expect((await getProduct(app, adminCookie, 1)).body).toMatchObject({
          stock: 5,
        });
      },
    );
  },
);
