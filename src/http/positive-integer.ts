/**
 * Parses a positive integer from a path or a query. Returns `undefined` for
 * anything else, also for a query parameter that is repeated.
 */
export function parsePositiveInteger(value: unknown): number | undefined {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : undefined;
}
