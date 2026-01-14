#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const binDir = dirname(fileURLToPath(import.meta.url));
const entry = resolve(binDir, "../src/cli/index.ts");
const args = ["--import", "tsx", entry, ...process.argv.slice(2)];

const result = spawnSync(process.execPath, args, { stdio: "inherit" });
process.exit(result.status ?? 1);
