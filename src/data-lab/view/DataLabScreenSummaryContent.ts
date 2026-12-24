/**
 * DataLabScreenSummaryContent.ts
 *
 * The accessible screen summary read by screen readers. Its "current details"
 * paragraph is live: it restates which rows the fit is using, which model is fitted
 * and what came out, in the same words as the status line and the results panel.
 */

import { DerivedProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { StringUtils } from "scenerystack/phetcommon";
import { ScreenSummaryContent } from "scenerystack/sim";
import { StringManager } from "../../i18n/StringManager.js";
import { type FitText, fitSentence } from "./fitText.js";

export class DataLabScreenSummaryContent extends ScreenSummaryContent {
  public constructor(fitTextProperty: TReadOnlyProperty<FitText>) {
    const a11y = StringManager.getInstance().getDataLabA11yStrings();

    super({
      playAreaContent: a11y.screenSummary.playAreaStringProperty,
      controlAreaContent: a11y.screenSummary.controlAreaStringProperty,
      currentDetailsContent: new DerivedProperty(
        [fitTextProperty, a11y.currentDetailsStringProperty],
        (fitText, pattern) =>
          StringUtils.fillIn(pattern, {
            status: `${fitText.status}.`,
            model: fitText.modelName,
            results: fitSentence(fitText),
          }),
      ),
      interactionHintContent: a11y.screenSummary.interactionHintStringProperty,
    });
  }
}
