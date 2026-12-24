/**
 * commaReading.ts
 *
 * What a comma means in a column of numbers. "1,5" can only hold a decimal comma
 * and "1,234.5" only grouped thousands, but "1,234" alone could be either, and a
 * wrong guess is wrong by a factor of 1000. The other cells usually settle it; when
 * they do not, the cell is reported as doubtful so that the student can be asked.
 * Pure, no SceneryStack imports.
 */

import type { Column } from "./Dataset.js";
import { parseNumber } from "./parseNumber.js";

export type CommaReading = "decimal" | "grouped";

export type ColumnCommas = {
  readonly reading: CommaReading;
  /** A cell that could be read either way with nothing to settle it, or null. */
  readonly doubtful: string | null;
};

type Evidence = { decimal: boolean; grouped: boolean; ambiguous: string | null };

/** The meaning one cell gives to a comma: a reading, "ambiguous", or null when it says nothing. */
function cellEvidence(text: string): CommaReading | "ambiguous" | null {
  const asDecimal = parseNumber(text, true);
  const asGrouped = parseNumber(text, false);
  if (!Number.isFinite(asDecimal)) {
    return null;
  }
  if (!Number.isFinite(asGrouped)) {
    return "decimal";
  }
  const trimmed = text.trim();
  if (asDecimal !== asGrouped) {
    // Thousands are never written with a leading zero: "0,250" is a quarter.
    return /^[+\-−]?0/.test(trimmed) ? "decimal" : "ambiguous";
  }
  // A decimal point leaves the comma to group thousands. "1.234" is not evidence:
  // it could itself be grouped, as in "1.234,5".
  const usesPoint = trimmed.includes(".") && !/^[+\-−]?\d{1,3}\.\d{3}$/.test(trimmed);
  return trimmed.includes(",") || usesPoint ? "grouped" : null;
}

function gather(texts: readonly string[]): Evidence {
  const evidence: Evidence = { decimal: false, grouped: false, ambiguous: null };
  for (const text of texts) {
    const cell = cellEvidence(text);
    if (cell === "ambiguous") {
      evidence.ambiguous ??= text.trim();
    } else if (cell !== null) {
      evidence[cell] = true;
    }
  }
  return evidence;
}

function decide({ decimal, grouped }: Evidence): CommaReading | null {
  return decimal === grouped ? null : decimal ? "decimal" : "grouped";
}

/**
 * Reads the commas of each column of a table: from the column itself, else from the
 * reading already `established` for it, else from the rest of the table.
 */
export function readCommas(
  columns: readonly (readonly string[])[],
  established: (index: number) => CommaReading | null = () => null,
): ColumnCommas[] {
  const evidence = columns.map(gather);
  const table = decide({
    decimal: evidence.some((column) => column.decimal),
    grouped: evidence.some((column) => column.grouped),
    ambiguous: null,
  });
  return evidence.map((column, index): ColumnCommas => {
    const own = decide(column);
    if (own !== null || column.ambiguous === null) {
      return { reading: own ?? "decimal", doubtful: null };
    }
    const reading = established(index) ?? table;
    return { reading: reading ?? "decimal", doubtful: reading === null ? column.ambiguous : null };
  });
}

/** How the commas of an existing column were read, or null when its cells do not say. */
export function establishedReading(column: Column): CommaReading | null {
  for (const [row, text] of column.texts.entries()) {
    if (cellEvidence(text) === "ambiguous") {
      return column.values[row] === parseNumber(text, true) ? "decimal" : "grouped";
    }
  }
  return decide(gather(column.texts));
}

/** Reads a typed or pasted cell. Either decimal mark is accepted; `reading` settles "1,234". */
export function parseCell(text: string, reading: CommaReading | null): number {
  const value = parseNumber(text, reading !== "grouped");
  return Number.isFinite(value) ? value : parseNumber(text, true);
}

/** True when `text`, typed into `column`, could be read either way. */
export function isDoubtfulCell(column: Column, text: string): boolean {
  return cellEvidence(text) === "ambiguous" && establishedReading(column) === null;
}
