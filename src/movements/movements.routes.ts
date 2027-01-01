import { and, desc, eq, lt } from "drizzle-orm";
import { Router, type RequestHandler } from "express";
import type { AppDependencies } from "../app.ts";
import {
  getCurrentSessionToken,
  recheckSession,
} from "../auth/require-session.ts";
import type { Database } from "../db/database.ts";
import { employees, movements, products } from "../db/schema.ts";
import type { Employee } from "../employees/employee.ts";
import { HttpError } from "../http/errors.ts";
import { jsonBody, strictBodySchema, validateBody } from "../http/json-body.ts";
import { handleMalformedId, parseId } from "../http/path-id.ts";
import { parseHistoryPage } from "./history-page.ts";
import { noteSchema, quantitySchema } from "./movement-rules.ts";
import { fromThousandths, isWholeQuantity } from "./quantity.ts";
import { getStockThousandths, MAX_STOCK_THOUSANDTHS } from "./stock.ts";

type Movement = typeof movements.$inferSelect;
type Unit = (typeof products.$inferSelect)["unit"];

const recordMovementSchema = strictBodySchema({
  quantity: quantitySchema,
  note: noteSchema,
});

export function createMovementsRouter({ db }: AppDependencies): Router {
  const router = Router();

  router.post(
    "/products/:id/receipts",
    jsonBody,
    recordMovement(db, "receipt"),
  );
  router.post(
    "/products/:id/write-offs",
    jsonBody,
    recordMovement(db, "write_off"),
  );

  router.get("/products/:id/movements", (req, res) => {
    const productId = parseId(req.params.id);
    const { limit, before } = parseHistoryPage(req.query);
    // Otherwise an unknown product would have an empty history.
    requireProduct(db, productId);
    const page = db
      .select({
        movement: movements,
        employee: { id: employees.id, name: employees.name },
      })
      .from(movements)
      .innerJoin(employees, eq(movements.employeeId, employees.id))
      .where(
        and(
          eq(movements.productId, productId),
          before === undefined ? undefined : lt(movements.id, before),
        ),
      )
      .orderBy(desc(movements.id))
      .limit(limit)
      .all();
    res.json(
      page.map(({ movement, employee }) =>
        toMovementResponse(movement, employee),
      ),
    );
  });

  router.use("/products", handleMalformedId);

  return router;
}

function recordMovement(
  db: Database,
  type: Movement["type"],
): RequestHandler<{ id: string }> {
  return (req, res) => {
    const productId = parseId(req.params.id);
    const { quantity: quantityThousandths, note } = validateBody(
      recordMovementSchema,
      req.body,
    );

    // Immediate, so that no other process can write between the checks and the
    // insert.
    const recorded = db.transaction(
      (tx) => {
        const employee = recheckSession(tx, getCurrentSessionToken(res));
        // The unit can change until the first movement of the product.
        const { unit, isActive } = requireProduct(tx, productId);
        // Must stay before the checks of the quantity and the stock.
        checkActive(isActive);
        checkFitsUnit(quantityThousandths, unit);
        const stockThousandths = getStockThousandths(tx, productId);
        if (type === "write_off") {
          checkStockCovers(quantityThousandths, stockThousandths, unit);
        } else {
          checkMaximumStock(quantityThousandths, stockThousandths, unit);
        }
        const movement = tx
          .insert(movements)
          .values({
            productId,
            type,
            quantityThousandths,
            note,
            employeeId: employee.id,
          })
          .returning()
          .get();
        return toMovementResponse(movement, employee);
      },
      { behavior: "immediate" },
    );
    res.status(201).json(recorded);
  };
}

function checkActive(isActive: boolean): void {
  if (!isActive) {
    throw new HttpError(
      409,
      "PRODUCT_DEACTIVATED",
      "The product is deactivated",
    );
  }
}

function checkFitsUnit(quantityThousandths: number, unit: Unit): void {
  if (unit === "pcs" && !isWholeQuantity(quantityThousandths)) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "quantity must be a whole number for a product in pcs",
    );
  }
}

function checkStockCovers(
  quantityThousandths: number,
  stockThousandths: number,
  unit: Unit,
): void {
  if (quantityThousandths > stockThousandths) {
    throw new HttpError(
      409,
      "INSUFFICIENT_STOCK",
      `The write-off is larger than the stock: ${fromThousandths(stockThousandths)} ${unit}`,
    );
  }
}

function checkMaximumStock(
  quantityThousandths: number,
  stockThousandths: number,
  unit: Unit,
): void {
  if (stockThousandths + quantityThousandths > MAX_STOCK_THOUSANDTHS) {
    throw new HttpError(
      409,
      "STOCK_LIMIT_EXCEEDED",
      `The stock of a product can be at most ${fromThousandths(MAX_STOCK_THOUSANDTHS)} ${unit}`,
    );
  }
}

/** Returns the product. Throws if it does not exist. */
function requireProduct(db: Pick<Database, "select">, productId: number) {
  const product = db
    .select({ unit: products.unit, isActive: products.isActive })
    .from(products)
    .where(eq(products.id, productId))
    .get();
  if (!product) throw new HttpError(404, "NOT_FOUND", "Product not found");
  return product;
}

/** Lists every field on purpose: a new column must not appear in responses. */
function toMovementResponse(
  movement: Movement,
  employee: Pick<Employee, "id" | "name">,
) {
  return {
    id: movement.id,
    type: movement.type,
    quantity: fromThousandths(movement.quantityThousandths),
    note: movement.note,
    createdAt: movement.createdAt.toISOString(),
    employee: { id: employee.id, name: employee.name },
  };
}
