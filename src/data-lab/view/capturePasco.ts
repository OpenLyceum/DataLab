import { StringUtils } from "scenerystack/phetcommon";
import { createColumn, type Dataset } from "../../common/model/Dataset.js";
import { canCapturePasco, connectSmartCart } from "../../common/sensors/pascoSmartCart.js";
import { openDialog } from "../../common/view/openDialog.js";
import { PASCO } from "../../DataLabConstants.js";
import { StringManager } from "../../i18n/StringManager.js";

export function capturePasco(onCapture: (data: Dataset, name: string) => void): void {
  const labels = StringManager.getInstance().getLabelStrings();
  let controller: AbortController | undefined;
  let closed = false;
  const { body, button, close, show } = openDialog(labels.capturePascoStringProperty.value, {
    onClose: () => {
      closed = true;
      controller?.abort();
    },
  });
  const info = document.createElement("p");
  info.textContent = labels.pascoHelpStringProperty.value;
  info.style.margin = "0";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  status.style.margin = "0";
  body.append(info, status);
  const times: string[] = [];
  const positions: string[] = [];
  let deviceName = labels.capturePascoStringProperty.value;
  let captureStopped = false;

  const record = async () => {
    const abort = new AbortController();
    controller = abort;
    captureStopped = false;
    let endedByDisconnect = false;
    let streamError: unknown;
    let cart: Awaited<ReturnType<typeof connectSmartCart>> | undefined;
    start.disabled = true;
    stop.disabled = false;
    status.textContent = labels.pascoConnectingStringProperty.value;
    try {
      let position = 0;
      let sampleIndex = 0;
      cart = await connectSmartCart(abort.signal, {
        onSample: (delta) => {
          if (abort.signal.aborted || times.length >= PASCO.MAX_SAMPLES) {
            return;
          }
          // Sample 0 anchors the origin (t = 0, x = 0), discarding any pre-start counts.
          if (sampleIndex > 0) {
            position += delta;
          }
          const timeSeconds = (sampleIndex * PASCO.INTERVAL_MS) / PASCO.MILLISECONDS_PER_SECOND;
          sampleIndex++;
          times.push(String(timeSeconds));
          positions.push(String(position));
          status.textContent = StringUtils.fillIn(labels.pascoSamplesStringProperty.value, { count: times.length });
          if (times.length >= PASCO.MAX_SAMPLES) {
            abort.abort();
          }
        },
        onError: (error) => {
          streamError = error;
          abort.abort();
        },
        onDisconnect: () => {
          endedByDisconnect = true;
          abort.abort();
        },
      });
      deviceName = cart.name?.slice(0, PASCO.DEVICE_NAME_MAX_LENGTH) || deviceName;
      if (times.length === 0) {
        status.textContent = labels.pascoRecordingStringProperty.value;
      }
      if (!abort.signal.aborted) {
        await new Promise<void>((resolve) => {
          abort.signal.addEventListener("abort", () => resolve(), { once: true });
        });
      }
      if (streamError !== undefined) {
        throw streamError;
      }
    } catch {
      if (!(captureStopped || closed)) {
        status.textContent = labels.pascoFailedStringProperty.value;
      }
    } finally {
      await cart?.close();
      stop.disabled = true;
      save.disabled = times.length === 0;
      if (endedByDisconnect) {
        status.textContent = labels.pascoFailedStringProperty.value;
      } else if (times.length > 0 && (captureStopped || times.length === PASCO.MAX_SAMPLES)) {
        status.textContent = StringUtils.fillIn(labels.pascoSamplesStringProperty.value, { count: times.length });
      }
      start.disabled = times.length > 0;
    }
  };

  const start = button(labels.pascoStartStringProperty.value, () => {
    // record() reports its own failures in the status line.
    record().catch(() => undefined);
  });
  const stop = button(labels.pascoStopStringProperty.value, () => {
    captureStopped = true;
    controller?.abort();
  });
  stop.disabled = true;
  const save = button(labels.pascoSaveStringProperty.value, () => {
    onCapture(
      {
        rowCount: times.length,
        columns: [
          createColumn(labels.pascoTimeStringProperty.value, "s", times),
          createColumn(labels.pascoPositionStringProperty.value, "m", positions),
        ],
      },
      deviceName,
    );
    close();
  });
  save.disabled = true;
  button(labels.closeComparisonStringProperty.value, close);
  const supported = canCapturePasco();
  start.disabled = !supported;
  if (!supported) {
    status.textContent = labels.pascoUnavailableStringProperty.value;
  }
  show();
}
