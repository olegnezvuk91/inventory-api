import { z } from "zod";

/** Spaces around a name are removed. */
export const nameSchema = z
  .string("must be a string")
  .trim()
  .refine(hasLength(1, 100), "must have 1 to 100 characters");

export const emailSchema = z
  .email("must be a valid email address")
  .toLowerCase();

export const roleSchema = z.enum(["admin", "staff"], "must be admin or staff");

/** The rules for a new password. The password itself is never changed. */
export const newPasswordSchema = z
  .string("must be a string")
  .refine(hasLength(15, 128), "must have 15 to 128 characters")
  // Hashing replaces every unpaired surrogate with the same character, so
  // different passwords would match the same hash.
  .refine((value) => value.isWellFormed(), "must be valid Unicode text");

/**
 * The rules for a password that is compared with a stored one. A password that
 * is too short for a new one is not an input error, it is just wrong.
 */
export const submittedPasswordSchema = z
  .string("must be a string")
  .refine(hasLength(1, 128), "must have 1 to 128 characters");

// Counts Unicode code points. `length` counts UTF-16 code units, so it would
// count some characters, such as emoji, twice.
function hasLength(min: number, max: number): (value: string) => boolean {
  return (value) => {
    const { length } = Array.from(value);
    return length >= min && length <= max;
  };
}
