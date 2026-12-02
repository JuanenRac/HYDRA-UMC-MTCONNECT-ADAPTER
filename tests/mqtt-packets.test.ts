// =============================================================================
// HYDRA-UMC MTCONNECT ADAPTER - tests/mqtt-packets.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The MQTT packets the subscriber writes and reads, byte for byte: the length field at each of its limits, the connect packet with and without an account, the subscribe packet,
// a stream cut at any point, a length that cannot be valid and a PUBLISH that is short or of a quality the subscriber does not speak. No socket is opened.
// =============================================================================

import { describe, expect, it } from "vitest";
import { connectPacket, parsePublish, remainingLength, splitPackets, subscribePacket } from "../src/mqttClient.js";

const hex = (buffer: Buffer): string => buffer.toString("hex");
const base = { host: "127.0.0.1", port: 1883 };

describe("the length field", () => {
  it.each([
    [0, "00"],
    [127, "7f"],
    [128, "8001"],
    [16383, "ff7f"],
    [16384, "808001"],
    [2097151, "ffff7f"],
    [2097152, "80808001"],
  ])("writes %i as %s", (value, expected) => {
    expect(hex(remainingLength(value))).toBe(expected);
  });
});

describe("the connect packet", () => {
  it("is a clean session with the keep alive of thirty seconds and no account by default", () => {
    expect(hex(connectPacket({ ...base, clientId: "c" }))).toBe("100d" + "00044d515454" + "0402001e" + "00" + "0001" + "63");
  });

  it("carries the account, and the flags say so", () => {
    expect(hex(connectPacket({ ...base, clientId: "c", username: "u", password: "p" }))).toBe("1013" + "00044d515454" + "04c2001e" + "000163" + "000175" + "000170");
    expect(connectPacket({ ...base, clientId: "c", username: "u" })[9]).toBe(0x82);
  });

  it("never sends a password without a user name", () => {
    expect(hex(connectPacket({ ...base, clientId: "c", password: "p" }))).toBe(hex(connectPacket({ ...base, clientId: "c" })));
  });

  it("writes the keep alive in two bytes", () => {
    const packet = connectPacket({ ...base, clientId: "c", keepAliveS: 300 });
    expect(packet.subarray(10, 12).toString("hex")).toBe("012c");
  });

  it("refuses a text that does not fit in the length of an MQTT string", () => {
    expect(() => connectPacket({ ...base, clientId: "x".repeat(65536) })).toThrow("MQTT string too long");
    expect(connectPacket({ ...base, clientId: "x".repeat(65535) }).length).toBeGreaterThan(65535);
  });

  it("writes text in UTF-8 with the length in bytes", () => {
    const packet = connectPacket({ ...base, clientId: "é" });
    expect(hex(packet.subarray(packet.length - 4))).toBe("0002c3a9");
  });
});

describe("the subscribe packet", () => {
  it("lists every filter at quality 0 after the packet id", () => {
    expect(hex(subscribePacket(0x0102, ["a/#", "b"]))).toBe("820c" + "0102" + "000361" + "2f23" + "00" + "000162" + "00");
  });

  it("is only the id when there is no filter", () => {
    expect(hex(subscribePacket(1, []))).toBe("82020001");
  });
});

describe("splitting a stream into packets", () => {
  const publish = (topic: string, payload: string): Buffer => {
    const body = Buffer.concat([Buffer.from([0, topic.length]), Buffer.from(topic), Buffer.from(payload)]);
    return Buffer.concat([Buffer.from([0x30]), remainingLength(body.length), body]);
  };

  it("reads the type and the flags of the first byte and keeps the body", () => {
    const { packets, rest } = splitPackets(Buffer.from([0x32, 3, 1, 2, 3]), 100);
    expect(packets).toHaveLength(1);
    expect(packets[0]).toMatchObject({ type: 3, flags: 2 });
    expect([...packets[0].body]).toEqual([1, 2, 3]);
    expect(rest.length).toBe(0);
  });

  it("reads a packet without a body", () => {
    const { packets } = splitPackets(Buffer.from([0xd0, 0]), 100);
    expect(packets).toEqual([{ type: 13, flags: 0, body: Buffer.alloc(0) }]);
  });

  it("returns the whole packets and keeps the part of the last one that has not arrived", () => {
    const stream = Buffer.concat([publish("a", "1"), publish("b", "22"), publish("c", "333").subarray(0, 4)]);
    const { packets, rest } = splitPackets(stream, 100);
    expect(packets).toHaveLength(2);
    expect(rest.length).toBe(4);
    const second = splitPackets(Buffer.concat([rest, publish("c", "333").subarray(4)]), 100);
    expect(second.packets).toHaveLength(1);
    expect(second.rest.length).toBe(0);
  });

  it("waits when the stream stops inside the length field, whatever the cut", () => {
    for (const cut of [[0x30], [0x30, 0x80], [0x30, 0x80, 0x80]]) {
      const buffer = Buffer.from(cut);
      const { packets, rest } = splitPackets(buffer, 1 << 20);
      expect(packets).toEqual([]);
      expect(rest.equals(buffer)).toBe(true);
    }
  });

  it("is happy with an empty buffer", () => {
    const { packets, rest } = splitPackets(Buffer.alloc(0), 10);
    expect(packets).toEqual([]);
    expect(rest.length).toBe(0);
  });

  it("refuses a length of more than four bytes", () => {
    expect(() => splitPackets(Buffer.from([0x30, 0x80, 0x80, 0x80, 0x80, 0x01]), 1 << 20)).toThrow("remaining length is malformed");
  });

  it("refuses a packet larger than the limit before it has arrived, and accepts one of exactly the limit", () => {
    expect(() => splitPackets(Buffer.from([0x30, 0x0b]), 10)).toThrow("larger than the limit");
    expect(splitPackets(Buffer.concat([Buffer.from([0x30, 0x0a]), Buffer.alloc(10)]), 10).packets).toHaveLength(1);
  });
});

describe("a PUBLISH body", () => {
  it("has a topic and a payload at quality 0", () => {
    const parsed = parsePublish(0, Buffer.from([0, 1, 0x74, 0x78, 0x79]));
    expect(parsed).toMatchObject({ topic: "t", qos: 0, id: 0 });
    expect(parsed.payload.toString()).toBe("xy");
  });

  it("has a packet id at quality 1", () => {
    const parsed = parsePublish(0x02, Buffer.from([0, 1, 0x74, 0x12, 0x34, 0x70]));
    expect(parsed).toMatchObject({ topic: "t", qos: 1, id: 0x1234 });
    expect(parsed.payload.toString()).toBe("p");
  });

  it("may have an empty payload", () => {
    expect(parsePublish(0, Buffer.from([0, 1, 0x74])).payload.length).toBe(0);
  });

  it.each([
    ["quality 2", 0x04, [0, 1, 0x74]],
    ["quality 3", 0x06, [0, 1, 0x74]],
    ["a body of one byte", 0, [0]],
    ["an empty body", 0, []],
    ["a topic longer than the body", 0, [0, 9, 0x74]],
    ["quality 1 without its id", 0x02, [0, 1, 0x74, 0x12]],
  ])("refuses %s", (_label, flags, body) => {
    expect(() => parsePublish(flags, Buffer.from(body))).toThrow();
  });
});
