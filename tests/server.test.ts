// =============================================================================
// HYDRA-UMC MTCONNECT ADAPTER - tests/server.test.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// Real HTTP tests (via supertest, a real request over a real listening
// socket, not a hand-rolled call into the route handler) verifying the
// two endpoints every MTConnect Agent/collector expects respond with
// spec-shaped XML.
// =============================================================================

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { buildApp } from "../src/server.js";

// The synthetic fixture machine is only served when a demonstration is asked for.
beforeEach(() => {
  process.env.HYDRA_UMC_MTCONNECT_DEMO = "1";
  delete process.env.HYDRA_UMC_SERVER_URL;
});
afterEach(() => {
  delete process.env.HYDRA_UMC_MTCONNECT_DEMO;
});

describe("HYDRA-UMC-MTCONNECT-ADAPTER (real HTTP)", () => {
  it("GET /probe returns a spec-shaped MTConnectDevices document", async () => {
    const res = await request(buildApp()).get("/probe");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/xml/);
    expect(res.text).toContain("<MTConnectDevices");
    expect(res.text).toContain('xmlns="urn:mtconnect.org:MTConnectDevices:1.7"');
    expect(res.text).toContain('<Device id="hydra_umc_1" name="HydraNode_1" uuid="hydra-umc-node-demo">');
    expect(res.text).toContain('<DataItem id="execution" category="EVENT" type="EXECUTION"/>');
    expect(res.text).toContain('<DataItem id="avail" category="EVENT" type="AVAILABILITY"/>');
  });

  it("GET /current returns a spec-shaped MTConnectStreams document with matching DataItem ids", async () => {
    const res = await request(buildApp()).get("/current");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/xml/);
    expect(res.text).toContain("<MTConnectStreams");
    expect(res.text).toContain('xmlns="urn:mtconnect.org:MTConnectStreams:1.7"');
    expect(res.text).toContain('dataItemId="execution"');
    expect(res.text).toContain('dataItemId="avail"');
    expect(res.text).toContain(">READY<");
    expect(res.text).toContain(">AVAILABLE<");
  });

  it("/probe and /current share the same instanceId across requests to the same app instance", async () => {
    const app = buildApp();
    const probe = await request(app).get("/probe");
    const current = await request(app).get("/current");
    const probeInstanceId = probe.text.match(/instanceId="(\d+)"/)?.[1];
    const currentInstanceId = current.text.match(/instanceId="(\d+)"/)?.[1];
    expect(probeInstanceId).toBeDefined();
    expect(probeInstanceId).toBe(currentInstanceId);
  });

  it("returns 404 for an unknown path", async () => {
    const res = await request(buildApp()).get("/nope");
    expect(res.status).toBe(404);
  });
});


describe("the development and build scripts", () => {
  it("install what the lock file says and never approve every install script at once", async () => {
    const { readFileSync } = await import("node:fs");
    for (const name of ["dev.sh", "dev.bat", "build.sh", "build.bat"]) {
      const commands = readFileSync(new URL("../" + name, import.meta.url), "utf8").split(/\r?\n/).filter((l) => !/^\s*(#|REM\b)/i.test(l));
      expect(commands.some((l) => /\bnpm ci\b/.test(l)), name).toBe(true);
      expect(commands.some((l) => /\bnpm install\b|install-scripts/.test(l)), name).toBe(false);
    }
  });
});
