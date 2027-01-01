/**
 * Counts Unicode code points. `length` counts UTF-16 code units, so it would
 * count some characters, such as emoji, twice.
 */
export function hasLength(
  min: number,
  max: number,
): (value: string) => boolean {
  return (value) => {
    const { length } = Array.from(value);
    return length >= min && length <= max;
  };
}
