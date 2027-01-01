// =============================================================================
// HYDRA-UMC MTCONNECT ADAPTER - src/shdrReader.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// A machine source that is another adapter's SHDR stream, for example the one
// HYDRA-UMC-BRIDGE-CNC serves (`time|execution|ACTIVE`). The reader keeps one
// TCP connection to it, remembers the latest value of every DataItem this
// agent declares, and answers read() from that memory. Read only: the only lines
// it ever sends are the `* PING` heartbeat and the `* PONG` that answers one. A
// source that stays silent for two heartbeats is dropped. When the connection
// is down read() fails with SourceUnavailableError, so the agent reports the
// source as unavailable instead of serving the last values as if they were live.
// =============================================================================

import net from "node:net";
import type { RawReading } from "./dataitem.js";
import type { NativeUnit } from "./units.js";
import { SourceUnavailableError, type MachineReader } from "./reader.js";

const MAX_LINE = 1024;
/** How often the source is asked `* PING`, unless configured otherwise. */
export const DEFAULT_HEARTBEAT_MS = 10_000;
/** A longer announced heartbeat is taken as this one: silence must be noticed some day. */
const MAX_HEARTBEAT_MS = 300_000;
/** The DataItems of the agent that an SHDR source can feed, by id (the others of the source are ignored). */
export interface FeedableItem {
  category: "EVENT" | "SAMPLE" | "CONDITION";
  type: string;
  /** SAMPLE only: the unit the source reports the number in. */
  nativeUnit?: NativeUnit;
}

const FEEDABLE: Readonly<Record<string, FeedableItem>> = {
  execution: { category: "EVENT", type: "EXECUTION" },
  avail: { category: "EVENT", type: "AVAILABILITY" },
};

export interface ShdrMachineReaderOptions {
  host: string;
  port: number;
  /** How long a connection attempt may take. Defaults to 3 s. */
  connectTimeoutMs?: number;
  /** How often to send `* PING`, in milliseconds. A source silent for twice this (or twice what its `* PONG` announces, when longer) is dropped. 0 turns the check off. */
  heartbeatMs?: number;
  /** The DataItems of the stream this reader keeps, by id (the others are ignored). Defaults to the execution and the availability. */
  feedable?: Readonly<Record<string, FeedableItem>>;
}

/** "host:port" (a bare port means the local machine), or null when the text is not one. */
export function parseShdrSource(text: string): { host: string; port: number } | null {
  const match = /^(?:(.+):)?(\d{1,5})$/.exec(text.trim());
  if (!match) return null;
  const port = Number(match[2]);
  if (port < 1 || port > 65_535) return null;
  return { host: match[1] || "127.0.0.1", port };
}

/** One SHDR line as [timestampMs, key, value], or null for a line that is not an observation (a heartbeat, a condition, garbage). */
export function parseShdrLine(line: string): [number, string, string] | null {
  if (line.length > MAX_LINE || line.startsWith("*")) return null;
  const parts = splitShdr(line);
  if (parts.length !== 3) return null;
  const timestampMs = Date.parse(parts[0]);
  if (!Number.isFinite(timestampMs) || !parts[1]) return null;
  return [timestampMs, parts[1], parts[2]];
}

/** Every observation of a line: `time|key|value`, and the further `|key|value` pairs the protocol allows after it. Empty for any other line. */
export function parseShdrPairs(line: string): Array<[number, string, string]> {
  if (line.length > MAX_LINE || line.startsWith("*")) return [];
  const parts = splitShdr(line);
  if (parts.length < 3 || parts.length % 2 !== 1) return [];
  const timestampMs = Date.parse(parts[0]);
  if (!Number.isFinite(timestampMs)) return [];
  const observations: Array<[number, string, string]> = [];
  for (let i = 1; i < parts.length; i += 2) if (parts[i]) observations.push([timestampMs, parts[i], parts[i + 1]]);
  return observations;
}

/** The pieces of a line, split on the pipes that are not escaped (`\|` is a pipe inside a value); an escaped pipe is restored. */
function splitShdr(line: string): string[] {
  const parts: string[] = [];
  let current = "";
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "\\" && line[i + 1] === "|") {
      current += "|";
      i++;
    } else if (ch === "|") {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts;
}

/** One SHDR condition line (`time|id|LEVEL|nativeCode|||message`) as [timestampMs, id, level, nativeCode, message], or null for any other line. */
export function parseShdrCondition(line: string): [number, string, string, string, string] | null {
  if (line.length > MAX_LINE || line.startsWith("*")) return null;
  const parts = splitShdr(line);
  if (parts.length !== 7) return null;
  const timestampMs = Date.parse(parts[0]);
  if (!Number.isFinite(timestampMs) || !parts[1] || !parts[2]) return null;
  return [timestampMs, parts[1], parts[2], parts[3], parts[6]];
}

export class ShdrMachineReader implements MachineReader {
  private socket: net.Socket | null = null;
  private connecting: Promise<void> | null = null;
  private pending = "";
  private pinger: NodeJS.Timeout | null = null;
  private silence: NodeJS.Timeout | null = null;
  private announcedMs = 0;
  private readonly latest = new Map<string, RawReading>();

  constructor(private readonly options: ShdrMachineReaderOptions) {}

  async read(): Promise<RawReading[]> {
    if (!this.socket || this.socket.destroyed) await this.connect();
    if (this.latest.size === 0) throw new SourceUnavailableError("the SHDR source has not sent a value yet");
    return [...this.latest.values()];
  }

  close(): void {
    this.stopHeartbeat();
    this.socket?.destroy();
    this.socket = null;
  }

  private connect(): Promise<void> {
    if (this.connecting) return this.connecting;
    this.connecting = new Promise<void>((resolve, reject) => {
      const socket = net.connect({ host: this.options.host, port: this.options.port });
      const timer = setTimeout(() => socket.destroy(new Error("connection timed out")), this.options.connectTimeoutMs ?? 3000);
      socket.setEncoding("utf8");
      socket.once("connect", () => {
        clearTimeout(timer);
        this.socket = socket;
        this.pending = "";
        this.startHeartbeat(socket);
        resolve();
      });
      socket.on("data", (chunk: string) => this.onData(socket, chunk));
      socket.on("error", (error) => {
        clearTimeout(timer);
        if (this.socket === socket) this.socket = null;
        reject(new SourceUnavailableError(error));
      });
      socket.on("close", () => {
        clearTimeout(timer);
        if (this.socket === socket) {
          this.socket = null;
          this.stopHeartbeat();
          // what a closed connection last said is no longer a live value
          this.latest.clear();
        }
      });
    }).finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  private get heartbeatMs(): number {
    return this.options.heartbeatMs ?? DEFAULT_HEARTBEAT_MS;
  }

  private startHeartbeat(socket: net.Socket): void {
    this.stopHeartbeat();
    this.announcedMs = 0;
    if (this.heartbeatMs <= 0) return;
    this.pinger = setInterval(() => socket.write("* PING\n"), this.heartbeatMs);
    this.pinger.unref();
    this.heard(socket);
  }

  /** Something arrived: the connection is alive for two more heartbeats. */
  private heard(socket: net.Socket): void {
    if (this.heartbeatMs <= 0) return;
    if (this.silence) clearTimeout(this.silence);
    this.silence = setTimeout(
      () => {
        // a cable pulled or a machine switched off sends no close: the last values are not live any more
        if (this.socket === socket) {
          this.socket = null;
          this.latest.clear();
          this.stopHeartbeat();
        }
        socket.destroy();
      },
      2 * Math.max(this.heartbeatMs, this.announcedMs),
    );
    this.silence.unref();
  }

  private stopHeartbeat(): void {
    if (this.pinger) clearInterval(this.pinger);
    if (this.silence) clearTimeout(this.silence);
    this.pinger = null;
    this.silence = null;
  }

  private onData(socket: net.Socket, chunk: string): void {
    if (socket === this.socket) this.heard(socket);
    this.pending += chunk;
    let end = this.pending.indexOf("\n");
    while (end >= 0) {
      const line = this.pending.slice(0, end).replace(/\r$/, "");
      this.pending = this.pending.slice(end + 1);
      this.onLine(socket, line);
      end = this.pending.indexOf("\n");
    }
    // a line that never ends is not an observation: drop it instead of growing without limit
    if (this.pending.length > MAX_LINE) this.pending = "";
  }

  private onLine(socket: net.Socket, line: string): void {
    if (line.startsWith("* PING")) {
      socket.write("* PONG 60000\n");
      return;
    }
    if (line.startsWith("* PONG")) {
      const announced = Number(line.slice("* PONG".length).trim());
      if (Number.isFinite(announced) && announced > 0) this.announcedMs = Math.min(announced, MAX_HEARTBEAT_MS);
      if (socket === this.socket) this.heard(socket);
      return;
    }
    const feedable = this.options.feedable ?? FEEDABLE;
    // a condition has seven pieces, like three pairs: the declared item of the first one tells them apart
    const condition = parseShdrCondition(line);
    if (condition) {
      const [timestampMs, key, level, nativeCode, message] = condition;
      const item = feedable[key];
      if (item?.category === "CONDITION") {
        this.latest.set(key, { id: key, category: "CONDITION", type: item.type, value: level, timestampMs, ...(nativeCode ? { nativeCode } : {}), ...(message ? { message } : {}) });
        return;
      }
      if (!item && /^(normal|warning|fault|unavailable)$/i.test(level)) return;
    }
    for (const [timestampMs, key, value] of parseShdrPairs(line)) this.keep(feedable, timestampMs, key, value);
  }

  private keep(feedable: Readonly<Record<string, FeedableItem>>, timestampMs: number, key: string, value: string): void {
    const item = feedable[key];
    if (!item || item.category === "CONDITION") return;
    if (item.category === "SAMPLE") {
      // a number in the unit the source reports in; UNAVAILABLE or text that is not a number is no value
      const number = value === "" || value === "UNAVAILABLE" ? Number.NaN : Number(value);
      this.latest.set(key, { id: key, category: "SAMPLE", type: item.type, ...(item.nativeUnit ? { nativeUnit: item.nativeUnit } : {}), value: Number.isFinite(number) ? number : null, timestampMs });
      return;
    }
    this.latest.set(key, { id: key, category: item.category, type: item.type, value: value === "" ? null : value, timestampMs });
  }
}
