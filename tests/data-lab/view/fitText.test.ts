/** The caution under the results when reduced χ² says the uncertainties are off. */

import { beforeEach, describe, expect, it } from "vitest";
import { DataLabModel } from "../../../src/data-lab/model/DataLabModel.js";
import { createFitTextProperty, fitSentence } from "../../../src/data-lab/view/fitText.js";

/** y = 2x + 1 with scatter of about 0.1, and three candidate σ columns. */
const TABLE = [
  "x,y,right,small,large",
  "0,1.08,0.1,0.005,5",
  "1,2.91,0.1,0.005,5",
  "2,5.11,0.1,0.005,5",
  "3,6.93,0.1,0.005,5",
  "4,9.07,0.1,0.005,5",
  "5,10.9,0.1,0.005,5",
  "6,13.1,0.1,0.005,5",
  "7,14.92,0.1,0.005,5",
].join("\n");

beforeEach(() => localStorage.clear());

describe("reduced χ² caution", () => {
  it("speaks up only when χ² is far from 1", () => {
    const model = new DataLabModel();
    model.importText(TABLE);
    const fitText = createFitTextProperty(model);
    expect(fitText.value.caution).toBe("");

    model.uncertaintyColumnIndexProperty.value = 2;
    expect(fitText.value.caution).toBe("");
    model.uncertaintyColumnIndexProperty.value = 3;
    expect(fitText.value.caution).toContain("≫ 1");
    model.uncertaintyColumnIndexProperty.value = 4;
    expect(fitText.value.caution).toContain("≪ 1");
  });
});

describe("results as speech", () => {
  it("states the parameters, the caution and the reason for no fit", () => {
    const model = new DataLabModel();
    model.importText("x,y\n0,1\n1,3.1\n2,4.9\n");
    const fitText = createFitTextProperty(model);
    expect(fitText.value.mainResult).toMatch(/^m = 1\.\d+ ± .*; b = 1\.\d+ ± /);
    expect(fitSentence(fitText.value)).toContain("RMSE = ");
    expect(fitSentence(fitText.value)).toMatch(/Few points: .* caution\.$/);
    model.setRange(0, 0);
    expect(fitText.value.mainResult).toBe("Select at least 2 points for this model");
  });

  it("shows no uncertainty for exact data", () => {
    const model = new DataLabModel();
    model.importText("x,y\n0.1,0.1\n0.2,0.2\n0.3,0.3\n0.7,0.7\n1.3,1.3\n");
    expect(createFitTextProperty(model).value.lines[0]).toBe("m = 1.000");
  });
});
