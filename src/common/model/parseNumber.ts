/** Reading one cell of text as a number. Pure, no SceneryStack imports. */

const NUMBER_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const DECIMAL_COMMA_PATTERN = /^[+-]?(\d+,?\d*|,\d+)([eE][+-]?\d+)?$/;
/** Thousands grouped by commas with a decimal point, and the reverse. */
const GROUPED_POINT_PATTERN = /^[+-]?\d{1,3}(,\d{3})+(\.\d*)?$/;
const GROUPED_COMMA_PATTERN = /^[+-]?\d{1,3}(\.\d{3})+(,\d*)?$/;

/**
 * Reads a cell as a number, or NaN. With `decimalComma`, "1,5" reads as 1.5 —
 * used for tables whose delimiter is not a comma.
 */
export function parseNumber(text: string, decimalComma = false): number {
  const trimmed = text.trim().replace(/−/g, "-");
  if (NUMBER_PATTERN.test(trimmed)) {
    return Number(trimmed);
  }
  if (decimalComma && DECIMAL_COMMA_PATTERN.test(trimmed)) {
    return Number(trimmed.replace(",", "."));
  }
  // "1,234.5" and "1,234,567" can only be grouped thousands. "1,234" alone is
  // grouped only where a comma is not a decimal mark.
  if (GROUPED_POINT_PATTERN.test(trimmed) && (!decimalComma || /\.|,.*,/.test(trimmed))) {
    return Number(trimmed.replace(/,/g, ""));
  }
  if (decimalComma && GROUPED_COMMA_PATTERN.test(trimmed) && /,|\..*\./.test(trimmed)) {
    return Number(trimmed.replace(/\./g, "").replace(",", "."));
  }
  return Number.NaN;
}
