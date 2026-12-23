// =============================================================================
// HYDRA-UMC MTCONNECT ADAPTER - tests/hydraServerReader-gaps.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// Deterministic tests for the edges of the HYDRA-UMC-SERVER reader: the size
// cap of a response, a login answered with something that is not an object,
// the other HTTP statuses, the per-robot mode and the plain-http guard read
// from the environment. A fake fetch is injected: no network, no timers.
// =============================================================================

import { afterEach, describe, expect, it, vi } from "vitest";
import { HydraServerMachineReader, isLoopbackHost, readJsonCapped, sendsCredentialInClear } from "../src/hydraServerReader.js";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

const settingsWith = (robots: unknown[]) => ({ controllers: [{ id: "localhost", name: "Master", robots }] });

/** A fetch that answers each call with the next response of the list and remembers the calls. */
function scripted(responses: Array<Response | (() => Response)>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses[Math.min(calls.length - 1, responses.length - 1)];
    return typeof next === "function" ? next() : next.clone();
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("readJsonCapped - limits", () => {
  it("refuses a response that declares more bytes than the cap, before reading it", async () => {
    const response = new Response("{}", { headers: { "content-length": "11" } });
    await expect(readJsonCapped(response, 10)).rejects.toThrow(/larger than 10 bytes/);
    expect(response.bodyUsed).toBe(false);
  });

  it("accepts a body of exactly the cap and refuses one byte more", async () => {
    const exact = '{"a":1}'; // 7 bytes
    await expect(readJsonCapped(new Response(exact), 7)).resolves.toEqual({ a: 1 });
    await expect(readJsonCapped(new Response(exact), 6)).rejects.toThrow(/larger than 6 bytes/);
  });

  it("counts bytes, not characters", async () => {
    const body = JSON.stringify({ n: "\u00e9\u00e9\u00e9" }); // 3 characters, 6 bytes
    const bytes = Buffer.byteLength(body, "utf-8");
    await expect(readJsonCapped(new Response(body), bytes)).resolves.toEqual({ n: "\u00e9\u00e9\u00e9" });
    await expect(readJsonCapped(new Response(body), bytes - 1)).rejects.toThrow(/larger than/);
  });

  it("ignores a content-length that is not a number and still counts what arrives", async () => {
    const response = new Response('{"a":1}', { headers: { "content-length": "not-a-number" } });
    await expect(readJsonCapped(response, 100)).resolves.toEqual({ a: 1 });
    const big = new Response('{"a":"xxxxxxxxxx"}', { headers: { "content-length": "NaN" } });
    await expect(readJsonCapped(big, 5)).rejects.toThrow(/larger than 5 bytes/);
  });

  it("stops reading an endless body as soon as the cap is passed", async () => {
    let pulled = 0;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(1024));
      },
      cancel() {
        cancelled = true;
      },
    });
    await expect(readJsonCapped(new Response(stream), 4096)).rejects.toThrow(/larger than 4096 bytes/);
    expect(cancelled).toBe(true);
    expect(pulled).toBeLessThan(20);
  });

  it("reads a body that has no stream through its text", async () => {
    const response = { headers: new Headers(), body: null, text: async () => '{"ok":true}' } as unknown as Response;
    await expect(readJsonCapped(response)).resolves.toEqual({ ok: true });
  });

  it("fails on a body that is not JSON", async () => {
    await expect(readJsonCapped(new Response("<html>"))).rejects.toThrow();
  });
});

describe("the plain-http guard", () => {
  it("answers false for a URL that cannot be parsed", () => {
    expect(sendsCredentialInClear("not a url")).toBe(false);
    expect(sendsCredentialInClear("")).toBe(false);
  });

  it("answers true only for http to another machine", () => {
    expect(sendsCredentialInClear("http://cell.example.test")).toBe(true);
    expect(sendsCredentialInClear("https://cell.example.test")).toBe(false);
    expect(sendsCredentialInClear("http://127.255.255.255:3000")).toBe(false);
    expect(sendsCredentialInClear("http://[::1]:3000")).toBe(false);
    expect(sendsCredentialInClear("http://LOCALHOST")).toBe(false);
  });

  it("does not take an address with a fifth group, or a host that only starts like one, for loopback", () => {
    expect(isLoopbackHost("127.0.0.1.example.test")).toBe(false);
    expect(isLoopbackHost("127.0.0")).toBe(false);
    expect(isLoopbackHost("::2")).toBe(false);
    expect(isLoopbackHost("")).toBe(false);
  });

  it("refuses to start when the environment asks for it, and only for the exact value 1", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const options = { baseUrl: "http://cell.example.test:3000", token: "t-1" };
    vi.stubEnv("HYDRA_UMC_MTCONNECT_REQUIRE_TLS_FOR_LOGIN", "1");
    expect(() => new HydraServerMachineReader(options)).toThrow(/plain http/);
    vi.stubEnv("HYDRA_UMC_MTCONNECT_REQUIRE_TLS_FOR_LOGIN", " 1 ");
    expect(() => new HydraServerMachineReader(options)).toThrow(/plain http/);
    vi.stubEnv("HYDRA_UMC_MTCONNECT_REQUIRE_TLS_FOR_LOGIN", "true");
    expect(() => new HydraServerMachineReader(options)).not.toThrow();
    vi.stubEnv("HYDRA_UMC_MTCONNECT_REQUIRE_TLS_FOR_LOGIN", "");
    expect(() => new HydraServerMachineReader(options)).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("does not take a blank token or half an account for a credential", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const baseUrl = "http://cell.example.test";
    new HydraServerMachineReader({ baseUrl, token: "   ", requireTlsForLogin: true });
    new HydraServerMachineReader({ baseUrl, username: "operator", requireTlsForLogin: true });
    new HydraServerMachineReader({ baseUrl, password: "pw", requireTlsForLogin: true });
    new HydraServerMachineReader({ baseUrl, username: "", password: "", requireTlsForLogin: true });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("the login", () => {
  const account = { username: "operator", password: "right-password" };

  it("fails with a clear error when the answer is not an object with a token", async () => {
    for (const answer of [{ success: true }, { token: "" }, { token: 7 }, { token: null }, []]) {
      const { fetchImpl } = scripted([json(answer)]);
      const reader = new HydraServerMachineReader({ baseUrl: "http://127.0.0.1:1", ...account, fetchImpl });
      await expect(reader.read()).rejects.toThrow(/carried no token/);
    }
  });

  it("fails with a clear error, not a TypeError, when the answer is JSON null", async () => {
    const { fetchImpl } = scripted([json(null)]);
    const reader = new HydraServerMachineReader({ baseUrl: "http://127.0.0.1:1", ...account, fetchImpl });
    await expect(reader.read()).rejects.toThrow(/carried no token/);
  });

  it("reports the HTTP status of a login that fails with a server error", async () => {
    const { fetchImpl, calls } = scripted([json({ error: "boom" }, 503)]);
    const reader = new HydraServerMachineReader({ baseUrl: "http://127.0.0.1:1", ...account, fetchImpl });
    await expect(reader.read()).rejects.toThrow(/HTTP 503 to the login/);
    expect(calls).toHaveLength(1);
  });

  it("treats 403 on the login like 401", async () => {
    const { fetchImpl } = scripted([json({}, 403)]);
    const reader = new HydraServerMachineReader({ baseUrl: "http://127.0.0.1:1", ...account, fetchImpl });
    await expect(reader.read()).rejects.toThrow(/refused the login for operator/);
  });

  it("sends the account as JSON to /api/login, with the base URL stripped of trailing slashes", async () => {
    const { fetchImpl, calls } = scripted([json({ token: "tk" }), json(settingsWith([{ id: 1, online: true }]))]);
    const reader = new HydraServerMachineReader({ baseUrl: "http://127.0.0.1:1///", ...account, fetchImpl });
    await reader.read();
    expect(calls[0].url).toBe("http://127.0.0.1:1/api/login");
    expect(calls[0].init.method).toBe("POST");
    expect(JSON.parse(String(calls[0].init.body))).toEqual(account);
    expect(calls[1].url).toBe("http://127.0.0.1:1/api/settings");
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe("Bearer tk");
  });

  it("logs in again only once per read: a second refusal after the new login is reported", async () => {
    const { fetchImpl, calls } = scripted([json({ token: "t1" }), json({}, 401), json({ token: "t2" }), json({}, 403)]);
    const reader = new HydraServerMachineReader({ baseUrl: "http://127.0.0.1:1", ...account, fetchImpl });
    await expect(reader.read()).rejects.toThrow(/refused the credential \(HTTP 403\)/);
    expect(calls).toHaveLength(4);
  });
});

describe("read - other statuses and bodies", () => {
  const baseUrl = "http://127.0.0.1:1";

  it("reports a refusal of a token with the status code", async () => {
    for (const status of [401, 403]) {
      const { fetchImpl } = scripted([json({}, status)]);
      await expect(new HydraServerMachineReader({ baseUrl, token: "t", fetchImpl }).read()).rejects.toThrow(new RegExp(`HTTP ${status}`));
    }
  });

  it("does not send an Authorization header without a credential", async () => {
    const { fetchImpl, calls } = scripted([json(settingsWith([{ id: 1, online: true }]))]);
    await new HydraServerMachineReader({ baseUrl, fetchImpl }).read();
    expect(calls[0].init.headers).toEqual({});
  });

  it("fails, instead of inventing a robot, when the settings are not an object with controllers", async () => {
    for (const body of [null, [], "text", 7, {}, { controllers: "x" }, { controllers: [null] }]) {
      const { fetchImpl } = scripted([json(body)]);
      await expect(new HydraServerMachineReader({ baseUrl, fetchImpl }).read()).rejects.toThrow(/no robots registered/);
    }
  });

  it("answers UNAVAILABLE for every state of a robot that is offline", async () => {
    for (const playbackState of [{ isPlaying: true }, { isPaused: true }, { isFinished: true }, undefined]) {
      const { fetchImpl } = scripted([json(settingsWith([{ id: 1, online: false, playbackState }]))]);
      const readings = await new HydraServerMachineReader({ baseUrl, fetchImpl }).read();
      expect(readings.find((r) => r.id === "execution")?.value).toBe("UNAVAILABLE");
      expect(readings.find((r) => r.id === "avail")?.value).toBe("UNAVAILABLE");
    }
  });

  it("passes the abort signal to every request", async () => {
    const { fetchImpl, calls } = scripted([json(settingsWith([{ id: 1, online: true }]))]);
    await new HydraServerMachineReader({ baseUrl, fetchImpl }).read();
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
  });

  it("lets an error that is not an abort through unchanged", async () => {
    const failure = new TypeError("fetch failed");
    const fetchImpl = (async () => {
      throw failure;
    }) as unknown as typeof fetch;
    await expect(new HydraServerMachineReader({ baseUrl, fetchImpl }).read()).rejects.toBe(failure);
  });

  it("turns an abort into the 'did not respond' error with the configured wait", async () => {
    const fetchImpl = (async () => {
      const error = new Error("aborted");
      error.name = "AbortError";
      throw error;
    }) as unknown as typeof fetch;
    await expect(new HydraServerMachineReader({ baseUrl, fetchImpl, requestTimeoutMs: 1234 }).read()).rejects.toThrow(/did not respond within 1234ms/);
  });
});

describe("read - one device per robot", () => {
  const baseUrl = "http://127.0.0.1:1";
  const roster = settingsWith([
    { id: 1, online: true, playbackState: { isPlaying: true } },
    { id: 2, online: false },
    { id: 3, online: true, playbackState: { isPaused: true } },
  ]);

  it("reports two events per robot, with the device key and the id prefix of each", async () => {
    const { fetchImpl } = scripted([json(roster)]);
    const readings = await new HydraServerMachineReader({ baseUrl, perRobot: true, fetchImpl }).read();
    expect(readings).toHaveLength(6);
    expect(readings.map((r) => r.id)).toEqual(["robot_1_avail", "robot_1_execution", "robot_2_avail", "robot_2_execution", "robot_3_avail", "robot_3_execution"]);
    expect(readings.map((r) => r.deviceKey)).toEqual(["1", "1", "2", "2", "3", "3"]);
    expect(readings.map((r) => r.value)).toEqual(["AVAILABLE", "ACTIVE", "UNAVAILABLE", "UNAVAILABLE", "AVAILABLE", "INTERRUPTED"]);
    expect(new Set(readings.map((r) => r.timestampMs)).size).toBe(1);
  });

  it("reports only the robot asked for", async () => {
    const { fetchImpl } = scripted([json(roster)]);
    const readings = await new HydraServerMachineReader({ baseUrl, perRobot: true, robotId: 3, fetchImpl }).read();
    expect(readings.map((r) => r.id)).toEqual(["robot_3_avail", "robot_3_execution"]);
  });

  it("fails when the robot asked for is not in the roster, and answers nothing for an empty one", async () => {
    const missing = scripted([json(roster)]);
    await expect(new HydraServerMachineReader({ baseUrl, perRobot: true, robotId: 9, fetchImpl: missing.fetchImpl }).read()).rejects.toThrow(/no robot with id 9/);
    const empty = scripted([json(settingsWith([]))]);
    await expect(new HydraServerMachineReader({ baseUrl, perRobot: true, fetchImpl: empty.fetchImpl }).read()).resolves.toEqual([]);
  });

  it("does not report a spindle temperature in this mode", async () => {
    const { fetchImpl } = scripted([json(roster)]);
    const readings = await new HydraServerMachineReader({ baseUrl, perRobot: true, fetchImpl }).read();
    expect(readings.some((r) => r.id === "spindle_temp")).toBe(false);
  });
});

describe("getJson", () => {
  const baseUrl = "http://127.0.0.1:1";

  it("answers the JSON of the path with the credential", async () => {
    const { fetchImpl, calls } = scripted([json({ hello: "world" })]);
    const body = await new HydraServerMachineReader({ baseUrl, token: "tk", fetchImpl }).getJson("/api/other");
    expect(body).toEqual({ hello: "world" });
    expect(calls[0].url).toBe("http://127.0.0.1:1/api/other");
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer tk");
  });

  it("names the path and the status of a refusal or of any other failure", async () => {
    const refused = scripted([json({}, 401)]);
    await expect(new HydraServerMachineReader({ baseUrl, fetchImpl: refused.fetchImpl }).getJson("/api/x")).rejects.toThrow(/refused the credential \(HTTP 401\) for \/api\/x/);
    const failed = scripted([json({}, 502)]);
    await expect(new HydraServerMachineReader({ baseUrl, fetchImpl: failed.fetchImpl }).getJson("/api/y")).rejects.toThrow(/HTTP 502 for \/api\/y/);
  });

  it("refuses a body over the cap", async () => {
    const big = scripted([() => new Response("{}", { headers: { "content-length": String(5 * 1024 * 1024) } })]);
    await expect(new HydraServerMachineReader({ baseUrl, fetchImpl: big.fetchImpl }).getJson("/api/z")).rejects.toThrow(/larger than/);
  });
});
