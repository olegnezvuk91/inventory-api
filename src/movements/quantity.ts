// Quantities are stored, summed and compared only as integer thousandths of the
// unit, so that they are exact.
const THOUSANDTHS_PER_UNIT = 1000;

/** Returns `undefined` if the quantity has more than 3 decimal places. */
export function toThousandths(quantity: number): number | undefined {
  // Rounds because the binary form of a number such as 1.001 is not exact.
  const thousandths = Math.round(quantity * THOUSANDTHS_PER_UNIT);
  return fromThousandths(thousandths) === quantity ? thousandths : undefined;
}

/** Turns thousandths into the number that the API shows. */
export function fromThousandths(thousandths: number): number {
  return thousandths / THOUSANDTHS_PER_UNIT;
}

export function isWholeQuantity(thousandths: number): boolean {
  return thousandths % THOUSANDTHS_PER_UNIT === 0;
}
