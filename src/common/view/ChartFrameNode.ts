/**
 * ChartFrameNode.ts
 *
 * The frame both graphs share: plot rectangle, grid, ticks, tick labels, axis
 * labels and a clipped layer for the data. The plot's top-left corner is this
 * node's origin. Callers add their marks to `plotLayer` and call `setRanges()`.
 *
 * Built directly on bamboo, following CartCollisions' TimeGraphNode.
 */

import { ChartRectangle, ChartTransform, GridLineSet, TickLabelSet, TickMarkSet } from "scenerystack/bamboo";
import { Range } from "scenerystack/dot";
import { Shape } from "scenerystack/kite";
import { Orientation } from "scenerystack/phet-core";
import { Node, Rectangle, Text } from "scenerystack/scenery";
import DataLabColors from "../../DataLabColors.js";
import { CHART_FRAME, FONTS } from "../../DataLabConstants.js";
import { linearTickFormat, logTickFormat, niceStep, type TickFormat } from "./axisTicks.js";

export type ChartFrameNodeOptions = {
  readonly viewWidth: number;
  readonly viewHeight: number;
  /** Target number of ticks on the y axis; fewer for a short graph. */
  readonly yTickCount?: number;
  /** Height of the strip under the plot that takes x-axis gestures. */
  readonly xAxisStripHeight: number;
};

export class ChartFrameNode extends Node {
  public readonly chartTransform: ChartTransform;
  public readonly chartRectangle: ChartRectangle;
  /** Clipped to the plot area; add data marks here. */
  public readonly plotLayer: Node;
  private readonly xAxisLabel: Text;
  private readonly yAxisLabel: Text;
  /** Invisible strips over the axes: wheel over one zooms that axis, a drag pans it. */
  public readonly xAxisStrip: Rectangle;
  public readonly yAxisStrip: Rectangle;
  private readonly xTickLabels: TickLabelSet;
  private readonly yTickLabels: TickLabelSet;
  /** An offset or a power of ten shared by the numbers of an axis, written once at its end. */
  private readonly xAxisNote: Text;
  private readonly yAxisNote: Text;
  private xFormat: TickFormat = { label: String, note: "" };
  private yFormat: TickFormat = this.xFormat;
  /** What the tick labels on show were written with. */
  private xFormatKey = "";
  private yFormatKey = "";
  public readonly viewWidth: number;
  public readonly viewHeight: number;

  private readonly xSets: { setSpacing: (spacing: number) => void }[];
  private readonly ySets: { setSpacing: (spacing: number) => void }[];
  private readonly yTickCount: number;
  private xStep = 1;
  private yStep = 1;

  public constructor(options: ChartFrameNodeOptions) {
    super();
    const { viewWidth, viewHeight } = options;
    this.viewWidth = viewWidth;
    this.viewHeight = viewHeight;
    this.yTickCount = options.yTickCount ?? CHART_FRAME.DEFAULT_Y_TICK_COUNT;

    const chartTransform = new ChartTransform({
      viewWidth,
      viewHeight,
      modelXRange: new Range(0, 1),
      modelYRange: new Range(0, 1),
    });
    this.chartTransform = chartTransform;

    this.chartRectangle = new ChartRectangle(chartTransform, {
      fill: DataLabColors.chartBackgroundColorProperty,
      stroke: DataLabColors.panelBorderColorProperty,
    });

    const gridOptions = { stroke: DataLabColors.chartGridColorProperty, lineWidth: CHART_FRAME.GRID_LINE_WIDTH };
    // Ticks and their labels straddle the plot edge; they must not take pointer
    // events meant for the plot or the axis strips.
    const tickOptions = { edge: "min" as const, stroke: DataLabColors.textColorProperty, pickable: false };
    const labelOptions = { font: FONTS.TICK_LABEL, fill: DataLabColors.textColorProperty };

    const xGrid = new GridLineSet(chartTransform, Orientation.HORIZONTAL, 1, gridOptions);
    const yGrid = new GridLineSet(chartTransform, Orientation.VERTICAL, 1, gridOptions);
    const xTicks = new TickMarkSet(chartTransform, Orientation.HORIZONTAL, 1, tickOptions);
    const yTicks = new TickMarkSet(chartTransform, Orientation.VERTICAL, 1, tickOptions);
    const yTickLabels = new TickLabelSet(chartTransform, Orientation.VERTICAL, 1, {
      edge: "min",
      pickable: false,
      createLabel: (value: number) =>
        new Text(this.yFormat.label(value), { ...labelOptions, maxWidth: CHART_FRAME.Y_TICK_LABEL_MAX_WIDTH }),
    });
    this.xSets = [xGrid, xTicks];
    this.yTickLabels = yTickLabels;
    this.ySets = [yGrid, yTicks, yTickLabels];

    this.plotLayer = new Node({ clipArea: Shape.rect(0, 0, viewWidth, viewHeight) });
    this.plotLayer.addChild(xGrid);
    this.plotLayer.addChild(yGrid);

    this.xTickLabels = new TickLabelSet(chartTransform, Orientation.HORIZONTAL, 1, {
      edge: "min",
      pickable: false,
      createLabel: (value: number) =>
        new Text(this.xFormat.label(value), { ...labelOptions, maxWidth: CHART_FRAME.X_TICK_LABEL_MAX_WIDTH }),
    });
    this.xSets.push(this.xTickLabels);

    this.xAxisStrip = new Rectangle(0, viewHeight, viewWidth, options.xAxisStripHeight, {
      fill: "transparent",
      cursor: "ew-resize",
    });
    this.yAxisStrip = new Rectangle(-CHART_FRAME.Y_AXIS_STRIP_WIDTH, 0, CHART_FRAME.Y_AXIS_STRIP_WIDTH, viewHeight, {
      fill: "transparent",
      cursor: "ns-resize",
    });

    this.children = [
      this.chartRectangle,
      this.plotLayer,
      xTicks,
      yTicks,
      yTickLabels,
      this.xTickLabels,
      this.xAxisStrip,
      this.yAxisStrip,
    ];

    this.xAxisLabel = new Text("", {
      font: FONTS.AXIS_LABEL,
      fill: DataLabColors.textColorProperty,
      maxWidth: viewWidth,
    });
    this.yAxisLabel = new Text("", {
      font: FONTS.AXIS_LABEL,
      fill: DataLabColors.textColorProperty,
      rotation: -Math.PI / 2,
      maxWidth: viewHeight,
    });
    this.addChild(this.xAxisLabel);
    this.addChild(this.yAxisLabel);

    this.xAxisNote = new Text("", { ...labelOptions, pickable: false, maxWidth: viewWidth / 2 });
    this.yAxisNote = new Text("", { ...labelOptions, pickable: false, maxWidth: viewWidth });
    this.addChild(this.xAxisNote);
    this.addChild(this.yAxisNote);

    this.layoutLabels();
  }

  /** Names the axes. */
  public setAxisLabels(x: string, y: string): void {
    this.xAxisLabel.string = x;
    this.yAxisLabel.string = y;
    this.layoutLabels();
  }

  /** Puts the axis labels and notes around the tick labels, whose width follows the data. */
  private layoutLabels(): void {
    const { viewWidth, viewHeight } = this;
    this.xAxisNote.right = viewWidth;
    this.xAxisNote.top = viewHeight + CHART_FRAME.X_LABEL_OFFSET;
    this.xAxisLabel.maxWidth = viewWidth - (this.xAxisNote.string === "" ? 0 : 2 * this.xAxisNote.width);
    this.xAxisLabel.centerX = viewWidth / 2;
    this.xAxisLabel.top = viewHeight + CHART_FRAME.X_LABEL_OFFSET;
    this.yAxisNote.left = 0;
    this.yAxisNote.bottom = -CHART_FRAME.Y_NOTE_GAP;
    const tickLabelsLeft = this.yTickLabels.bounds.isFinite() ? this.yTickLabels.left : 0;
    this.yAxisLabel.centerX = Math.min(
      -CHART_FRAME.Y_LABEL_OFFSET,
      tickLabelsLeft - CHART_FRAME.Y_LABEL_GAP - this.yAxisLabel.width / 2,
    );
    this.yAxisLabel.centerY = viewHeight / 2;
  }

  /** Shows or hides the numbers and the label under the x axis (hidden when a graph below shares the axis). */
  public setXLabelsVisible(visible: boolean): void {
    this.xTickLabels.visible = visible;
    this.xAxisLabel.visible = visible;
    this.xAxisNote.visible = visible;
  }

  /** Sets both axis ranges and picks tick spacings to suit them. */
  public setRanges(xRange: Range, yRange: Range, logX = false, logY = false): void {
    const xStep = niceStep(xRange.getLength(), CHART_FRAME.X_TICK_COUNT);
    const yStep = niceStep(yRange.getLength(), this.yTickCount);
    // Widen the spacing before the range grows and narrow it after the range
    // shrinks, so the tick sets never try to lay out thousands of ticks.
    const applySpacing = (growing: boolean) => {
      if (xStep > this.xStep === growing) {
        this.xStep = xStep;
        for (const set of this.xSets) {
          set.setSpacing(xStep);
        }
      }
      if (yStep > this.yStep === growing) {
        this.yStep = yStep;
        for (const set of this.ySets) {
          set.setSpacing(yStep);
        }
      }
    };
    applySpacing(true);
    this.chartTransform.setModelXRange(xRange);
    this.chartTransform.setModelYRange(yRange);
    applySpacing(false);
    this.xFormat = logX ? logTickFormat(xStep) : linearTickFormat(xRange, xStep);
    this.yFormat = logY ? logTickFormat(yStep) : linearTickFormat(yRange, yStep);
    // A label is made once per tick value and kept, so a change of format — the
    // decimals, the offset, the power of ten — has to replace the ones already made.
    const xFormatKey = `${logX} ${xStep} ${this.xFormat.note}`;
    if (xFormatKey !== this.xFormatKey) {
      this.xFormatKey = xFormatKey;
      this.xAxisNote.string = this.xFormat.note;
      this.xTickLabels.invalidateTickLabelSet();
    }
    const yFormatKey = `${logY} ${yStep} ${this.yFormat.note}`;
    if (yFormatKey !== this.yFormatKey) {
      this.yFormatKey = yFormatKey;
      this.yAxisNote.string = this.yFormat.note;
      this.yTickLabels.invalidateTickLabelSet();
    }
    this.layoutLabels();
  }
}
