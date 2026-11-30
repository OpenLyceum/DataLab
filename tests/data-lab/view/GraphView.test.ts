/**
 * The graph's zoom follows the column on each axis, not its position in the table.
 */

import { Range } from "scenerystack/dot";
import { beforeEach, describe, expect, it } from "vitest";
import { DataLabModel } from "../../../src/data-lab/model/DataLabModel.js";
import { GraphView } from "../../../src/data-lab/view/GraphView.js";

const TABLE = "a,t,x\n9,0,1\n9,1,3\n9,2,5\n9,3,7\n";

beforeEach(() => localStorage.clear());

describe("GraphView zoom", () => {
  it("keeps the zoom when a column to the left of the axes is deleted or restored", () => {
    const model = new DataLabModel();
    model.importText(TABLE);
    model.xColumnIndexProperty.value = 1;
    model.yColumnIndexProperty.value = 2;
    const graphView = new GraphView(model);
    const xView = new Range(0.5, 2.5);
    const yView = new Range(2, 6);
    graphView.xViewRangeProperty.value = xView;
    graphView.yViewRangeProperty.value = yView;
    model.deleteColumn(0);
    expect(graphView.xViewRangeProperty.value).toBe(xView);
    expect(graphView.yViewRangeProperty.value).toBe(yView);
    model.undo();
    expect(graphView.xViewRangeProperty.value).toBe(xView);
    expect(graphView.yViewRangeProperty.value).toBe(yView);
  });

  it("returns to automatic scaling when a different column goes on the x axis", () => {
    const model = new DataLabModel();
    model.importText(TABLE);
    const graphView = new GraphView(model);
    graphView.xViewRangeProperty.value = new Range(0, 1);
    model.xColumnIndexProperty.value = 2;
    expect(graphView.xViewRangeProperty.value).toBeNull();
  });
});
