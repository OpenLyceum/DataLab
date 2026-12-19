/**
 * DataLabScreenView.ts
 *
 * Lays out the Data Lab screen in three columns: the data table with its import
 * and export buttons on the left; the graph, the residual graph, the range fields,
 * the scale options and the status line in the middle; the column choosers, the fit
 * model, the results and the actions on a fit (copy, export, pin) on the right.
 * Every column ends above the screen's bottom margin: the table takes whatever
 * height the buttons around it leave.
 *
 * Text-entry controls (the table, the column choosers, the range fields) are real
 * HTML elements mounted through Scenery's DOM node; everything else is Scenery.
 */

import { Multilink, StringProperty } from "scenerystack/axon";
import { type EmptySelfOptions, optionize } from "scenerystack/phet-core";
import { StringUtils } from "scenerystack/phetcommon";
import { HBox, Node, RichText, Text, VBox } from "scenerystack/scenery";
import { ResetAllButton } from "scenerystack/scenery-phet";
import { ScreenView, type ScreenViewOptions } from "scenerystack/sim";
import { Checkbox } from "scenerystack/sun";
import { Utterance } from "scenerystack/utterance-queue";
import { FLAT_RESET_ALL_BUTTON_OPTIONS } from "../../common/DataLabButtonOptions.js";
import DataLabColors from "../../DataLabColors.js";
import {
  FONTS,
  LAYOUT,
  PLOT_HEIGHT,
  PLOT_LEFT,
  PLOT_WIDTH,
  RESIDUAL_PLOT_GAP,
  RESIDUAL_PLOT_HEIGHT,
  RIGHT_COLUMN_WIDTH,
  SCREEN_VIEW_MARGIN,
  TABLE_WIDTH,
} from "../../DataLabConstants.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { DataLabPreferencesModel } from "../../preferences/DataLabPreferencesModel.js";
import type { DataLabModel } from "../model/DataLabModel.js";
import { ButtonTooltip } from "./ButtonTooltip.js";
import { createFitControlsColumn } from "./createFitControlsColumn.js";
import { createIconButton } from "./createIconButton.js";
import { createImportExportControls } from "./createImportExportControls.js";
import { DataLabScreenSummaryContent } from "./DataLabScreenSummaryContent.js";
import { DataTableNode } from "./DataTableNode.js";
import { escapeMarkup } from "./escapeMarkup.js";
import { createFitTextProperty, pinnedFitText } from "./fitText.js";
import { GraphView } from "./GraphView.js";
import { Icons } from "./icons.js";
import { PlotNode } from "./PlotNode.js";
import { createRangeControls } from "./RangeControls.js";
import { ResidualPlotNode } from "./ResidualPlotNode.js";
import { createRunControls } from "./RunControls.js";
import { showFitComparison } from "./showFitComparison.js";
import { showRangeAnalysis } from "./showRangeAnalysis.js";

export type DataLabScreenViewOptions = ScreenViewOptions;

export class DataLabScreenView extends ScreenView {
  /** The visible x and y intervals; created in the constructor, once the model is known. */
  private readonly graphView: GraphView;

  /** A short notice about the last import, paste or copy; "" when there is nothing to say. */
  private readonly messageProperty = new StringProperty("");

  public constructor(
    model: DataLabModel,
    preferences: DataLabPreferencesModel,
    providedOptions?: DataLabScreenViewOptions,
  ) {
    const fitTextProperty = createFitTextProperty(model);
    const options = optionize<DataLabScreenViewOptions, EmptySelfOptions, ScreenViewOptions>()(
      {
        screenSummaryContent: new DataLabScreenSummaryContent(fitTextProperty),
      },
      providedOptions,
    );
    super(options);

    this.graphView = new GraphView(model);
    const graphView = this.graphView;

    const labels = StringManager.getInstance().getLabelStrings();
    const a11y = StringManager.getInstance().getDataLabA11yStrings();
    const bounds = this.layoutBounds;
    const textOptions = { font: FONTS.CONTROL, fill: DataLabColors.textColorProperty };

    const runs = createRunControls(model, graphView, preferences, this.messageProperty);
    const tableBar = createImportExportControls(model, graphView, runs, this.messageProperty);

    // ── Table ─────────────────────────────────────────────────────────────────
    const aroundTable = [runs.runRow, tableBar.importButtons, tableBar.tableButtons, tableBar.fileButtons];
    const tableHeight =
      bounds.height -
      2 * SCREEN_VIEW_MARGIN -
      aroundTable.reduce((sum, row) => sum + row.height, 0) -
      aroundTable.length * LAYOUT.STACK_SPACING;
    const table = new DataTableNode(model, { width: TABLE_WIDTH, height: tableHeight });
    const leftColumn = new VBox({
      align: "left",
      spacing: LAYOUT.STACK_SPACING,
      children: [runs.runRow, tableBar.importButtons, table, tableBar.tableButtons, tableBar.fileButtons],
      left: bounds.minX + SCREEN_VIEW_MARGIN,
      top: bounds.minY + SCREEN_VIEW_MARGIN,
    });
    this.addChild(leftColumn);

    // ── Graphs ────────────────────────────────────────────────────────────────
    const plot = new PlotNode(model, graphView, { viewWidth: PLOT_WIDTH, viewHeight: PLOT_HEIGHT });
    // Position by the plot rectangle, not by bounds that change with the tick labels.
    plot.x = PLOT_LEFT;
    plot.y = bounds.minY + SCREEN_VIEW_MARGIN + LAYOUT.PLOT_TOP_OFFSET;
    const residualPlot = new ResidualPlotNode(model, graphView, {
      viewWidth: PLOT_WIDTH,
      viewHeight: RESIDUAL_PLOT_HEIGHT,
    });
    residualPlot.x = PLOT_LEFT;
    residualPlot.y = plot.y + PLOT_HEIGHT + RESIDUAL_PLOT_GAP;
    const graphs = new Node({ children: [plot, residualPlot], excludeInvisibleChildrenFromBounds: true });
    this.addChild(graphs);
    // The two graphs share an x axis; its numbers are printed under the lower one.
    preferences.showResidualsProperty.link((showResiduals) => {
      residualPlot.visible = showResiduals;
      plot.frame.setXLabelsVisible(!showResiduals);
    });

    // ── Range ─────────────────────────────────────────────────────────────────
    const rangeRow = createRangeControls(model, graphView.rectangleSelectionProperty);
    const clearRangeButton = createIconButton(Icons.clearRange(), labels.clearRangeStringProperty, () =>
      model.clearRange(),
    );
    const zoomButton = createIconButton(Icons.zoomIn(), labels.zoomToRangeStringProperty, () => {
      const range = model.rangeProperty.value;
      if (range) {
        graphView.zoomToRange(range);
      }
    });
    const autoScaleButton = createIconButton(Icons.autoScale(), labels.autoScaleStringProperty, () =>
      graphView.autoScale(),
    );
    model.rangeProperty.link((range) => {
      clearRangeButton.enabled = range !== null;
      zoomButton.enabled = range !== null;
    });
    graphView.isAutoScaledProperty.link((isAutoScaled) => {
      autoScaleButton.enabled = !isAutoScaled;
    });

    const analyzeButton = createIconButton(Icons.statistics(), labels.rangeAnalysisStringProperty, () =>
      showRangeAnalysis(model),
    );
    const rangeButtons = new HBox({
      spacing: LAYOUT.BUTTON_ROW_SPACING,
      children: [clearRangeButton, zoomButton, autoScaleButton, analyzeButton],
    });

    const pinButton = createIconButton(Icons.pin(), labels.pinFitStringProperty, () => model.pinFit());
    const removePinButton = createIconButton(Icons.unpin(), labels.removePinnedFitStringProperty, () =>
      model.clearPinnedFit(),
    );
    const compareButton = createIconButton(Icons.compare(), labels.compareFitsStringProperty, () => {
      const pin = model.pinnedFitProperty.value;
      if (pin) {
        showFitComparison(fitTextProperty.value, pinnedFitText(pin));
      }
    });
    const pinLegend = new Text(labels.pinnedFitLegendStringProperty, {
      font: FONTS.NOTE,
      fill: DataLabColors.pinnedFitColorProperty,
      maxWidth: RIGHT_COLUMN_WIDTH,
    });
    Multilink.multilink([model.rangeProperty, model.fitProperty, model.pinnedFitProperty], (range, fit, pin) => {
      pinButton.enabled = range !== null && fit.ok && pin === null;
      removePinButton.enabled = pin !== null;
      compareButton.enabled = pin !== null;
      pinLegend.visible = pin !== null;
    });

    const logXCheckbox = new Checkbox(graphView.logXProperty, new Text(labels.logXStringProperty, textOptions), {
      accessibleName: labels.logXStringProperty,
    });
    const logYCheckbox = new Checkbox(graphView.logYProperty, new Text(labels.logYStringProperty, textOptions), {
      accessibleName: labels.logYStringProperty,
    });
    const rectangleCheckbox = new Checkbox(
      graphView.rectangleSelectionProperty,
      new Text(labels.rectangleSelectionStringProperty, textOptions),
      {
        accessibleName: labels.rectangleSelectionStringProperty,
      },
    );
    const logNotice = new Text("", { ...textOptions, maxWidth: PLOT_WIDTH });
    const scales = new HBox({
      spacing: LAYOUT.STACK_SPACING,
      children: [logXCheckbox, logYCheckbox, rectangleCheckbox, logNotice],
    });

    const statusText = new Text("", { ...textOptions, maxWidth: PLOT_WIDTH + LAYOUT.STATUS_EXTRA_WIDTH });
    const liveStatus = new Node({ tagName: "div", ariaRole: "status" });
    liveStatus.setPDOMAttribute("aria-live", "polite");
    liveStatus.setPDOMAttribute("aria-atomic", "true");
    Multilink.multilink(
      [fitTextProperty, graphView.hiddenCountProperty, labels.logHiddenStringProperty, this.messageProperty],
      (fitText, hidden, pattern, message) => {
        const notice = hidden ? StringUtils.fillIn(pattern, { count: hidden }) : "";
        statusText.string = fitText.status;
        logNotice.string = notice;
        const announcement = [fitText.status, notice, message].filter(Boolean).join(". ");
        if (liveStatus.innerContent !== announcement) {
          liveStatus.innerContent = announcement;
        }
      },
    );
    // The hint wraps rather than shrinking to fit one line, so it stays readable.
    const messageText = new RichText("", {
      font: FONTS.NOTE,
      fill: DataLabColors.textColorProperty,
      lineWrap: PLOT_WIDTH + LAYOUT.GRAPH_FOOTER_LEFT_INSET,
    });
    Multilink.multilink(
      [this.messageProperty, labels.dragHintStringProperty, labels.localOnlyStringProperty],
      (message, dragHint, localOnly) => {
        messageText.string = escapeMarkup(message === "" ? `${dragHint} ${localOnly}` : message);
      },
    );

    const belowPlots = new VBox({
      align: "left",
      spacing: LAYOUT.BUTTON_ROW_SPACING,
      children: [rangeRow, rangeButtons, scales, statusText, messageText],
      left: PLOT_LEFT - LAYOUT.GRAPH_FOOTER_LEFT_INSET,
      top: residualPlot.y + RESIDUAL_PLOT_HEIGHT + LAYOUT.GRAPH_FOOTER_TOP_GAP,
    });
    this.addChild(belowPlots);

    // ── Right column ──────────────────────────────────────────────────────────
    const fitColumn = createFitControlsColumn(
      model,
      fitTextProperty,
      graphs,
      this.messageProperty,
      [pinButton, compareButton, removePinButton],
      [pinLegend],
    );
    fitColumn.node.top = bounds.minY + SCREEN_VIEW_MARGIN;
    fitColumn.node.left = bounds.maxX - SCREEN_VIEW_MARGIN - RIGHT_COLUMN_WIDTH;
    this.addChild(fitColumn.node);

    // ── Reset All ─────────────────────────────────────────────────────────────
    const resetAllButton = new ResetAllButton({
      ...FLAT_RESET_ALL_BUTTON_OPTIONS,
      listener: () => {
        model.reset();
        this.reset();
      },
      right: bounds.maxX - SCREEN_VIEW_MARGIN,
      bottom: bounds.maxY - SCREEN_VIEW_MARGIN,
    });
    this.addChild(resetAllButton);

    // ── Keyboard / reading order ──────────────────────────────────────────────
    this.addChild(fitColumn.fitModelPopup);
    this.addChild(liveStatus);
    ButtonTooltip.install(this, bounds);
    this.addChild(
      new Node({
        pdomOrder: [
          runs.newRunButton,
          runs.manageRunButton,
          tableBar.openButton,
          tableBar.pasteButton,
          tableBar.sampleButton,
          runs.captureButton,
          tableBar.addRowButton,
          tableBar.addColumnButton,
          tableBar.exportButton,
          tableBar.undoButton,
          tableBar.redoButton,
          tableBar.calculatedButton,
          runs.loadSessionButton,
          runs.saveSessionButton,
          plot.rangeStartHandle,
          plot.rangeEndHandle,
          clearRangeButton,
          zoomButton,
          autoScaleButton,
          analyzeButton,
          logXCheckbox,
          logYCheckbox,
          rectangleCheckbox,
          liveStatus,
          fitColumn.fitModelComboBox,
          fitColumn.copyButton,
          fitColumn.exportGraphButton,
          pinButton,
          compareButton,
          removePinButton,
          resetAllButton,
        ],
      }),
    );

    // ── Accessibility: context responses ──────────────────────────────────────
    const fitUtterance = new Utterance();
    const onFitTextChange = (fitText: { readonly modelName: string; readonly status: string }) => {
      fitUtterance.alert = StringUtils.fillIn(a11y.responses.fitUpdatedStringProperty.value, {
        model: fitText.modelName,
        status: fitText.status,
      });
      this.addAccessibleContextResponse(fitUtterance);
    };
    fitTextProperty.lazyLink(onFitTextChange);

    const pinUtterance = new Utterance();
    const onPinChange = (pin: unknown) => {
      pinUtterance.alert = pin
        ? a11y.responses.fitPinnedStringProperty.value
        : a11y.responses.pinRemovedStringProperty.value;
      this.addAccessibleContextResponse(pinUtterance);
    };
    model.pinnedFitProperty.lazyLink(onPinChange);

    const rangeUtterance = new Utterance();
    const onRangeChange = (range: unknown) => {
      if (range === null) {
        rangeUtterance.alert = a11y.responses.rangeClearedStringProperty.value;
        this.addAccessibleContextResponse(rangeUtterance);
      }
    };
    model.rangeProperty.lazyLink(onRangeChange);

    this.addDisposable({
      dispose: () => {
        fitTextProperty.unlink(onFitTextChange);
        model.pinnedFitProperty.unlink(onPinChange);
        model.rangeProperty.unlink(onRangeChange);
      },
    });
  }

  /** Resets view-side state. The table is kept; see DataLabModel.reset(). */
  public reset(): void {
    this.graphView.rectangleSelectionProperty.reset();
    this.graphView.setLogAxes(false, false);
    this.graphView.autoScale();
    this.messageProperty.reset();
  }
}
