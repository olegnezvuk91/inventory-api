import { eq } from "drizzle-orm";
import { Router } from "express";
import type { AppDependencies } from "../app.ts";
import { recheckAdmin, requireAdmin } from "../auth/require-admin.ts";
import { getCurrentSessionToken } from "../auth/require-session.ts";
import type { Database } from "../db/database.ts";
import { products } from "../db/schema.ts";
import { isUniqueConstraintError } from "../db/unique-constraint.ts";
import { HttpError } from "../http/errors.ts";
import { jsonBody, strictBodySchema, validateBody } from "../http/json-body.ts";
import { handleMalformedId, parseId } from "../http/path-id.ts";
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

export function createProductsRouter({ db }: AppDependencies): Router {
  const router = Router();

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
    // The SKU is the only unique column that a write sets.
    throw isUniqueConstraintError(error)
      ? new HttpError(409, "SKU_TAKEN", "SKU is already taken")
      : error;
  }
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
