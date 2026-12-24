/** The drawn curve reaches the top of a narrow peak and follows an asymptote. */

import { describe, expect, it } from "vitest";
import { type FitModelValue, type FitSuccess, fitModel } from "../../../src/common/model/leastSquares.js";
import { curveSamples } from "../../../src/common/view/curveSamples.js";

const PIXELS = 385;

function fitted(model: FitModelValue, xs: readonly number[], f: (x: number) => number): FitSuccess {
  const fit = fitModel(model, xs, xs.map(f));
  if (!fit.ok) {
    throw new Error(fit.reason);
  }
  return fit;
}

describe("curveSamples", () => {
  it.each([0.01, 0.005, 0.002, 0.0002])("draws the whole height of a peak %d of the axis wide", (sigma) => {
    for (const centre of [0.3017, 0.5, 0.7431]) {
      const xs = Array.from({ length: 41 }, (_, i) => centre + ((i - 20) * sigma) / 5);
      const fit = fitted("gaussian", xs, (x) => 1 + 10 * Math.exp(-0.5 * ((x - centre) / sigma) ** 2));
      for (const log of [false, true]) {
        const [min, max] = log ? [-3, 0] : [0, 1];
        const samples = curveSamples(fit, min, max, PIXELS, log);
        const top = Math.max(...samples.map((s) => fit.predict(log ? 10 ** s : s)));
        expect(top).toBeGreaterThan(10.99);
      }
    }
  });

  it("samples at least once per pixel, in order, inside the interval", () => {
    const fit = fitted("quadratic", [0, 1, 2, 3], (x) => x * x);
    const samples = curveSamples(fit, 0, 3, PIXELS, false);
    expect(samples.length).toBeGreaterThan(PIXELS);
    expect(samples[0]).toBe(0);
    expect(samples[samples.length - 1]).toBe(3);
    expect(samples.every((s, i) => i === 0 || s >= (samples[i - 1] as number))).toBe(true);
  });

  it.each([1, -1])("follows a branch up to its asymptote (side %d)", (side) => {
    const xs = [0.0001, 0.01, 0.1, 0.5, 1, 2].map((x) => side * x);
    const fit = fitted("inverse", xs, (x) => 1 / x);
    const [min, max] = side > 0 ? [0.0001, 2] : [-2, -0.0001];
    const samples = curveSamples(fit, min, max, PIXELS, false);
    // Neighbouring samples never differ by a large factor in y, however steep the curve.
    samples.slice(1).forEach((s, i) => {
      const ratio = fit.predict(s) / fit.predict(samples[i] as number);
      expect(Math.max(ratio, 1 / ratio)).toBeLessThan(1.3);
    });
  });
});
