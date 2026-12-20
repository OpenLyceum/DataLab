import { describe, expect, it } from "vitest";
import {
  decodePositionStreamPacket,
  setSamplePeriodCommand,
  startSamplingCommand,
  stopSamplingCommand,
  streamAckCommand,
} from "../../../src/common/sensors/pascoSmartCart.js";
import { PASCO } from "../../../src/DataLabConstants.js";

describe("pascoSmartCart streaming protocol", () => {
  it("builds periodic sampler commands matching PASCO BLE framing", () => {
    // 100 ms = 100_000 µs = 0x000186a0 LE
    expect([...setSamplePeriodCommand(100)]).toEqual([0x01, 0xa0, 0x86, 0x01, 0x00, 0, 0]);
    expect([...startSamplingCommand(100, 4)]).toEqual([0x06, 100, 0, 100, 0, 100, 0, 100, 0]);
    expect([...stopSamplingCommand()]).toEqual([0x07]);
    expect([...streamAckCommand(0x27)]).toEqual([0, 0, 0, 0, 0x07]);
  });

  it("ignores command replies and decodes signed count deltas from stream packets", () => {
    const reply = new DataView(Uint8Array.of(0xc0, 0x00, 0x01).buffer);
    expect(decodePositionStreamPacket(reply)).toBeNull();

    const buffer = new ArrayBuffer(5);
    const view = new DataView(buffer);
    view.setUint8(0, 0x03);
    view.setInt16(1, 816, true);
    view.setInt16(3, -408, true);

    const decoded = decodePositionStreamPacket(view);
    expect(decoded?.sequence).toBe(3);
    expect(decoded?.deltas[0]).toBeCloseTo(816 * PASCO.METRES_PER_COUNT, 12);
    expect(decoded?.deltas[1]).toBeCloseTo(-408 * PASCO.METRES_PER_COUNT, 12);
  });
});
