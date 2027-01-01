import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { movements } from "../db/schema.ts";

/** Whether a product has any movement, also if its stock is zero. */
export function hasMovements(
  db: Pick<Database, "select">,
  productId: number,
): boolean {
  const movement = db
    .select({ id: movements.id })
    .from(movements)
    .where(eq(movements.productId, productId))
    .limit(1)
    .get();
  return movement !== undefined;
}
