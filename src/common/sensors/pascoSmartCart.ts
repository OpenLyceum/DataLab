/**
 * PASCO Smart Cart (ME-1240) periodic BLE position streaming.
 *
 * One-shot encoder reads (`0x05`) do not return live motion on ME-1240 hardware;
 * counts flow only when the cart's internal sampler is started via `0x01` + `0x06`,
 * pushing `[sequence (< 0x20), int16_le countChange, …]` packets on characteristic 4
 * and expecting `[0, 0, 0, 0, sequence]` acknowledgements on characteristic 5 every
 * 8 packets (matching CartCollisions `smartCartStream.ts`).
 */
import { roundSymmetric } from "scenerystack/dot";
import { PASCO } from "../../DataLabConstants.js";

const UUID_PREFIX = "4a5c000";
const UUID_SUFFIX = "5c1e741f1c00";

const DEVICE_SERVICE_ID = 0;
const POSITION_SERVICE_ID = 3;
const SENSOR_SERVICE_IDS = [1, 2, 3, 4] as const;

const SERVICE_CHAR_ID = 0;
const SEND_CMD_CHAR_ID = 2;
const STREAM_DATA_CHAR_ID = 4;
const STREAM_ACK_CHAR_ID = 5;

function pascoUuid(serviceId: number, charId: number): string {
  return `${UUID_PREFIX}${serviceId}-000${charId}-0000-0000-${UUID_SUFFIX}`;
}

const OPTIONAL_SERVICES = [DEVICE_SERVICE_ID, ...SENSOR_SERVICE_IDS].map((id) => pascoUuid(id, SERVICE_CHAR_ID));

interface CartCharacteristic extends EventTarget {
  readonly value?: DataView;
  readonly properties: { readonly write: boolean };
  startNotifications(): Promise<unknown>;
  writeValueWithResponse(bytes: Uint8Array<ArrayBuffer>): Promise<void>;
  writeValueWithoutResponse(bytes: Uint8Array<ArrayBuffer>): Promise<void>;
}

interface CartService {
  getCharacteristic(id: string): Promise<CartCharacteristic>;
}

interface CartServer {
  connect(): Promise<CartServer>;
  disconnect(): void;
  getPrimaryService(id: string): Promise<CartService>;
}

interface CartDevice extends EventTarget {
  readonly name?: string;
  readonly gatt?: CartServer;
}

interface CartBluetooth {
  requestDevice(options: { filters: { namePrefix: string }[]; optionalServices: string[] }): Promise<CartDevice>;
}

function bluetooth(): CartBluetooth | undefined {
  return (navigator as Navigator & { bluetooth?: CartBluetooth }).bluetooth;
}

function writeCharacteristic(characteristic: CartCharacteristic, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  return characteristic.properties.write
    ? characteristic.writeValueWithResponse(bytes)
    : characteristic.writeValueWithoutResponse(bytes);
}

export function canCapturePasco(): boolean {
  return typeof bluetooth()?.requestDevice === "function";
}

/**
 * Sensor-service command `[0x01, period_us (u32 LE), 0, 0]`.
 * @internal Exported for unit tests; not part of the application API.
 */
export function setSamplePeriodCommand(periodMilliseconds: number): Uint8Array<ArrayBuffer> {
  const us = roundSymmetric(periodMilliseconds * PASCO.MICROSECONDS_PER_MILLISECOND);
  return Uint8Array.of(
    PASCO.SET_SAMPLE_PERIOD_CMD,
    us & 0xff,
    (us >>> 8) & 0xff,
    (us >>> 16) & 0xff,
    (us >>> 24) & 0xff,
    0,
    0,
  );
}

/**
 * Device-service command `[0x06, period_ms (u16 LE) × channelCount]`.
 * @internal Exported for unit tests; not part of the application API.
 */
export function startSamplingCommand(
  periodMilliseconds: number,
  channelCount: number = PASCO.SMART_CART_CHANNEL_COUNT,
): Uint8Array<ArrayBuffer> {
  const ms = roundSymmetric(periodMilliseconds) & 0x7ff;
  const bytes = new Uint8Array(1 + 2 * channelCount);
  bytes[0] = PASCO.START_SAMPLING_CMD;
  for (let i = 0; i < channelCount; i++) {
    bytes[1 + 2 * i] = ms & 0xff;
    bytes[2 + 2 * i] = (ms >>> 8) & 0xff;
  }
  return bytes;
}

/**
 * Device-service command `[0x07]`.
 * @internal Exported for unit tests; not part of the application API.
 */
export function stopSamplingCommand(): Uint8Array<ArrayBuffer> {
  return Uint8Array.of(PASCO.STOP_SAMPLING_CMD);
}

/**
 * Sensor-service stream acknowledgement `[0, 0, 0, 0, sequence & 0x1f]`.
 * @internal Exported for unit tests; not part of the application API.
 */
export function streamAckCommand(sequence: number): Uint8Array<ArrayBuffer> {
  return Uint8Array.of(0, 0, 0, 0, sequence & (PASCO.STREAM_SEQUENCE_MODULUS - 1));
}

/**
 * Decodes a streamed position notification `[sequence (< 0x20), int16_le count, …]`
 * into signed displacements in metres. Command replies (`>= 0x20`) return `null`.
 * @internal Exported for unit tests; not part of the application API.
 */
export function decodePositionStreamPacket(value: DataView): { sequence: number; deltas: number[] } | null {
  if (value.byteLength < 3) {
    return null;
  }
  const sequence = value.getUint8(0);
  if (sequence >= PASCO.STREAM_SEQUENCE_MODULUS) {
    return null;
  }
  const deltas: number[] = [];
  for (let offset = 1; offset + 1 < value.byteLength; offset += 2) {
    deltas.push(value.getInt16(offset, true) * PASCO.METRES_PER_COUNT);
  }
  return { sequence, deltas };
}

export interface SmartCartStreamCallbacks {
  readonly onSample: (deltaMetres: number) => void;
  readonly onError: (error: unknown) => void;
  readonly onDisconnect: () => void;
}

function attachStreamChannel(options: {
  streamChar: CartCharacteristic;
  ackChar: CartCharacteristic;
  isPosition: boolean;
  isStopped: () => boolean;
  resetWatchdog: () => void;
  onSample: (deltaMetres: number) => void;
}): () => void {
  let packetsSinceAck = 0;
  const onNotify = () => {
    const value = options.streamChar.value;
    if (options.isStopped() || !value || value.byteLength < 2) {
      return;
    }
    const sequence = value.getUint8(0);
    if (sequence >= PASCO.STREAM_SEQUENCE_MODULUS) {
      return;
    }
    packetsSinceAck++;
    if (packetsSinceAck >= PASCO.STREAM_ACK_INTERVAL) {
      packetsSinceAck = 0;
      writeCharacteristic(options.ackChar, streamAckCommand(sequence)).catch(() => undefined);
    }
    if (!options.isPosition) {
      return;
    }
    const decoded = decodePositionStreamPacket(value);
    if (!decoded) {
      return;
    }
    options.resetWatchdog();
    for (const delta of decoded.deltas) {
      if (!options.isStopped()) {
        options.onSample(delta);
      }
    }
  };
  options.streamChar.addEventListener("characteristicvaluechanged", onNotify);
  return () => options.streamChar.removeEventListener("characteristicvaluechanged", onNotify);
}

export async function connectSmartCart(signal: AbortSignal, callbacks: SmartCartStreamCallbacks) {
  const api = bluetooth();
  if (!api) {
    throw new Error("Web Bluetooth unavailable");
  }
  const device = await api.requestDevice({
    filters: [{ namePrefix: "Smart Cart" }],
    optionalServices: OPTIONAL_SERVICES,
  });
  signal.throwIfAborted();
  const server = device.gatt;
  if (!server) {
    throw new Error("No GATT server");
  }

  let closed = false;
  let deviceWriter: CartCharacteristic | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  const cleanups: (() => void)[] = [];

  const resetWatchdog = () => {
    clearTimeout(watchdog);
    if (!closed) {
      // biome-ignore lint/plugin/no-native-timer: async host/hardware delay (not sim step)
      watchdog = setTimeout(() => {
        if (!closed) {
          callbacks.onError(new Error("PASCO stream timed out"));
        }
      }, PASCO.RESPONSE_TIMEOUT_MS);
    }
  };

  const close = async () => {
    if (closed) {
      return;
    }
    closed = true;
    clearTimeout(watchdog);
    for (const fn of cleanups) {
      fn();
    }
    device.removeEventListener("gattserverdisconnected", callbacks.onDisconnect);
    if (deviceWriter) {
      await writeCharacteristic(deviceWriter, stopSamplingCommand()).catch(() => undefined);
    }
    server.disconnect();
  };

  try {
    await server.connect();
    signal.throwIfAborted();

    const deviceService = await server.getPrimaryService(pascoUuid(DEVICE_SERVICE_ID, SERVICE_CHAR_ID));
    deviceWriter = await deviceService.getCharacteristic(pascoUuid(DEVICE_SERVICE_ID, SEND_CMD_CHAR_ID));

    // Stop any leftover sampling session before reconfiguring periods.
    await writeCharacteristic(deviceWriter, stopSamplingCommand()).catch(() => undefined);
    signal.throwIfAborted();

    const setupChannel = async (serviceId: number, isPosition: boolean): Promise<boolean> => {
      let service: CartService;
      try {
        service = await server.getPrimaryService(pascoUuid(serviceId, SERVICE_CHAR_ID));
      } catch (error) {
        if (isPosition) {
          throw error;
        }
        return false;
      }
      const cmdChar = await service.getCharacteristic(pascoUuid(serviceId, SEND_CMD_CHAR_ID));
      const streamChar = await service.getCharacteristic(pascoUuid(serviceId, STREAM_DATA_CHAR_ID));
      const ackChar = await service.getCharacteristic(pascoUuid(serviceId, STREAM_ACK_CHAR_ID));

      await writeCharacteristic(cmdChar, setSamplePeriodCommand(PASCO.INTERVAL_MS));
      cleanups.push(
        attachStreamChannel({
          streamChar,
          ackChar,
          isPosition,
          isStopped: () => closed || signal.aborted,
          resetWatchdog,
          onSample: callbacks.onSample,
        }),
      );
      await streamChar.startNotifications();
      return true;
    };

    for (const serviceId of SENSOR_SERVICE_IDS) {
      await setupChannel(serviceId, serviceId === POSITION_SERVICE_ID);
      signal.throwIfAborted();
    }

    device.addEventListener("gattserverdisconnected", callbacks.onDisconnect);
    resetWatchdog();
    await writeCharacteristic(deviceWriter, startSamplingCommand(PASCO.INTERVAL_MS, PASCO.SMART_CART_CHANNEL_COUNT));
    signal.throwIfAborted();

    return {
      close,
      name: device.name,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
