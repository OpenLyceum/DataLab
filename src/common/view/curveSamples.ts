/**
 * curveSamples.ts
 *
 * Where to evaluate a fitted curve so that the drawn line follows it: evenly along
 * the axis, about once per pixel, and more closely where the curve turns within a
 * pixel or two — a narrow peak, an asymptote, a fast oscillation.
 */

import { PLOT } from "../../DataLabConstants.js";
import { type FitSuccess, fitPeak, fitPole, highestAngularFrequency } from "../model/leastSquares.js";
import { axisCoordinate, axisValue } from "./axisRange.js";

/**
 * Axis coordinates, in increasing order, at which to draw `fit` from `min` to `max`.
 * @param pixels - width of that interval on screen
 * @param logX - whether the axis coordinate is log10(x)
 */
export function curveSamples(fit: FitSuccess, min: number, max: number, pixels: number, logX: boolean): number[] {
  const cycles = (highestAngularFrequency(fit) / (2 * Math.PI)) * (axisValue(max, logX) - axisValue(min, logX));
  const count = Math.min(
    PLOT.MAX_CURVE_SAMPLES,
    Math.max(PLOT.MIN_CURVE_SAMPLES, Math.ceil(pixels), Math.ceil(PLOT.SAMPLES_PER_CYCLE * cycles)),
  );
  const samples = Array.from({ length: count + 1 }, (_, k) => (k === count ? max : min + ((max - min) * k) / count));

  const add = (x: number) => {
    const coordinate = axisCoordinate(x, logX);
    if (coordinate > min && coordinate < max) {
      samples.push(coordinate);
    }
  };
  const peak = fitPeak(fit);
  if (peak) {
    for (let k = -PLOT.PEAK_SAMPLES; k <= PLOT.PEAK_SAMPLES; k++) {
      add(peak.centre + (k / PLOT.PEAK_SAMPLES) * PLOT.PEAK_HALF_WIDTHS * peak.width);
    }
  }
  const pole = fitPole(fit.model, fit.parameters);
  if (pole !== null) {
    // Ever smaller steps toward the pole, from the far end of the interval to the near one.
    const ends = [axisValue(min, logX) - pole, axisValue(max, logX) - pole];
    const far = Math.max(...ends.map(Math.abs));
    const side = Math.sign(ends[0] as number) || Math.sign(ends[1] as number);
    for (let k = 1; k <= PLOT.POLE_SAMPLES; k++) {
      add(pole + side * far * PLOT.POLE_SAMPLE_RATIO ** k);
    }
  }
  return samples.sort((a, b) => a - b);
}
