/**
 * axisTicks.ts
 *
 * Tick spacing and tick numbers for one axis. Large values close together (a Unix
 * time in seconds, a Julian date) and very large or small ones do not fit under a
 * tick, so the shared part — an offset, a power of ten — is taken out of every label
 * and written once, as a note at the end of the axis.
 */

import { type Range, roundSymmetric, toFixed } from "scenerystack/dot";
import { CHART_TICKS } from "../../DataLabConstants.js";
import { formatSignificant, superscript } from "../model/formatFit.js";
import { axisValue } from "./axisRange.js";

export type TickFormat = {
  /** The text of the tick at `coordinate`. */
  readonly label: (coordinate: number) => string;
  /** What to add to and multiply by, as "×10⁹" or "+ 1700000000"; "" when the labels say it all. */
  readonly note: string;
};

/** A "nice" tick spacing (1, 2 or 5 × 10ⁿ) giving about `targetTicks` ticks across `span`. */
export function niceStep(span: number, targetTicks: number): number {
  if (!(span > 0 && Number.isFinite(span))) {
    return 1;
  }
  const raw = span / targetTicks;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  const nice =
    normalized < CHART_TICKS.UNIT_THRESHOLD
      ? 1
      : normalized < CHART_TICKS.TWO_THRESHOLD
        ? 2
        : normalized < CHART_TICKS.FIVE_THRESHOLD
          ? 5
          : 10;
  return nice * magnitude;
}

/** The power of ten of a tick spacing; the small term absorbs rounding in log10. */
function exponentOf(value: number): number {
  return Math.floor(Math.log10(value) + 1e-9);
}

function formatOffset(offset: number, exponent: number): string {
  const size = Math.abs(offset);
  const text =
    size < CHART_TICKS.MAX_PLAIN_OFFSET && -exponent <= CHART_TICKS.MAX_DECIMALS
      ? toFixed(size, Math.max(0, -exponent))
      : formatSignificant(size, exponentOf(size) - exponent + 1);
  return `${offset < 0 ? "−" : "+"} ${text}`;
}

/** How to write the ticks of a linear axis showing `range` with a tick every `step`. */
export function linearTickFormat(range: Range, step: number): TickFormat {
  const largest = Math.max(Math.abs(range.min), Math.abs(range.max));
  const stepExponent = exponentOf(step);
  const digits = exponentOf(largest) - stepExponent + 1;

  const isPlain = (size: number) =>
    size < CHART_TICKS.MAX_FIXED &&
    -stepExponent <= CHART_TICKS.MAX_DECIMALS &&
    exponentOf(size) - stepExponent < CHART_TICKS.MAX_PLAIN_DIGITS;

  let offset = 0;
  let offsetExponent = 0;
  if (!isPlain(largest) && digits > CHART_TICKS.MAX_SCALED_DIGITS) {
    offsetExponent = Math.ceil(Math.log10(range.getLength()) - 1e-9);
    const unit = 10 ** offsetExponent;
    const firstTick = Math.ceil(range.min / step - 1e-6) * step;
    // The nudge keeps a first tick sitting on a multiple of the unit from rounding below it.
    offset = Math.floor(firstTick / unit + 1e-6) * unit;
  }
  const remaining = offset === 0 ? largest : Math.max(Math.abs(range.min - offset), Math.abs(range.max - offset));
  const exponent = isPlain(remaining) ? 0 : exponentOf(remaining);
  const decimals = Math.max(0, exponent - stepExponent);

  const notes: string[] = [];
  if (exponent !== 0) {
    notes.push(`×10${superscript(exponent)}`);
  }
  if (offset !== 0) {
    notes.push(formatOffset(offset, offsetExponent));
  }
  return {
    label: (coordinate) => {
      // Counting in steps drops the rounding a tick at zero would otherwise show.
      const steps = roundSymmetric((coordinate - offset) / step);
      return toFixed(steps === 0 ? 0 : (steps * step) / 10 ** exponent, decimals);
    },
    note: notes.join(" "),
  };
}

/** Ticks of a base-10 axis carry their own power of ten: "0.01", "1000", "10⁶", "3.16×10⁶". */
export function logTickFormat(step: number): TickFormat {
  const digits = Math.min(CHART_TICKS.MAX_LOG_DIGITS, Math.max(3, -exponentOf(step) + 2));
  return {
    label: (coordinate) => {
      const value = axisValue(coordinate, true);
      if (value >= CHART_TICKS.MIN_LOG_FIXED && value < CHART_TICKS.MAX_FIXED) {
        return String(Number(value.toPrecision(digits)));
      }
      const [mantissa, exponent] = value.toExponential(digits - 1).split("e") as [string, string];
      const power = `10${superscript(Number(exponent))}`;
      return Number(mantissa) === 1 ? power : `${Number(mantissa)}×${power}`;
    },
    note: "",
  };
}
