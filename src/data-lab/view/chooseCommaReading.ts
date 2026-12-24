/**
 * chooseCommaReading.ts
 *
 * Asks what the comma means in pasted cells such as "1,234" when neither the rest of
 * the block nor the column says: a wrong guess is wrong by a factor of 1000.
 */

import type { CommaReading } from "../../common/model/commaReading.js";
import { parseNumber } from "../../common/model/parseNumber.js";
import { openDialog } from "../../common/view/openDialog.js";
import { StringManager } from "../../i18n/StringManager.js";

/** Shows `text` read both ways and calls `onChoose` with the reading picked, or `onCancel`. */
export function chooseCommaReading(
  text: string,
  onChoose: (reading: CommaReading) => void,
  onCancel: () => void,
): void {
  const labels = StringManager.getInstance().getLabelStrings();
  let outcome = onCancel;
  const { body, button, close, show } = openDialog(labels.importDecimalStringProperty.value, {
    onClose: () => outcome(),
  });
  const note = document.createElement("p");
  note.style.margin = "0";
  note.textContent = labels.pasteCommaHelpStringProperty.value;
  body.append(note);
  for (const reading of ["grouped", "decimal"] as const) {
    button(`${text} = ${parseNumber(text, reading === "decimal")}`, () => {
      outcome = () => onChoose(reading);
      close();
    });
  }
  button(labels.cancelFormulaStringProperty.value, close);
  show();
}
