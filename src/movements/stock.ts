import { eq, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { movements } from "../db/schema.ts";

/**
 * The maximum stock of one product. Up to it, the stock is exact as an integer
 * and as the number with 3 decimal places that the API shows.
 */
export const MAX_STOCK_THOUSANDTHS = 10 ** 15;

// The stock is not stored, see ADR-0003. SQLite sums the integers exactly.
const sumThousandths = sql<number>`coalesce(sum(
  case ${movements.type}
    when 'receipt' then ${movements.quantityThousandths}
    when 'write_off' then -${movements.quantityThousandths}
  end
), 0)`;

/** The stock of one product in thousandths of its unit. */
export function getStockThousandths(
  db: Pick<Database, "select">,
  productId: number,
): number {
  return db
    .select({ stockThousandths: sumThousandths })
    .from(movements)
    .where(eq(movements.productId, productId))
    .get()!.stockThousandths;
}

/**
 * The stock of every product in thousandths of its unit, by product id. A
 * product without movements is missing.
 */
export function getAllStockThousandths(
  db: Pick<Database, "select">,
): Map<number, number> {
  const rows = db
    .select({
      productId: movements.productId,
      stockThousandths: sumThousandths,
    })
    .from(movements)
    .groupBy(movements.productId)
    .all();
  return new Map(
    rows.map(({ productId, stockThousandths }) => [
      productId,
      stockThousandths,
    ]),
  );
}
