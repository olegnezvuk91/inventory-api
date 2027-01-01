import { z } from "zod";
import { hasLength } from "../text-length.ts";
import { toThousandths } from "./quantity.ts";

const MAX_QUANTITY = 1_000_000;
const QUANTITY_RULE = `must be a number greater than 0 and at most ${MAX_QUANTITY}, with at most 3 decimal places`;

/**
 * The output is in thousandths of the unit. Whether the quantity fits the unit
 * of the product is checked later, because the unit can change.
 */
export const quantitySchema = z
  .number(QUANTITY_RULE)
  .refine(
    (quantity) =>
      quantity > 0 &&
      quantity <= MAX_QUANTITY &&
      toThousandths(quantity) !== undefined,
    QUANTITY_RULE,
  )
  .transform((quantity) => toThousandths(quantity)!);

/** Spaces around a note are removed. The output for no text is `null`. */
export const noteSchema = z
  .string("must be a string or null")
  .trim()
  .refine(hasLength(0, 500), "must have at most 500 characters")
  .nullish()
  .transform((note) => note || null);
