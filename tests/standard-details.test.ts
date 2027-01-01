// =============================================================================
// HYDRA-UMC MTCONNECT ADAPTER - tests/standard-details.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
import net from "node:net";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MqttMachineReader } from "../src/mqttMachineReader.js";
import { buildApp } from "../src/server.js";
import { ShdrMachineReader } from "../src/shdrReader.js";

describe("a bridge whose clock runs ahead", () => {
  it("does not keep its last value fresh after it has stopped speaking", async () => {
    let now = 1_000_000;
    let deliver: (topic: string, payload: Buffer) => void = () => undefined;
    const subscribeFn = ((_options: unknown, _topics: unknown, onMessage: typeof deliver) => {
      deliver = onMessage;
      return { stop: () => undefined };
    }) as never;
    const reader = new MqttMachineReader({ host: "127.0.0.1", port: 1, topic: "t", staleMs: 30_000, now: () => now, subscribeFn });
    await expect(reader.read()).rejects.toThrow();
    deliver("t", Buffer.from(JSON.stringify({ execution: "ACTIVE", observed_at: now + 3_600_000 })));
    expect((await reader.read())[0].value).toBe("ACTIVE");
    now += 31_000;
    await expect(reader.read()).rejects.toThrow(/old/);
  });
});

describe("SHDR lines with several pairs or an escaped pipe", () => {
  let server: net.Server | null = null;
  let reader: ShdrMachineReader | null = null;
  afterEach(() => {
    reader?.close();
    server?.close();
  });

  it("keeps every pair of the line", async () => {
    const line = "2026-01-01T00:00:00.000Z|execution|ACTIVE|other|a\\|b|avail|AVAILABLE\n";
    server = net.createServer((socket) => socket.write(line));
    await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", () => resolve()));
    reader = new ShdrMachineReader({ host: "127.0.0.1", port: (server.address() as net.AddressInfo).port, heartbeatMs: 0 });
    const values = await vi.waitFor(async () => {
      const readings = await reader!.read();
      expect(readings).toHaveLength(2);
      return readings.map((r) => [r.id, r.value]);
    });
    expect(values).toEqual([["execution", "ACTIVE"], ["avail", "AVAILABLE"]]);
  });
});

describe("what a client is told about the request and the data", () => {
  it("refuses the path filter instead of ignoring it", async () => {
    const app = buildApp();
    for (const route of ["/current?path=//Axes", "/sample?path=//Axes"]) {
      const res = await request(app).get(route);
      expect(res.text).toContain('errorCode="UNSUPPORTED"');
    }
  });

  it("marks demonstration data with testIndicator, and nothing else", async () => {
    vi.stubEnv("HYDRA_UMC_MTCONNECT_DEMO", "1");
    const demo = buildApp();
    vi.stubEnv("HYDRA_UMC_MTCONNECT_DEMO", "");
    const plain = buildApp();
    for (const route of ["/probe", "/current"]) {
      expect((await request(demo).get(route)).text).toContain('testIndicator="true"');
      expect((await request(plain).get(route)).text).not.toContain("testIndicator");
    }
    vi.unstubAllEnvs();
  });
});
