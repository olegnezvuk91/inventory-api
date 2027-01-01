import type { Express } from "express";
import request from "supertest";
import { expect, test } from "vitest";
import {
  createProduct,
  createTestShop,
  productInput,
} from "../testing/test-app.ts";

const flour = {
  id: 1,
  name: "Flour",
  sku: "FL-1",
  unit: "kg",
  isActive: true,
  stock: 0,
  createdAt: expect.stringMatching(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
  ) as string,
};

function get(app: Express, path: string, cookie: string): request.Test {
  return request(app).get(path).set("Cookie", cookie);
}

test("an admin creates an active product with zero stock", async () => {
  const { app, adminCookie } = await createTestShop();

  const response = await createProduct(app, adminCookie);

  expect(response.status).toBe(201);
  expect(response.body).toEqual(flour);
});

test("an admin and staff list all products and view one", async () => {
  const { app, adminCookie, staffCookie } = await createTestShop();
  const sugar = { name: "Sugar", sku: "A-1", unit: "pcs" };
  await createProduct(app, adminCookie);
  await createProduct(app, adminCookie, sugar);

  for (const cookie of [adminCookie, staffCookie]) {
    const list = await get(app, "/products", cookie);
    const one = await get(app, "/products/1", cookie);

    expect(list.status).toBe(200);
    expect(list.body).toEqual([flour, { ...flour, ...sugar, id: 2 }]);
    expect(one.status).toBe(200);
    expect(one.body).toEqual(flour);
  }
});

test("two products can have the same name", async () => {
  const { app, adminCookie } = await createTestShop();
  await createProduct(app, adminCookie);

  const response = await createProduct(app, adminCookie, {
    ...productInput,
    sku: "FL-2",
  });

  expect(response.status).toBe(201);
});

test.each([
  ["a name of 1 character", { name: "a" }, { name: "a" }],
  ["a name of 200 code points", { name: "🍞".repeat(200) }, {}],
  ["spaces around the name", { name: "  Flour " }, { name: "Flour" }],
  ["a SKU of 1 character", { sku: "7" }, { sku: "7" }],
  ["a SKU of 50 characters", { sku: "A".repeat(50) }, {}],
  ["every allowed symbol in a SKU", { sku: "a-b_c.d/9" }, { sku: "A-B_C.D/9" }],
  ["spaces around the SKU", { sku: "  fl-1 " }, { sku: "FL-1" }],
  ["the unit pcs", { unit: "pcs" }, {}],
  ["the unit l", { unit: "l" }, {}],
  ["the unit m", { unit: "m" }, {}],
])("creation accepts %s", async (_case, input, expected) => {
  const { app, adminCookie } = await createTestShop();

  const response = await createProduct(app, adminCookie, {
    ...productInput,
    ...input,
  });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({ ...flour, ...input, ...expected });
  const stored = await get(app, "/products/1", adminCookie);
  expect(stored.body).toEqual(response.body);
});

test.each([
  ["an empty name", { name: "" }, "name"],
  ["a blank name", { name: "   " }, "name"],
  ["a name of 201 characters", { name: "a".repeat(201) }, "name"],
  ["a name that is not text", { name: 5 }, "name"],
  ["a missing name", { name: undefined }, "name"],
  ["an empty SKU", { sku: "" }, "sku"],
  ["a blank SKU", { sku: "   " }, "sku"],
  ["a SKU of 51 characters", { sku: "A".repeat(51) }, "sku"],
  ["a Cyrillic letter in a SKU", { sku: "А-1" }, "sku"],
  ["a letter that becomes Latin in upper case", { sku: "ı-1" }, "sku"],
  ["a space inside a SKU", { sku: "A 1" }, "sku"],
  ["a line break inside a SKU", { sku: "A\n1" }, "sku"],
  ["a missing SKU", { sku: undefined }, "sku"],
  ["an unknown unit", { unit: "box" }, "unit"],
  ["a unit in upper case", { unit: "KG" }, "unit"],
  ["a missing unit", { unit: undefined }, "unit"],
])(
  "creation rejects %s, names the field and creates nothing",
  async (_case, invalid, field) => {
    const { app, adminCookie } = await createTestShop();

    const response = await createProduct(app, adminCookie, {
      ...productInput,
      ...invalid,
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: expect.stringMatching(
          new RegExp(`^${field} must [^;]*$`),
        ) as string,
      },
    });
    expect((await get(app, "/products", adminCookie)).body).toEqual([]);
  },
);

test.each([
  ["isActive", { isActive: false }],
  ["stock", { stock: 5 }],
  ["id", { id: 500 }],
  ["createdAt", { createdAt: "2001-01-01T00:00:00.000Z" }],
  ["skew", { skew: "FL-1" }],
])(
  "creation rejects the unknown field %s and creates nothing",
  async (field, extra) => {
    const { app, adminCookie } = await createTestShop();

    const response = await createProduct(app, adminCookie, {
      ...productInput,
      ...extra,
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: `body has unknown fields: ${field}`,
      },
    });
    expect((await get(app, "/products", adminCookie)).body).toEqual([]);
  },
);

test.each(["FL-1", "fl-1", " Fl-1 "])(
  "creation rejects the taken SKU %j and creates nothing",
  async (sku) => {
    const { app, adminCookie } = await createTestShop();
    await createProduct(app, adminCookie);

    const response = await createProduct(app, adminCookie, {
      name: "Sugar",
      sku,
      unit: "kg",
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "SKU_TAKEN", message: "SKU is already taken" },
    });
    expect((await get(app, "/products", adminCookie)).body).toEqual([flour]);
  },
);

test.each(["abc", "0", "-1", "1.5", "9007199254740993", "%zz"])(
  "viewing a product with the invalid id %s gives 400",
  async (id) => {
    const { app, staffCookie } = await createTestShop();

    const response = await get(app, `/products/${id}`, staffCookie);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "id must be a positive integer",
      },
    });
  },
);

test("viewing a product that does not exist gives 404", async () => {
  const { app, staffCookie } = await createTestShop();

  const response = await get(app, "/products/999", staffCookie);

  expect(response.status).toBe(404);
  expect(response.body).toEqual({
    error: { code: "NOT_FOUND", message: "Product not found" },
  });
});
