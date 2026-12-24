/** Whether "1,234" is a decimal or a little over a thousand: from the column, the table, or the student. */

import { describe, expect, it } from "vitest";
import { readCommas } from "../../../src/common/model/commaReading.js";
import {
  createColumn,
  type Dataset,
  doubtfulBlockCell,
  isDoubtfulEdit,
  pasteBlock,
  setCell,
} from "../../../src/common/model/Dataset.js";
import { parseTable } from "../../../src/common/model/parseTable.js";

const values = (dataset: Dataset, column: number) => dataset.columns[column]?.values;

describe("a table with grouped thousands", () => {
  const AMBIGUOUS = "n\tV\n1\t950\n2\t1,020\n3\t1,100\n4\t1,190\n";

  it("reports a column whose commas nothing settles", () => {
    expect(parseTable(AMBIGUOUS).doubtfulCell).toBe("1,020");
    const answered = parseTable(AMBIGUOUS, { decimalComma: false });
    expect(answered.doubtfulCell).toBeNull();
    expect(values(answered.dataset, 1)).toEqual([950, 1020, 1100, 1190]);
    expect(values(parseTable(AMBIGUOUS, { decimalComma: true }).dataset, 1)).toEqual([950, 1.02, 1.1, 1.19]);
  });

  it("never mixes both scales in one column", () => {
    const parsed = parseTable("n\tV\n1\t1,234.5\n2\t1,020\n3\t1,234,567\n");
    expect(parsed.doubtfulCell).toBeNull();
    expect(values(parsed.dataset, 1)).toEqual([1234.5, 1020, 1234567]);
  });

  it("takes the decimal mark of the other columns", () => {
    const point = parseTable("t\tV\n0.5\t1,020\n1.5\t1,100\n");
    expect(point.doubtfulCell).toBeNull();
    expect(values(point.dataset, 1)).toEqual([1020, 1100]);
    const comma = parseTable("t;V\n0,5;1,020\n1,5;1,100\n");
    expect(comma.doubtfulCell).toBeNull();
    expect(values(comma.dataset, 1)).toEqual([1.02, 1.1]);
  });

  it("knows a leading zero is a decimal", () => {
    expect(readCommas([["0,250", "1,500"]])).toEqual([{ reading: "decimal", doubtful: null }]);
  });
});

describe("cells typed or pasted into the table", () => {
  const blank: Dataset = {
    rowCount: 2,
    columns: [createColumn("n", "", ["", ""]), createColumn("V", "", ["", ""])],
  };
  const thousands = parseTable("n\tV\n1\t950\n2\t1,020\n", { decimalComma: false }).dataset;

  it("reads a retyped cell as the column was read", () => {
    expect(values(setCell(thousands, 1, 1, "1,020"), 1)).toEqual([950, 1020]);
    expect(isDoubtfulEdit(thousands, 1, "1,190")).toBe(false);
    expect(values(setCell(thousands, 0, 1, "1,5"), 1)).toEqual([1.5, 1020]);
  });

  it("flags a cell typed where nothing says", () => {
    expect(isDoubtfulEdit(blank, 1, "1,234")).toBe(true);
    expect(isDoubtfulEdit(blank, 1, "1,23")).toBe(false);
    expect(values(setCell(blank, 0, 1, "1,234"), 1)?.[0]).toBe(1.234);
  });

  it("asks about a doubtful block and follows the answer", () => {
    const block = [
      ["1", "1,020"],
      ["2", "1,100"],
    ];
    expect(doubtfulBlockCell(blank, 0, block)).toBe("1,020");
    expect(values(pasteBlock(blank, 0, 0, block, "grouped"), 1)).toEqual([1020, 1100]);
    expect(values(pasteBlock(blank, 0, 0, block, "decimal"), 1)).toEqual([1.02, 1.1]);
    // The column, or the rest of the block, can answer instead.
    expect(doubtfulBlockCell(thousands, 0, block)).toBeNull();
    expect(values(pasteBlock(thousands, 0, 0, block), 1)).toEqual([1020, 1100]);
    expect(doubtfulBlockCell(blank, 0, [["0.5", "1,020"]])).toBeNull();
  });
});
