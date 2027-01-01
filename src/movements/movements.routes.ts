import { eq } from "drizzle-orm";
import { Router } from "express";
import type { AppDependencies } from "../app.ts";
import {
  getCurrentSessionToken,
  recheckSession,
} from "../auth/require-session.ts";
import type { Database } from "../db/database.ts";
import { movements, products } from "../db/schema.ts";
import type { Employee } from "../employees/employee.ts";
import { HttpError } from "../http/errors.ts";
import { jsonBody, strictBodySchema, validateBody } from "../http/json-body.ts";
import { handleMalformedId, parseId } from "../http/path-id.ts";
import { noteSchema, quantitySchema } from "./movement-rules.ts";
import { fromThousandths, isWholeQuantity } from "./quantity.ts";

const recordMovementSchema = strictBodySchema({
  quantity: quantitySchema,
  note: noteSchema,
});

export function createMovementsRouter({ db }: AppDependencies): Router {
  const router = Router();

  router.post<{ id: string }>(
    "/products/:id/receipts",
    jsonBody,
    (req, res) => {
      const productId = parseId(req.params.id);
      const { quantity: quantityThousandths, note } = validateBody(
        recordMovementSchema,
        req.body,
      );

      // Immediate, so that no other process can write between the checks and the
      // insert.
      const receipt = db.transaction(
        (tx) => {
          const employee = recheckSession(tx, getCurrentSessionToken(res));
          checkProductAndQuantity(tx, productId, quantityThousandths);
          const movement = tx
            .insert(movements)
            .values({
              productId,
              type: "receipt",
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
      res.status(201).json(receipt);
    },
  );

  router.use("/products", handleMalformedId);

  return router;
}

// The unit of the product can change until its first movement.
function checkProductAndQuantity(
  tx: Pick<Database, "select">,
  productId: number,
  quantityThousandths: number,
): void {
  const product = tx
    .select({ unit: products.unit })
    .from(products)
    .where(eq(products.id, productId))
    .get();
  if (!product) throw new HttpError(404, "NOT_FOUND", "Product not found");
  if (product.unit === "pcs" && !isWholeQuantity(quantityThousandths)) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "quantity must be a whole number for a product in pcs",
    );
  }
}

/** Lists every field on purpose: a new column must not appear in responses. */
function toMovementResponse(
  movement: typeof movements.$inferSelect,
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
