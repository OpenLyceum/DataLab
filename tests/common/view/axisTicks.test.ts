/** Tick labels stay distinct and short whatever the size of the numbers. */

import { Range } from "scenerystack/dot";
import { describe, expect, it } from "vitest";
import { linearTickFormat, logTickFormat, niceStep } from "../../../src/common/view/axisTicks.js";

function ticks(min: number, max: number): { labels: string[]; note: string } {
  const step = niceStep(max - min, 6);
  const format = linearTickFormat(new Range(min, max), step);
  const labels: string[] = [];
  for (let k = Math.ceil(min / step - 1e-6); k * step <= max * (1 + 1e-15); k++) {
    labels.push(format.label(k * step));
  }
  return { labels, note: format.note };
}

describe("linear ticks", () => {
  it("writes ordinary numbers in full, with the same decimals on every tick", () => {
    expect(ticks(-1.1, 2.1)).toEqual({ labels: ["-1.0", "-0.5", "0.0", "0.5", "1.0", "1.5", "2.0"], note: "" });
    expect(ticks(0, 60).labels).toEqual(["0", "10", "20", "30", "40", "50", "60"]);
  });

  it("takes a shared offset out of large values close together", () => {
    expect(ticks(1_700_000_000, 1_700_000_060)).toEqual({
      labels: ["0", "10", "20", "30", "40", "50", "60"],
      note: "+ 1700000000",
    });
    const julian = ticks(2_459_000, 2_459_001.5);
    expect(julian.note).toBe("+ 2459000");
    expect(julian.labels.slice(0, 3)).toEqual(["0.0", "0.2", "0.4"]);
  });

  it("takes a power of ten out of very large and very small values", () => {
    expect(ticks(0, 5e9)).toEqual({ labels: ["0", "1", "2", "3", "4", "5"], note: "×10⁹" });
    expect(ticks(0, 6e-9)).toEqual({ labels: ["0", "1", "2", "3", "4", "5", "6"], note: "×10⁻⁹" });
  });

  it.each([
    [1_000_000, 1_000_010],
    [-1_700_000_060, -1_700_000_000],
    [0.1234567, 0.1234568],
    [12_345.001, 12_345.006],
    [-3e8, 3e8],
    [999_990, 1_000_010],
  ])("gives every tick from %d to %d its own short label", (min, max) => {
    const { labels } = ticks(min, max);
    expect(labels.length).toBeGreaterThan(3);
    expect(new Set(labels).size).toBe(labels.length);
    expect(Math.max(...labels.map((label) => label.length))).toBeLessThanOrEqual(9);
  });
});

describe("log ticks", () => {
  it("switches to powers of ten outside everyday sizes", () => {
    const { label } = logTickFormat(1);
    expect([-6, -2, 0, 3, 9].map(label)).toEqual(["10⁻⁶", "0.01", "1", "1000", "10⁹"]);
    expect(logTickFormat(0.5).label(6.5)).toBe("3.16×10⁶");
  });
});
