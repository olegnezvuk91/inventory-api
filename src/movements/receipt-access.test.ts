import request from "supertest";
import { expect, test } from "vitest";
import { startRequest } from "../testing/hold-body.ts";
import {
  createProduct,
  createTestShop,
  getProduct,
  updateEmployee,
} from "../testing/test-app.ts";

const STAFF_ID = 2;

test("recording a receipt needs a session", async () => {
  const { app, adminCookie } = await createTestShop();
  await createProduct(app, adminCookie);

  const response = await request(app)
    .post("/products/1/receipts")
    .send({ quantity: 1 });

  expect(response.status).toBe(401);
  expect(response.body).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
});

test.each(["logout", "deactivation"])(
  "a %s of the employee while the body arrives stops the receipt",
  async (reason) => {
    const { app, adminCookie, staffCookie } = await createTestShop();
    await createProduct(app, adminCookie);

    const held = await startRequest(
      app,
      staffCookie,
      "POST",
      "/products/1/receipts",
    );
    const ended =
      reason === "logout"
        ? await request(app).post("/auth/logout").set("Cookie", staffCookie)
        : await updateEmployee(app, adminCookie, STAFF_ID, { isActive: false });
    expect(ended.ok).toBe(true);
    const response = await held.sendBody({ quantity: 1 });

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
    expect((await getProduct(app, adminCookie, 1)).body).toMatchObject({
      stock: 0,
    });
  },
);
