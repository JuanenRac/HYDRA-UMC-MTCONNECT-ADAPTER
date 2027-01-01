// =============================================================================
// HYDRA-UMC MTCONNECT ADAPTER - tests/source-faults.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// Sources that fail without saying so: a silent SHDR stream, a wrong password
// and a response that never ends.
// =============================================================================

import { afterEach, describe, expect, it } from "vitest";
import http from "node:http";
import net from "node:net";
import { ShdrMachineReader } from "../src/shdrReader.js";
import { HydraServerMachineReader } from "../src/hydraServerReader.js";
import { SourceUnavailableError } from "../src/reader.js";

const closers: Array<() => void> = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function listen(server: net.Server): Promise<number> {
  const sockets: net.Socket[] = [];
  server.on("connection", (socket) => sockets.push(socket));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  closers.push(() => {
    for (const socket of sockets) socket.destroy();
    server.close();
  });
  return (server.address() as net.AddressInfo).port;
}

describe("a silent SHDR source", () => {
  it("stops serving the last values when nothing arrives for two heartbeats", async () => {
    let connections = 0;
    const port = await listen(
      net.createServer((socket) => {
        // the first connection says one value and then goes quiet without closing
        if (++connections === 1) socket.write("2026-01-01T00:00:00.000Z|execution|ACTIVE\n");
        socket.on("error", () => undefined);
      }),
    );
    const reader = new ShdrMachineReader({ host: "127.0.0.1", port, heartbeatMs: 200 });
    closers.push(() => reader.close());
    await reader.read().catch(() => undefined);
    await sleep(100);
    await expect(reader.read()).resolves.toHaveLength(1);
    await sleep(900);
    await expect(reader.read()).rejects.toBeInstanceOf(SourceUnavailableError);
  });

  it("keeps a quiet source that answers the heartbeat", async () => {
    const port = await listen(
      net.createServer((socket) => {
        socket.write("2026-01-01T00:00:00.000Z|execution|ACTIVE\n");
        socket.on("data", () => socket.write("* PONG 200\n"));
        socket.on("error", () => undefined);
      }),
    );
    const reader = new ShdrMachineReader({ host: "127.0.0.1", port, heartbeatMs: 200 });
    closers.push(() => reader.close());
    await reader.read().catch(() => undefined);
    await sleep(1000);
    await expect(reader.read()).resolves.toHaveLength(1);
  });
});

describe("HYDRA-UMC-SERVER that refuses or stalls", () => {
  it("does not log in again at once after a refused login", async () => {
    let logins = 0;
    const fetchImpl = (async () => {
      logins++;
      return new Response("{}", { status: 401 });
    }) as unknown as typeof fetch;
    const reader = new HydraServerMachineReader({ baseUrl: "http://127.0.0.1:1", username: "u", password: "wrong", fetchImpl });
    for (let i = 0; i < 10; i++) await expect(reader.read()).rejects.toThrow("refused the login");
    expect(logins).toBe(1);
  });

  it("gives up on a response whose body never arrives", async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.write("{");
    });
    const port = await listen(server);
    const reader = new HydraServerMachineReader({ baseUrl: `http://127.0.0.1:${port}`, requestTimeoutMs: 200 });
    await expect(reader.read()).rejects.toThrow();
  }, 4000);
});
