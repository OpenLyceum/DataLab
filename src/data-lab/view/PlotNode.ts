import { PLOT_NODE_SETTINGS } from "../../DataLabConstants.js";
/**
 * PlotNode.ts
 *
 * The main graph: the chosen y column against the chosen x column, the fitted
 * curve, and the selected x range drawn as a band with a handle on each edge.
 *
 * Gestures: drag across the plot to mark a new range; drag an edge to resize it;
 * drag the band to move it. From the keyboard, Tab to an edge: ←/→ move it to the
 * neighbouring data point, Shift+←/→ move it a hundredth of the axis, Page Up/Down
 * move ten points, Home/End go to the ends of the data.
 *
 * Zoom and pan (see GraphGestures): wheel or pinch on the plot, wheel or drag on an
 * axis, Shift+drag on the plot. The range lives in data units in the model, so
 * zooming never changes which rows are used.
 *
 * A drag normally writes the range to the model on every move, so the fit follows
 * the pointer. An iterative model on a long table can take seconds per fit; there
 * the drag moves only the band, and the range is written once, on release. The same
 * goes for a held key.
 */

import { BooleanProperty, DerivedProperty, Multilink, type TReadOnlyProperty } from "scenerystack/axon";
import { clamp, Matrix3 } from "scenerystack/dot";
import { Shape } from "scenerystack/kite";
import { DragListener, KeyboardListener, Line, Node, Path, Rectangle } from "scenerystack/scenery";
import { columnLabel } from "../../common/model/Dataset.js";
import { withUnit } from "../../common/model/formatFit.js";
import { orderedRange, type XRange } from "../../common/model/includedRows.js";
import { type FitSuccess, fitPole, isIterativeModel } from "../../common/model/leastSquares.js";
import { axisCoordinate, axisValue } from "../../common/view/axisRange.js";
import { ChartFrameNode } from "../../common/view/ChartFrameNode.js";
import { curveSamples } from "../../common/view/curveSamples.js";
import { installGraphGestures } from "../../common/view/GraphGestures.js";
import { PointsCanvasNode } from "../../common/view/PointsCanvasNode.js";
import DataLabColors from "../../DataLabColors.js";
import { LAYOUT, PLOT } from "../../DataLabConstants.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { DataLabModel } from "../model/DataLabModel.js";
import type { GraphView } from "./GraphView.js";

export type PlotNodeOptions = {
  readonly viewWidth: number;
  readonly viewHeight: number;
};

export class PlotNode extends Node {
  public readonly frame: ChartFrameNode;
  public readonly rangeStartHandle: Node;
  public readonly rangeEndHandle: Node;

  /** True while a pointer drag or a held key is moving the range. */
  public readonly isRangeGestureProperty: TReadOnlyProperty<boolean>;

  public constructor(model: DataLabModel, graphView: GraphView, options: PlotNodeOptions) {
    super();
    const { viewWidth, viewHeight } = options;
    const a11y = StringManager.getInstance().getDataLabA11yStrings();

    const frame = new ChartFrameNode({ viewWidth, viewHeight, xAxisStripHeight: PLOT.X_AXIS_STRIP_HEIGHT });
    const xAxisRangeProperty = graphView.xAxisRangeProperty;
    this.frame = frame;
    frame.chartRectangle.cursor = "crosshair";
    const chartTransform = frame.chartTransform;

    const points = new PointsCanvasNode(chartTransform, viewWidth, viewHeight);
    const fitCurve = new Path(null, {
      stroke: DataLabColors.fitLineColorProperty,
      lineWidth: PLOT.CURVE_LINE_WIDTH,
      pickable: false,
    });
    const pinnedCurve = new Path(null, {
      stroke: DataLabColors.pinnedFitColorProperty,
      lineWidth: PLOT.CURVE_LINE_WIDTH,
      lineDash: [...PLOT.PINNED_DASH],
      pickable: false,
    });
    const band = new Rectangle(0, 0, 1, viewHeight, {
      fill: DataLabColors.rangeBandColorProperty,
      cursor: "grab",
    });
    frame.plotLayer.addChild(band);
    frame.plotLayer.addChild(points);
    frame.plotLayer.addChild(fitCurve);
    frame.plotLayer.addChild(pinnedCurve);

    const toX = (value: number) => axisCoordinate(value, graphView.logXProperty.value);
    const fromX = (value: number) => axisValue(value, graphView.logXProperty.value);
    const toY = (value: number) => axisCoordinate(value, graphView.logYProperty.value);
    const xFromPointer = (globalPoint: { x: number; y: number }): number => {
      const viewX = clamp(frame.plotLayer.globalToLocalPoint(globalPoint as never).x, 0, viewWidth);
      return fromX(chartTransform.viewToModelX(viewX));
    };

    const yFromPointer = (globalPoint: { x: number; y: number }): number => {
      const local = frame.plotLayer.globalToLocalPoint(globalPoint as never);
      return axisValue(chartTransform.viewToModelY(clamp(local.y, 0, viewHeight)), graphView.logYProperty.value);
    };

    // A second finger turns a one-finger range gesture into a pinch: the gesture is
    // interrupted and the range goes back to what it was when the gesture began.
    const rangeListeners: DragListener[] = [];
    let rangeBeforeGesture: XRange | null = null;
    const isRangeGestureProperty = new BooleanProperty(false);
    this.isRangeGestureProperty = isRangeGestureProperty;
    /** The range being dragged while the fit waits for the release; undefined otherwise. */
    let previewRange: XRange | undefined;
    let defersFit = false;
    const currentRange = (): XRange | null => previewRange ?? model.rangeProperty.value;
    const beginRangeGesture = () => {
      rangeBeforeGesture = model.rangeProperty.value;
      isRangeGestureProperty.value = true;
      defersFit =
        isIterativeModel(model.fitModelProperty.value) &&
        model.inclusionProperty.value.validCount > PLOT.LIVE_FIT_MAX_POINTS;
    };
    /** Moves the range during a gesture, in the model or — when the fit is slow — in the preview. */
    const dragRange = (a: number, b: number, y?: XRange) => {
      if (!defersFit) {
        model.setRange(a, b, y);
      } else if (Number.isFinite(a) && Number.isFinite(b)) {
        previewRange = y ? { ...orderedRange(a, b), y } : orderedRange(a, b);
        updateRange();
      }
    };
    const endRangeGesture = () => {
      if (previewRange) {
        const { min, max, y } = previewRange;
        previewRange = undefined;
        model.setRange(min, max, y);
      }
      isRangeGestureProperty.value = false;
    };
    const abandonRangeGesture = () => {
      if (isRangeGestureProperty.value) {
        previewRange = undefined;
        for (const listener of rangeListeners) {
          listener.interrupt();
        }
        model.rangeProperty.value = rangeBeforeGesture;
        isRangeGestureProperty.value = false;
      }
    };

    // ── Edge handles ─────────────────────────────────────────────────────────
    const createHandle = (accessibleName: TReadOnlyProperty<string>, isStart: boolean) => {
      const handle = new Node({
        cursor: "ew-resize",
        // A slider, so that screen readers pass the arrow keys on and read the position.
        tagName: "div",
        ariaRole: "slider",
        focusable: true,
        accessibleName,
        // A slider takes its name from an attribute, not from its content.
        accessibleNameBehavior: (_node, nameOptions, name) => {
          nameOptions.ariaLabel = name;
          return nameOptions;
        },
        accessibleHelpText: a11y.controls.rangeHelpStringProperty,
        children: [
          new Rectangle(-PLOT.HANDLE_HALF_WIDTH, 0, 2 * PLOT.HANDLE_HALF_WIDTH, viewHeight, { fill: "transparent" }),
          new Line(0, 0, 0, viewHeight, {
            stroke: DataLabColors.fitLineColorProperty,
            lineWidth: PLOT_NODE_SETTINGS.HANDLE_LINE_WIDTH,
          }),
          new Path(Shape.regularPolygon(3, PLOT.HANDLE_GRIP_RADIUS).transformed(Matrix3.rotation2(Math.PI / 2)), {
            fill: DataLabColors.fitLineColorProperty,
            y: PLOT.HANDLE_GRIP_RADIUS - 2,
          }),
        ],
      });

      // The bound this handle does not own stays put for the whole gesture, so the
      // two edges can cross without the drag jumping to the other one.
      let anchor = 0;
      // Pointer-only: the KeyboardListener below is the keyboard path. It snaps to data points and
      // binds Page Up/Down and Home/End, which a KeyboardDragListener cannot express.
      const handleListener = new DragListener({
        start: () => {
          beginRangeGesture();
          const range = model.rangeProperty.value;
          anchor = range ? (isStart ? range.max : range.min) : 0;
        },
        drag: (event) => dragRange(anchor, xFromPointer(event.pointer.point), currentRange()?.y),
        end: endRangeGesture,
      });
      rangeListeners.push(handleListener);
      handle.addInputListener(handleListener);

      // Keys hold a gesture too, from the first press to the release: with a slow model
      // the fit waits for the end of it. An edge stops at the other one. Crossing would
      // leave the focus on the wrong edge and drag along the one nobody touched.
      let isKeyGesture = false;
      const moveTo = (x: number) => {
        const range = currentRange();
        if (range) {
          if (!isKeyGesture) {
            isKeyGesture = true;
            beginRangeGesture();
          }
          dragRange(
            isStart ? Math.min(x, range.max) : range.min,
            isStart ? range.max : Math.max(x, range.min),
            range.y,
          );
        }
      };
      const endKeyGesture = () => {
        if (isKeyGesture) {
          isKeyGesture = false;
          endRangeGesture();
        }
      };
      handle.addInputListener({ keyup: endKeyGesture, blur: endKeyGesture });
      handle.addInputListener(
        new KeyboardListener({
          keys: ["arrowLeft", "arrowRight", "shift+arrowLeft", "shift+arrowRight", "pageUp", "pageDown", "home", "end"],
          fireOnHold: true,
          fire: (_event, keysPressed) => {
            const range = currentRange();
            const values = model.distinctXValues().filter((value) => Number.isFinite(toX(value)));
            if (!range || values.length === 0) {
              return;
            }
            const current = isStart ? range.min : range.max;
            const first = values[0] as number;
            const last = values[values.length - 1] as number;
            // Index of the data point `count` places to the right (or left) of the edge.
            const stepPoints = (count: number): number => {
              if (count > 0) {
                const next = values.findIndex((value) => value > current);
                return next === -1 ? last : (values[Math.min(next + count - 1, values.length - 1)] as number);
              }
              const previous = values.findLastIndex((value) => value < current);
              return previous === -1 ? first : (values[Math.max(previous + count + 1, 0)] as number);
            };
            const fineStep = xAxisRangeProperty.value.getLength() * PLOT.FINE_STEP_FRACTION;
            switch (keysPressed) {
              case "arrowLeft":
                moveTo(stepPoints(-1));
                break;
              case "arrowRight":
                moveTo(stepPoints(1));
                break;
              case "shift+arrowLeft":
                moveTo(fromX(toX(current) - fineStep));
                break;
              case "shift+arrowRight":
                moveTo(fromX(toX(current) + fineStep));
                break;
              case "pageDown":
                moveTo(stepPoints(-PLOT.PAGE_POINTS));
                break;
              case "pageUp":
                moveTo(stepPoints(PLOT.PAGE_POINTS));
                break;
              case "home":
                moveTo(first);
                break;
              case "end":
                moveTo(last);
                break;
              default:
                break;
            }
          },
        }),
      );
      return handle;
    };
    const rangeStartHandle = createHandle(a11y.controls.rangeStartStringProperty, true);
    const rangeEndHandle = createHandle(a11y.controls.rangeEndStringProperty, false);
    this.rangeStartHandle = rangeStartHandle;
    this.rangeEndHandle = rangeEndHandle;

    // ── Sweep a new range across empty plot area ──────────────────────────────
    // With Shift held, the same drag pans both axes instead.
    // Pointer-only: the keyboard path is the two focusable edge handles above (arrow/Page/Home/End).
    let sweepStart = 0;
    let sweepY = 0;
    let isPanning = false;
    let panStart = { x: 0, y: 0 };
    let panXRange = graphView.xAxisRangeProperty.value;
    let panYRange = graphView.yAxisRangeProperty.value;
    const sweepListener = new DragListener({
      start: (event) => {
        isPanning = event.domEvent instanceof MouseEvent && event.domEvent.shiftKey;
        if (isPanning) {
          panStart = frame.globalToLocalPoint(event.pointer.point);
          panXRange = graphView.xAxisRangeProperty.value;
          panYRange = graphView.yAxisRangeProperty.value;
        } else {
          beginRangeGesture();
          sweepStart = xFromPointer(event.pointer.point);
          sweepY = yFromPointer(event.pointer.point);
        }
      },
      drag: (event) => {
        if (isPanning) {
          const point = frame.globalToLocalPoint(event.pointer.point);
          graphView.panX(panXRange, (-(point.x - panStart.x) * panXRange.getLength()) / viewWidth);
          graphView.panY(panYRange, ((point.y - panStart.y) * panYRange.getLength()) / viewHeight);
        } else {
          const y = yFromPointer(event.pointer.point);
          dragRange(
            sweepStart,
            xFromPointer(event.pointer.point),
            graphView.rectangleSelectionProperty.value
              ? { min: Math.min(sweepY, y), max: Math.max(sweepY, y) }
              : undefined,
          );
        }
      },
      end: endRangeGesture,
    });
    rangeListeners.push(sweepListener);
    frame.chartRectangle.addInputListener(sweepListener);

    // ── Drag the band to move the whole range ─────────────────────────────────
    // Pointer-only: from the keyboard, move each edge handle in turn.
    let grabOffset = 0;
    let grabWidth = 0;
    const bandListener = new DragListener({
      start: (event) => {
        beginRangeGesture();
        const range = model.rangeProperty.value;
        if (range) {
          grabOffset = xFromPointer(event.pointer.point) - range.min;
          grabWidth = range.max - range.min;
        }
      },
      drag: (event) => {
        const min = xFromPointer(event.pointer.point) - grabOffset;
        dragRange(min, min + grabWidth, currentRange()?.y);
      },
      end: endRangeGesture,
    });
    rangeListeners.push(bandListener);
    band.addInputListener(bandListener);

    this.children = [frame, rangeStartHandle, rangeEndHandle];

    // ── Zoom and pan ──────────────────────────────────────────────────────────
    installGraphGestures(frame, this, graphView, { zoomsY: true, onPinchStart: abandonRangeGesture });

    // ── Updates ───────────────────────────────────────────────────────────────
    const dataExtentProperty = new DerivedProperty([model.xColumnProperty, model.yColumnProperty], () => {
      const values = model.distinctXValues();
      return { min: values[0] ?? 0, max: values[values.length - 1] ?? 0 };
    });
    /** States a handle's position, and how far it can go: to the other edge or the end of the data. */
    const describeHandle = (handle: Node, value: number, min: number, max: number) => {
      const rounded = Number(value.toPrecision(LAYOUT.RANGE_FIELD_DIGITS));
      handle.setPDOMAttribute("aria-valuemin", Math.min(min, value));
      handle.setPDOMAttribute("aria-valuemax", Math.max(max, value));
      handle.setPDOMAttribute("aria-valuenow", value);
      handle.setPDOMAttribute("aria-valuetext", withUnit(String(rounded), model.xColumnProperty.value?.unit ?? ""));
    };
    const describeHandles = (range: XRange | null) => {
      if (range) {
        const extent = dataExtentProperty.value;
        describeHandle(rangeStartHandle, range.min, extent.min, range.max);
        describeHandle(rangeEndHandle, range.max, range.min, extent.max);
      }
    };
    const updateRange = () => {
      const range = currentRange();
      const axisMin = range ? toX(range.min) : Number.NaN;
      const axisMax = range ? toX(range.max) : Number.NaN;

      // An edge scrolled out of view is not offered as a handle. Visibility is set
      // once per edge: hiding and re-showing a focused handle would drop its focus.
      const inView = (x: number) => x >= -1 && x <= viewWidth + 1;
      const x0 = Number.isFinite(axisMin) ? chartTransform.modelToViewX(axisMin) : -Infinity;
      const x1 = Number.isFinite(axisMax) ? chartTransform.modelToViewX(axisMax) : -Infinity;
      band.visible = Number.isFinite(x1) && x1 >= 0 && x0 <= viewWidth;
      if (band.visible) {
        const start = clamp(x0, 0, viewWidth);
        const top = range?.y ? toY(range.y.max) : NaN;
        const bottom = range?.y ? toY(range.y.min) : NaN;
        const y0 = Number.isFinite(top) ? clamp(chartTransform.modelToViewY(top), 0, viewHeight) : 0;
        const y1 = Number.isFinite(bottom) ? clamp(chartTransform.modelToViewY(bottom), 0, viewHeight) : viewHeight;
        band.visible = !range?.y || Number.isFinite(top);
        band.setRect(start, y0, Math.max(clamp(x1, 0, viewWidth) - start, 1), Math.max(y1 - y0, 1));
        rangeStartHandle.x = clamp(x0, 0, viewWidth);
        rangeEndHandle.x = x1;
      }
      rangeStartHandle.visible = inView(x0);
      rangeEndHandle.visible = inView(x1);
      describeHandles(range);
    };

    const appendCurveBranch = (shape: Shape, fit: FitSuccess, min: number, max: number) => {
      const pixels = chartTransform.modelToViewX(max) - chartTransform.modelToViewX(min);
      let started = false;
      for (const x of curveSamples(fit, min, max, pixels, graphView.logXProperty.value)) {
        const y = axisCoordinate(fit.predict(fromX(x)), graphView.logYProperty.value);
        if (!Number.isFinite(y)) {
          started = false;
          continue;
        }
        const viewX = chartTransform.modelToViewX(x);
        const viewY = chartTransform.modelToViewY(y);
        if (started) {
          shape.lineTo(viewX, viewY);
        } else {
          shape.moveTo(viewX, viewY);
          started = true;
        }
      }
    };

    const curveShape = (fit: FitSuccess, xValues: readonly number[]): Shape => {
      const pole = fitPole(fit.model, fit.parameters);
      const branches = pole === null ? [xValues] : [xValues.filter((x) => x < pole), xValues.filter((x) => x > pole)];
      const shape = new Shape();
      const visible = graphView.xAxisRangeProperty.value;
      for (const branch of branches) {
        const extent = branch.reduce((bounds, x) => ({ min: Math.min(bounds.min, x), max: Math.max(bounds.max, x) }), {
          min: Number.POSITIVE_INFINITY,
          max: Number.NEGATIVE_INFINITY,
        });
        const min = Math.max(
          graphView.logXProperty.value && extent.min <= 0 ? visible.min : toX(extent.min),
          visible.min,
        );
        const max = Math.min(toX(extent.max), visible.max);
        if (!(min < max)) {
          continue;
        }
        appendCurveBranch(shape, fit, min, max);
      }
      return shape;
    };

    const updateCurve = () => {
      const fit = model.fitProperty.value;
      const x = model.xColumnProperty.value;
      const indices = model.inclusionProperty.value.indices;
      fitCurve.shape =
        fit.ok && x
          ? curveShape(
              fit,
              indices.map((index) => x.values[index] as number),
            )
          : null;
    };

    const updatePinnedCurve = () => {
      const pin = model.pinnedFitProperty.value;
      pinnedCurve.shape = pin ? curveShape(pin.fit, pin.xValues) : null;
    };

    const updateAxes = () => {
      const xColumn = model.xColumnProperty.value;
      const yColumn = model.yColumnProperty.value;
      const logX = graphView.logXProperty.value;
      const logY = graphView.logYProperty.value;
      frame.setRanges(graphView.xAxisRangeProperty.value, graphView.yAxisRangeProperty.value, logX, logY);
      frame.setAxisLabels(xColumn ? columnLabel(xColumn) : "", yColumn ? columnLabel(yColumn) : "");
      points.setPoints(
        xColumn?.values ?? [],
        yColumn?.values ?? [],
        model.inclusionProperty.value.flags,
        model.uncertaintyColumnProperty.value?.values,
        logX,
        logY,
      );
    };

    Multilink.multilink(
      [
        model.xColumnProperty,
        model.yColumnProperty,
        model.inclusionProperty,
        model.uncertaintyColumnProperty,
        graphView.xAxisRangeProperty,
        graphView.yAxisRangeProperty,
        graphView.logXProperty,
        graphView.logYProperty,
      ],
      () => {
        updateAxes();
        updateRange();
        updateCurve();
        updatePinnedCurve();
      },
    );
    model.pinnedFitProperty.lazyLink(updatePinnedCurve);
    graphView.rectangleSelectionProperty.link((rectangle) => {
      band.pickable = !rectangle;
    });
    model.rangeProperty.lazyLink(updateRange);
    model.fitProperty.lazyLink(updateCurve);
  }
}
