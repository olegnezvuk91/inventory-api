import { z } from "zod";
import { products } from "../db/schema.ts";
import { hasLength } from "../text-length.ts";

/** Spaces around a name are removed. */
export const nameSchema = z
  .string("must be a string")
  .trim()
  .refine(hasLength(1, 200), "must have 1 to 200 characters");

/**
 * Spaces around a SKU are removed. The characters are checked before the change
 * to upper case, which turns some other letters into Latin ones.
 */
export const skuSchema = z
  .string("must be a string")
  .trim()
  .regex(
    /^[A-Za-z0-9\-_./]{1,50}$/,
    "must have 1 to 50 characters: Latin letters, digits, -, _, . or /",
  )
  .toUpperCase();

export const unitSchema = z.enum(
  products.unit.enumValues,
  `must be one of: ${products.unit.enumValues.join(", ")}`,
);
