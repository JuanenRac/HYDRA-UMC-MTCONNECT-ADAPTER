// =============================================================================
// HYDRA-UMC MTCONNECT ADAPTER - src/hydraServerReader.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// Found while auditing the code: server.ts's own
// buildApp() defaulted to FixtureMachineReader unconditionally - there was
// no real MachineReader anywhere in this repo, even though the one real
// machine source this adapter can actually reach today already exists:
// HYDRA-UMC-SERVER's own GET /api/settings, the exact same real, live
// robot roster HYDRA-UMC-TOOL-CLI's own robots.go and every control
// client already read. This reader polls that real endpoint and derives
// real EXECUTION/AVAILABILITY EVENT DataItems from one real robot's own
// current state - the first genuinely non-fixture MachineReader this
// adapter has had.
//
// Deliberately does NOT invent a spindle_temp reading: no field in
// HYDRA-UMC-SERVER's own robot/controller shape corresponds to a real
// temperature sensor today (this ecosystem's robots have no such sensor
// yet) - reporting `value: null` for it is the honest "no real data"
// signal (see dataitem.ts's own NO_DATA convention), not a made-up number
// under a real-looking unit label.
// =============================================================================

import type { RawReading } from "./dataitem.js";
import type { MachineReader } from "./reader.js";
import { rosterFromSettings, type RosterPlayback, type RosterRobot } from "./robotRoster.js";

export interface HydraServerMachineReaderOptions {
  /** Base URL of a real HYDRA-UMC-SERVER instance, e.g. "http://localhost:3000". */
  baseUrl: string;
  /** A bearer token HYDRA-UMC-SERVER already issued. HYDRA-UMC-SERVER only
   * answers GET /api/settings to a logged-in account, so a reader with no
   * credential at all is refused with 401 and the adapter reports the source
   * as unavailable. */
  token?: string;
  /** Or an account to log in with (POST /api/login). Used when there is no
   * `token`, and again - once per read - when a token is refused, so a
   * long-running adapter survives the expiry of the session it logged in with. */
  username?: string;
  password?: string;
  /** Which real robot's own state to report - defaults to the first robot
   * found in the live roster (this adapter models exactly one HydraNode,
   * matching /probe's own single-Device shape). */
  robotId?: number;
  /** Report every robot of the roster (or only `robotId` when it is set) as a device of its own: each reading carries a `deviceKey` and the ids of its DataItems are prefixed `robot_<id>_`. Off by default: one robot, one HydraNode_1. */
  perRobot?: boolean;
  /** Injectable for real tests against a local http.Server instead of a
   * live HYDRA-UMC-SERVER - defaults to the real global fetch (stable
   * since Node 18, already this repo's own minimum). */
  fetchImpl?: typeof fetch;
  /** How long read() waits for HYDRA-UMC-SERVER's own GET /api/settings
   * before giving up - without a timeout, a hung/unreachable-but-connected
   * HYDRA-UMC-SERVER would leave this adapter's own poll loop (reader.ts's
   * CachedReader) stuck waiting indefinitely on one read(), instead of
   * surfacing a real SourceUnavailableError a caller can act on.
   * Defaults to 5 seconds. */
  requestTimeoutMs?: number;
  /** Refuse to start when a credential would travel over plain http to another machine. Default: HYDRA_UMC_MTCONNECT_REQUIRE_TLS_FOR_LOGIN=1; off: only a warning. */
  requireTlsForLogin?: boolean;
}

/** Whether a URL host is this machine (localhost, 127.0.0.0/8 or ::1). */
export function isLoopbackHost(host: string): boolean {
  const name = host.toLowerCase().replace(/^\[|\]$/g, "");
  return name === "localhost" || name === "::1" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(name);
}

/** True when `baseUrl` is plain http to another machine, where a password or a token can be read on the way. */
export function sendsCredentialInClear(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl);
    return url.protocol === "http:" && !isLoopbackHost(url.hostname);
  } catch {
    return false;
  }
}

const DEFAULT_REQUEST_TIMEOUT_MS = 5000;
/** Largest response read from HYDRA-UMC-SERVER; a bigger one is refused. */
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;

class SessionRefusedError extends Error {}

/** Wait before the next login after the server refused one: doubled each time, up to the maximum. */
const LOGIN_BACKOFF_MS = 5_000;
const MAX_LOGIN_BACKOFF_MS = 300_000;

/** Reads a response body as JSON, refusing one larger than `maxBytes`: the body is read as it arrives and counted in bytes, so an endless one is never held in memory. */
export async function readJsonCapped(response: Response, maxBytes: number = MAX_RESPONSE_BYTES): Promise<unknown> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`HYDRA-UMC-SERVER's response is larger than ${maxBytes} bytes`);
  }
  if (!response.body) return JSON.parse(await response.text());
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error(`HYDRA-UMC-SERVER's response is larger than ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf-8"));
}

/**
 * Real MachineReader backed by a live HYDRA-UMC-SERVER's own GET
 * /api/settings. EXECUTION is derived from the target robot's own real
 * playbackState (see deriveExecution's own doc comment for the exact
 * mapping); AVAILABILITY reflects the robot's own real `online` flag -
 * both genuinely change as that robot's own real state changes, unlike
 * FixtureMachineReader's fixed literals. A robot that can't be found in a
 * reachable server's own roster - a real configuration mismatch, not a
 * network failure - throws, which CachedReader (reader.ts) turns into the
 * same real SourceUnavailableError a genuine network failure would.
 */
export class HydraServerMachineReader implements MachineReader {
  private readonly baseUrl: string;
  private readonly robotId?: number;
  private readonly perRobot: boolean;
  private readonly fetchImpl: typeof fetch;
  private readonly requestTimeoutMs: number;
  private token: string | undefined;
  private loginBackoffMs = 0;
  private loginBlockedUntil = 0;
  private readonly username: string | undefined;
  private readonly password: string | undefined;

  constructor(options: HydraServerMachineReaderOptions) {
    this.token = options.token?.trim() || undefined;
    this.username = options.username || undefined;
    this.password = options.password || undefined;
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.robotId = options.robotId;
    this.perRobot = options.perRobot ?? false;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    const hasCredential = this.token !== undefined || (this.username !== undefined && this.password !== undefined);
    if (hasCredential && sendsCredentialInClear(this.baseUrl)) {
      const problem = "HYDRA-UMC-MTCONNECT-ADAPTER: the SERVER credential would travel over plain http to another machine; use https";
      if (options.requireTlsForLogin ?? (process.env.HYDRA_UMC_MTCONNECT_REQUIRE_TLS_FOR_LOGIN ?? "").trim() === "1") throw new Error(problem);
      console.warn(`${problem} (HYDRA_UMC_MTCONNECT_REQUIRE_TLS_FOR_LOGIN=1 refuses to start instead)`);
    }
  }

  /** Fetches with a bounded wait; an abort becomes the "did not respond" error. */
  private async fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
    // the signal also covers the body: a server that stops after the headers does not hold the read for ever
    try {
      return await this.fetchImpl(url, { ...init, signal: AbortSignal.timeout(this.requestTimeoutMs) });
    } catch (error) {
      if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) {
        throw new Error(`HYDRA-UMC-SERVER did not respond within ${this.requestTimeoutMs}ms`);
      }
      throw error;
    }
  }

  /** Logs in with the configured account and keeps the token it is given. */
  private async login(): Promise<void> {
    // every refused login counts against the server's limit for this address, which other programs here share
    if (Date.now() < this.loginBlockedUntil) {
      throw new SessionRefusedError(`HYDRA-UMC-SERVER refused the login for ${this.username}: waiting before trying again`);
    }
    const response = await this.fetchWithTimeout(`${this.baseUrl}/api/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: this.username, password: this.password }),
    });
    if (response.status === 401 || response.status === 403 || response.status === 429) {
      await response.arrayBuffer().catch(() => undefined);
      this.loginBackoffMs = Math.min(this.loginBackoffMs ? this.loginBackoffMs * 2 : LOGIN_BACKOFF_MS, MAX_LOGIN_BACKOFF_MS);
      const retryAfterMs = Number(response.headers.get("retry-after")) * 1000;
      this.loginBlockedUntil = Date.now() + Math.max(this.loginBackoffMs, Number.isFinite(retryAfterMs) ? retryAfterMs : 0);
      throw new SessionRefusedError(`HYDRA-UMC-SERVER refused the login for ${this.username} (HTTP ${response.status})`);
    }
    if (!response.ok) {
      throw new Error(`HYDRA-UMC-SERVER replied with HTTP ${response.status} to the login`);
    }
    const body = (await readJsonCapped(response)) as { token?: unknown } | null;
    if (typeof body?.token !== "string" || !body.token) {
      throw new Error("HYDRA-UMC-SERVER's login response carried no token");
    }
    this.token = body.token;
    this.loginBackoffMs = 0;
  }

  /** GET /api/settings with the credential, logging in first or again when allowed. */
  private fetchSettings(): Promise<Response> {
    return this.authedGet("/api/settings");
  }

  /** GET `path` of the server with the credential (a token, or the session of an account logged in first or again), answered as JSON; a refusal or any other status is an error. */
  async getJson(path: string): Promise<unknown> {
    const response = await this.authedGet(path);
    if (response.status === 401 || response.status === 403) {
      await response.arrayBuffer().catch(() => undefined);
      throw new SessionRefusedError(`HYDRA-UMC-SERVER refused the credential (HTTP ${response.status}) for ${path}`);
    }
    if (!response.ok) {
      await response.arrayBuffer().catch(() => undefined);
      throw new Error(`HYDRA-UMC-SERVER replied with HTTP ${response.status} for ${path}`);
    }
    return readJsonCapped(response);
  }

  private async authedGet(path: string): Promise<Response> {
    const hasAccount = this.username !== undefined && this.password !== undefined;
    if (this.token === undefined && hasAccount) await this.login();
    const get = () =>
      this.fetchWithTimeout(`${this.baseUrl}${path}`, {
        headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
      });
    let response = await get();
    if ((response.status === 401 || response.status === 403) && hasAccount) {
      // the session expired (or was revoked): log in once more, then ask again
      await response.arrayBuffer().catch(() => undefined);
      await this.login();
      response = await get();
    }
    return response;
  }

  async read(): Promise<RawReading[]> {
    const response = await this.fetchSettings();
    if (response.status === 401 || response.status === 403) {
      throw new SessionRefusedError(
        `HYDRA-UMC-SERVER refused the credential (HTTP ${response.status}): set HYDRA_UMC_SERVER_TOKEN, or HYDRA_UMC_SERVER_USER and HYDRA_UMC_SERVER_PASSWORD`,
      );
    }
    if (!response.ok) {
      throw new Error(`HYDRA-UMC-SERVER replied with HTTP ${response.status}`);
    }
    const body: unknown = await readJsonCapped(response);
    if (this.perRobot) {
      const robots = findRobots(body, this.robotId);
      if (robots.length === 0 && this.robotId !== undefined) {
        throw new Error(`no robot with id ${this.robotId} in HYDRA-UMC-SERVER's own live roster`);
      }
      const at = Date.now();
      return robots.flatMap((r) => [
        { id: `robot_${r.robot_id}_avail`, category: "EVENT" as const, type: "AVAILABILITY", value: r.online ? "AVAILABLE" : "UNAVAILABLE", timestampMs: at, deviceKey: String(r.robot_id) },
        { id: `robot_${r.robot_id}_execution`, category: "EVENT" as const, type: "EXECUTION", value: r.online ? deriveExecution(r.playback) : "UNAVAILABLE", timestampMs: at, deviceKey: String(r.robot_id) },
      ]);
    }
    const robot = findRobot(body, this.robotId);
    if (!robot) {
      throw new Error(
        this.robotId !== undefined
          ? `no robot with id ${this.robotId} in HYDRA-UMC-SERVER's own live roster`
          : "HYDRA-UMC-SERVER's own live roster has no robots registered",
      );
    }

    const timestampMs = Date.now();
    // `online` is the flag HYDRA-UMC-SERVER keeps for the robot (the one the operator interface toggles); a robot that is not available cannot be executing anything.
    return [
      { id: "avail", category: "EVENT", type: "AVAILABILITY", value: robot.online ? "AVAILABLE" : "UNAVAILABLE", timestampMs },
      { id: "execution", category: "EVENT", type: "EXECUTION", value: robot.online ? deriveExecution(robot.playback) : "UNAVAILABLE", timestampMs },
      { id: "spindle_temp", category: "SAMPLE", type: "TEMPERATURE", value: null, timestampMs },
    ];
  }
}

function findRobots(body: unknown, robotId: number | undefined): RosterRobot[] {
  const allRobots = rosterFromSettings(body).robots;
  return robotId !== undefined ? allRobots.filter((robot) => robot.robot_id === robotId) : allRobots;
}

function findRobot(body: unknown, robotId: number | undefined): RosterRobot | undefined {
  const allRobots = rosterFromSettings(body).robots;
  if (robotId !== undefined) {
    return allRobots.find((robot) => robot.robot_id === robotId);
  }
  return allRobots[0];
}

// Real, standard MTConnect Execution enumerated values (ANSI/MTC1.4 Part
// 3), mapped from the playback state of the shared robot roster (the SDK's
// RobotRoster contract, built from the same playbackState fields
// HYDRA-UMC-SERVER's own POST /api/robot/:id/command play/pause/stop set):
//   - paused   -> INTERRUPTED (a real program paused mid-cycle)
//   - playing  -> ACTIVE (real, ongoing execution)
//   - finished -> PROGRAM_COMPLETED (a real program ran to completion)
//   - idle     -> READY (never run, or reset)
function deriveExecution(playback: RosterPlayback): string {
  if (playback === "paused") return "INTERRUPTED";
  if (playback === "playing") return "ACTIVE";
  if (playback === "finished") return "PROGRAM_COMPLETED";
  return "READY";
}
