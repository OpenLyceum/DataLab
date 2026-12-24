import { StringUtils } from "scenerystack/phetcommon";
import { FIT_TEXT_SETTINGS } from "../../DataLabConstants.js";
/**
 * fitText.ts
 *
 * The words that describe the current selection and fit. One source for the
 * status line under the graphs, the results panel, the copied summary and the
 * screen-reader summary, so they always say the same thing.
 */

import { DerivedProperty, type TReadOnlyProperty } from "scenerystack/axon";
import {
  fitEquation,
  fitParameterUnit,
  formatSignificant,
  formatWithUncertainty,
  MODEL_SYMBOLS,
  withUnit,
} from "../../common/model/formatFit.js";
import {
  type FitFailure,
  FitFailureReason,
  FitModel,
  type FitModelValue,
  type FitSuccess,
  requiresPositiveX,
} from "../../common/model/leastSquares.js";
import { FIT_DISPLAY } from "../../DataLabConstants.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { DataLabModel, PinnedFit } from "../model/DataLabModel.js";

export type FitText = {
  /** "Using 31 of 61 rows · Time from 0 s to 1.5 s". */
  readonly status: string;
  /** Translated name of the model: "Linear". */
  readonly modelName: string;
  /** "y = m·x + b". */
  readonly equation: string;
  /** The parameters alone, or the reason there is no fit: what an announcement says first. */
  readonly mainResult: string;
  /** One line per parameter and statistic, or the reason there is no fit. */
  readonly lines: readonly string[];
  /** A caution about the uncertainties, or "". */
  readonly caution: string;
};

/** The translated name of each model, as string Properties. */
export function modelNameProperties(): Record<FitModelValue, TReadOnlyProperty<string>> {
  const labels = StringManager.getInstance().getLabelStrings();
  return {
    proportional: labels.proportionalStringProperty,
    linear: labels.linearStringProperty,
    quadratic: labels.quadraticStringProperty,
    cubic: labels.cubicStringProperty,
    inverse: labels.inverseStringProperty,
    inverseSquare: labels.inverseSquareStringProperty,
    exponential: labels.exponentialStringProperty,
    quartic: labels.quarticStringProperty,
    power: labels.powerStringProperty,
    powerNoOffset: labels.powerNoOffsetStringProperty,
    shiftedInverse: labels.shiftedInverseStringProperty,
    shiftedInverseSquare: labels.shiftedInverseSquareStringProperty,
    exponentialBackground: labels.exponentialBackgroundStringProperty,
    inverseExponential: labels.inverseExponentialStringProperty,
    logarithmic: labels.logarithmicStringProperty,
    sine: labels.sineStringProperty,
    dampedSine: labels.dampedSineStringProperty,
    sineSeries: labels.sineSeriesStringProperty,
    gaussian: labels.gaussianStringProperty,
  };
}

type Labels = ReturnType<StringManager["getLabelStrings"]>;

function yBounds(range: { min: number; max: number }, unit: string, labels: Labels): string {
  return StringUtils.fillIn(labels.rectangleBoundsStringProperty.value, {
    min: withUnit(formatSignificant(range.min), unit),
    max: withUnit(formatSignificant(range.max), unit),
  });
}

function unsupportedPattern(model: FitModelValue, labels: Labels): string {
  return requiresPositiveX(model)
    ? labels.statusNonpositiveStringProperty.value
    : labels.statusUnsupportedStringProperty.value;
}

function statusText(model: DataLabModel, labels: Labels): string {
  const inclusion = model.inclusionProperty.value;
  const range = model.rangeProperty.value;
  const xColumn = model.xColumnProperty.value;
  const xUnit = xColumn?.unit ?? "";
  const used = inclusion.indices.length;
  const total = model.datasetProperty.value.rowCount;
  const status = range
    ? StringUtils.fillIn(labels.statusRangeStringProperty.value, {
        used,
        total,
        name: xColumn?.name ?? "x",
        min: withUnit(formatSignificant(range.min), xUnit),
        max: withUnit(formatSignificant(range.max), xUnit),
      })
    : StringUtils.fillIn(labels.statusAllStringProperty.value, { used, total });
  const notes = [status];
  if (range?.y) {
    notes.push(yBounds(range.y, model.yColumnProperty.value?.unit ?? "", labels));
  }
  if (inclusion.skippedCount > 0) {
    notes.push(StringUtils.fillIn(labels.statusSkippedStringProperty.value, { count: inclusion.skippedCount }));
  }
  if (inclusion.unsupportedCount > 0) {
    notes.push(
      StringUtils.fillIn(unsupportedPattern(model.fitModelProperty.value, labels), {
        count: inclusion.unsupportedCount,
      }),
    );
  }
  if (inclusion.invalidUncertaintyCount > 0) {
    notes.push(
      StringUtils.fillIn(labels.statusInvalidUncertaintyStringProperty.value, {
        count: inclusion.invalidUncertaintyCount,
      }),
    );
  }
  return notes.join(" · ");
}

function parameterLines(fit: FitSuccess, xUnit: string, yUnit: string): string[] {
  const symbols = MODEL_SYMBOLS[fit.model];
  return fit.parameters.map((value, j) => {
    const formatted =
      fit.model === FitModel.EXPONENTIAL && j === 2
        ? String(value)
        : formatWithUncertainty(value, fit.standardErrors?.[j] ?? null);
    const unit = fitParameterUnit(fit.model, j, xUnit, yUnit);
    return `${symbols[j]} = ${withUnit(formatted, unit)}`;
  });
}

/** One line per parameter, then RMSE, R² and the number of points. */
function successLines(fit: FitSuccess, xUnit: string, yUnit: string, labels: Labels): string[] {
  const lines = parameterLines(fit, xUnit, yUnit);
  if (fit.rmse !== null) {
    lines.push(
      StringUtils.fillIn(labels.rmseStringProperty.value, {
        value: withUnit(formatSignificant(fit.rmse, FIT_TEXT_SETTINGS.RMSE_FORMAT_SIGNIFICANT_DIGITS), yUnit),
      }),
    );
  }
  if (fit.reducedChiSquared !== null) {
    lines.push(
      StringUtils.fillIn(labels.reducedChiSquaredStringProperty.value, {
        value: formatSignificant(fit.reducedChiSquared),
      }),
    );
  }
  if (fit.rSquared !== null) {
    lines.push(
      StringUtils.fillIn(labels.rSquaredStringProperty.value, {
        value: formatSignificant(fit.rSquared, FIT_DISPLAY.R_SQUARED_DIGITS),
      }),
    );
  }
  lines.push(StringUtils.fillIn(labels.pointsUsedStringProperty.value, { count: fit.count }));
  return lines;
}

function cautionText(fit: FitSuccess, labels: Labels): string {
  if (fit.degreesOfFreedom === 0) {
    if (fit.standardErrors !== null) {
      return "";
    }
    return labels.noScatterStringProperty.value;
  }
  if (fit.degreesOfFreedom < FIT_DISPLAY.CAUTION_DEGREES_OF_FREEDOM) {
    return labels.fewPointsStringProperty.value;
  }
  // The weighted uncertainties are the supplied σ taken at face value, so a χ² far
  // from 1 says they should not be.
  if (fit.reducedChiSquared !== null && fit.reducedChiSquared > FIT_DISPLAY.REDUCED_CHI_SQUARED_HIGH) {
    return labels.chiSquaredHighStringProperty.value;
  }
  if (fit.reducedChiSquared !== null && fit.reducedChiSquared < FIT_DISPLAY.REDUCED_CHI_SQUARED_LOW) {
    return labels.chiSquaredLowStringProperty.value;
  }
  return "";
}

function failureLine(fit: FitFailure, labels: Labels): string {
  if (fit.reason === FitFailureReason.NONLINEAR_FAILURE) {
    return labels.nonlinearFailureStringProperty.value;
  }
  if (fit.reason === FitFailureReason.INVALID_UNCERTAINTY) {
    return StringUtils.fillIn(labels.statusInvalidUncertaintyStringProperty.value, { count: fit.count });
  }
  if (fit.reason === FitFailureReason.UNSUPPORTED_X) {
    return StringUtils.fillIn(unsupportedPattern(fit.model, labels), { count: fit.count });
  }
  const pattern =
    fit.reason === FitFailureReason.TOO_FEW_POINTS
      ? labels.tooFewPointsStringProperty.value
      : fit.reason === FitFailureReason.ALL_X_ZERO
        ? labels.allXZeroStringProperty.value
        : labels.tooFewDistinctXStringProperty.value;
  return StringUtils.fillIn(pattern, { required: fit.required });
}

/** Lines run together for speech, without the full stops some of them end with. */
function joined(lines: readonly string[]): string {
  return lines
    .filter((line) => line !== "")
    .map((line) => line.replace(/\.$/, ""))
    .join("; ");
}

/** Everything the results panel shows, as one sentence. */
export function fitSentence(text: FitText): string {
  return `${joined([text.equation, ...text.lines, text.caution])}.`;
}

/** A Property holding the current description; it follows the model and the language. */
export function createFitTextProperty(model: DataLabModel): TReadOnlyProperty<FitText> {
  const labels = StringManager.getInstance().getLabelStrings();
  const names = modelNameProperties();
  return DerivedProperty.deriveAny(
    [
      model.datasetProperty,
      // The names and units come from the columns, which can change (a column
      // deleted to their left) without the numbers, and so the fit, changing.
      model.xColumnProperty,
      model.yColumnProperty,
      model.inclusionProperty,
      model.fitProperty,
      model.rangeProperty,
      ...Object.values(names),
      labels.statusAllStringProperty,
      labels.statusRangeStringProperty,
      labels.rectangleBoundsStringProperty,
      labels.statusSkippedStringProperty,
      labels.statusInvalidUncertaintyStringProperty,
      labels.reducedChiSquaredStringProperty,
      labels.statusUnsupportedStringProperty,
      labels.statusNonpositiveStringProperty,
      labels.pointsUsedStringProperty,
      labels.rmseStringProperty,
      labels.rSquaredStringProperty,
      labels.tooFewPointsStringProperty,
      labels.tooFewDistinctXStringProperty,
      labels.allXZeroStringProperty,
      labels.noScatterStringProperty,
      labels.nonlinearFailureStringProperty,
      labels.fewPointsStringProperty,
      labels.chiSquaredHighStringProperty,
      labels.chiSquaredLowStringProperty,
    ],
    (): FitText => {
      const fit = model.fitProperty.value;
      const xUnit = model.xColumnProperty.value?.unit ?? "";
      const yUnit = model.yColumnProperty.value?.unit ?? "";
      return {
        status: statusText(model, labels),
        modelName: names[fit.model].value,
        equation: fitEquation(fit.model, model.xColumnProperty.value?.name, model.yColumnProperty.value?.name),
        mainResult: fit.ok ? joined(parameterLines(fit, xUnit, yUnit)) : joined([failureLine(fit, labels)]),
        lines: fit.ok ? successLines(fit, xUnit, yUnit, labels) : [failureLine(fit, labels)],
        caution: fit.ok ? cautionText(fit, labels) : "",
      };
    },
  );
}

export function pinnedFitText(pin: PinnedFit): FitText {
  const labels = StringManager.getInstance().getLabelStrings();
  const { fit, xColumn, yColumn, range } = pin;
  return {
    status:
      StringUtils.fillIn(labels.pinnedRangeStringProperty.value, {
        min: withUnit(formatSignificant(range.min), xColumn.unit),
        max: withUnit(formatSignificant(range.max), xColumn.unit),
      }) + (range.y ? ` · ${yBounds(range.y, yColumn.unit, labels)}` : ""),
    modelName: modelNameProperties()[fit.model].value,
    equation: fitEquation(fit.model, xColumn.name, yColumn.name),
    mainResult: joined(parameterLines(fit, xColumn.unit, yColumn.unit)),
    lines: successLines(fit, xColumn.unit, yColumn.unit, labels),
    caution: cautionText(fit, labels),
  };
}

/** The fit as plain text, for pasting into a lab report. */
export function fitSummary(text: FitText): string {
  return [`${text.modelName}: ${text.equation}`, ...text.lines, text.caution, text.status]
    .filter((line) => line !== "")
    .join("\n");
}
