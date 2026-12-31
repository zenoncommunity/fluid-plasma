/** A class name, numeric fragment or conditional placeholder accepted by cn. */
export type CnValue = string | number | false | null | undefined;

/** Joins class names and numbers with spaces, skipping empty strings, false and nullish values. */
export function cn(...values: CnValue[]): string {
  return values
    .filter(
      (value): value is string | number =>
        value !== false && value !== null && value !== undefined && value !== "",
    )
    .join(" ");
}
