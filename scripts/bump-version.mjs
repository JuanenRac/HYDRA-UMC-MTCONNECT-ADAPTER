// =============================================================================
// HYDRA-UMC MTCONNECT ADAPTER - Build-time version bump: scripts/bump-version.mjs
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// Kept for whoever still calls it: it only runs bump_manifest_version.py, which owns the version rule.

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// The version rule lives in one place: bump_manifest_version.py (package.json, manifest, changelog and lock file).
const script = fileURLToPath(new URL("../bump_manifest_version.py", import.meta.url));
const python = process.platform === "win32" ? "python" : "python3";
const result = spawnSync(python, [script, ...process.argv.slice(2)], { stdio: "inherit" });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
