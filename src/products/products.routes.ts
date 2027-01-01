import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import type { AppDependencies } from "../app.ts";
import { recheckAdmin, requireAdmin } from "../auth/require-admin.ts";
import { getCurrentSessionToken } from "../auth/require-session.ts";
import type { Database } from "../db/database.ts";
import { products } from "../db/schema.ts";
import { isUniqueConstraintError } from "../db/unique-constraint.ts";
import { HttpError } from "../http/errors.ts";
import { jsonBody, strictBodySchema, validateBody } from "../http/json-body.ts";
import { handleMalformedId, parseId } from "../http/path-id.ts";
import { hasMovements } from "../movements/has-movements.ts";
import { fromThousandths } from "../movements/quantity.ts";
import {
  getAllStockThousandths,
  getStockThousandths,
} from "../movements/stock.ts";
import { nameSchema, skuSchema, unitSchema } from "./product-rules.ts";

type Product = typeof products.$inferSelect;

const createProductSchema = strictBodySchema({
  name: nameSchema,
  sku: skuSchema,
  unit: unitSchema,
});

const updateProductSchema = createProductSchema
  .extend({ isActive: z.boolean("must be true or false") })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, {
    error: "must have at least one field",
    // A body with only unknown fields is not empty.
    when: ({ issues }) => issues.length === 0,
  });

type ProductChanges = z.output<typeof updateProductSchema>;

// Matches the same paths as "/products/:id", but without a parameter. Express
// decodes a parameter before the handlers run, so staff would get 400 for "%zz".
const PRODUCT_PATH = /^\/products\/[^/]+\/?$/i;

export function createProductsRouter({ db }: AppDependencies): Router {
  const router = Router();
  // Must stay first, before the body and the id are checked.
  router.patch(PRODUCT_PATH, requireAdmin);

  router.post("/products", requireAdmin, jsonBody, (req, res) => {
    const details = validateBody(createProductSchema, req.body);
    // Immediate, so that no other process can write between the check and the
    // insert.
    const product = db.transaction(
      (tx) => {
        recheckAdmin(tx, getCurrentSessionToken(res));
        return insertProduct(tx, details);
      },
      { behavior: "immediate" },
    );
    // A new product has no movements.
    res.status(201).json(toProductResponse(product, 0));
  });

  router.get("/products", (_req, res) => {
    const all = db.select().from(products).orderBy(products.id).all();
    const stocks = getAllStockThousandths(db);
    res.json(
      all.map((product) =>
        toProductResponse(product, stocks.get(product.id) ?? 0),
      ),
    );
  });

  router.get("/products/:id", (req, res) => {
    const product = db
      .select()
      .from(products)
      .where(eq(products.id, parseId(req.params.id)))
      .get();
    if (!product) throw productNotFound();
    res.json(toProductResponse(product, getStockThousandths(db, product.id)));
  });

  router.patch<{ id: string }>("/products/:id", jsonBody, (req, res) => {
    const id = parseId(req.params.id);
    const changes = validateBody(updateProductSchema, req.body);

    // Immediate, so that no other process can write between the checks and the
    // update.
    const changed = db.transaction(
      (tx) => {
        recheckAdmin(tx, getCurrentSessionToken(res));
        // If a request breaks several rules, the order decides the error.
        checkUnitChange(tx, id, changes.unit);
        checkDeactivation(tx, id, changes.isActive);
        const product = updateProduct(tx, id, changes);
        return toProductResponse(product, getStockThousandths(tx, id));
      },
      { behavior: "immediate" },
    );
    res.json(changed);
  });

  router.use("/products", handleMalformedId);

  return router;
}

function insertProduct(
  tx: Pick<Database, "insert">,
  values: typeof products.$inferInsert,
): Product {
  try {
    return tx.insert(products).values(values).returning().get();
  } catch (error) {
    throw explainWriteError(error);
  }
}

/** Keeps the meaning of the recorded quantities. */
function checkUnitChange(
  tx: Pick<Database, "select">,
  id: number,
  unit: ProductChanges["unit"],
): void {
  if (unit === undefined) return;
  const product = tx
    .select({ unit: products.unit })
    .from(products)
    .where(eq(products.id, id))
    .get();
  if (!product) throw productNotFound();
  if (unit !== product.unit && hasMovements(tx, id)) {
    throw new HttpError(
      409,
      "UNIT_LOCKED",
      "The unit cannot be changed after the first movement",
    );
  }
}

/** Keeps goods from being hidden in the warehouse. */
function checkDeactivation(
  tx: Pick<Database, "select">,
  id: number,
  isActive: ProductChanges["isActive"],
): void {
  // An unknown product has no stock. The update reports it.
  if (isActive === false && getStockThousandths(tx, id) > 0) {
    throw new HttpError(
      409,
      "PRODUCT_HAS_STOCK",
      "A product with stock cannot be deactivated",
    );
  }
}

function updateProduct(
  tx: Pick<Database, "update">,
  id: number,
  changes: ProductChanges,
): Product {
  let product: Product | undefined;
  try {
    product = tx
      .update(products)
      .set(changes)
      .where(eq(products.id, id))
      .returning()
      .get();
  } catch (error) {
    throw explainWriteError(error);
  }
  if (!product) throw productNotFound();
  return product;
}

function explainWriteError(error: unknown): unknown {
  // The SKU is the only unique column that a write sets.
  return isUniqueConstraintError(error)
    ? new HttpError(409, "SKU_TAKEN", "SKU is already taken")
    : error;
}

function productNotFound(): HttpError {
  return new HttpError(404, "NOT_FOUND", "Product not found");
}

/** Lists every field on purpose: a new column must not appear in responses. */
function toProductResponse(product: Product, stockThousandths: number) {
  return {
    id: product.id,
    name: product.name,
    sku: product.sku,
    unit: product.unit,
    isActive: product.isActive,
    stock: fromThousandths(stockThousandths),
    createdAt: product.createdAt.toISOString(),
  };
}
