import { afterEach, describe, expect, it } from "vitest";
import { chmodSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import type { IPty } from "node-pty";
import * as pty from "node-pty";
import { waitFor } from "../helpers/time.js";

const stripAnsi = (value: string) => value.replace(/\u001b\[[0-9;]*m/g, "");

const ensureSpawnHelperExecutable = () => {
  if (process.platform === "win32") {
    return;
  }

  const require = createRequire(import.meta.url);
  const nodePtyEntry = require.resolve("node-pty");
  const nodePtyRoot = resolve(dirname(nodePtyEntry), "..");
  const candidates = [
    resolve(nodePtyRoot, "prebuilds", `${process.platform}-${process.arch}`, "spawn-helper"),
    resolve(nodePtyRoot, "build/Release/spawn-helper"),
    resolve(nodePtyRoot, "build/Debug/spawn-helper")
  ];

  for (const candidate of candidates) {
    if (!existsSync(candidate)) {
      continue;
    }

    try {
      const mode = statSync(candidate).mode;
      if ((mode & 0o111) === 0) {
        chmodSync(candidate, 0o755);
      }
    } catch {
      // Ignore errors and let the support probe decide.
    }
  }
};

ensureSpawnHelperExecutable();

const supportsPty = (() => {
  try {
    const probe = pty.spawn(process.execPath, ["-e", "process.exit(0)"], {
      name: "xterm-256color",
      cols: 80,
      rows: 24,
      cwd: process.cwd(),
      env: { ...process.env, TERM: "xterm-256color" }
    });
    probe.onExit(() => undefined);
    probe.kill();
    return true;
  } catch {
    return false;
  }
})();

const itIfPty = supportsPty ? it : it.skip;

const createTuiProcess = (): { process: IPty; output: () => string } => {
  const entry = resolve(process.cwd(), "bin", "pe.js");
  let buffer = "";

  const proc = pty.spawn(entry, ["tui"], {
    name: "xterm-256color",
    cols: 120,
    rows: 40,
    cwd: process.cwd(),
    env: {
      ...process.env,
      TERM: "xterm-256color"
    }
  });

  proc.onData((data) => {
    buffer += data;
    if (buffer.length > 50000) {
      buffer = buffer.slice(-50000);
    }
  });

  return {
    process: proc,
    output: () => stripAnsi(buffer)
  };
};

const waitForExit = (proc: IPty, timeout = 5000) =>
  new Promise<{ exitCode: number | undefined; signal?: number }>((resolve, reject) => {
    const timer = setTimeout(() => {
      proc.kill();
      reject(new Error("Timed out waiting for TUI to exit"));
    }, timeout);

    proc.onExit((event) => {
      clearTimeout(timer);
      resolve({ exitCode: event.exitCode, signal: event.signal });
    });
  });

describe("TUI navigation (pty)", () => {
  let tui: { process: IPty; output: () => string } | null = null;

  afterEach(() => {
    if (tui) {
      tui.process.kill();
      tui = null;
    }
  });

  itIfPty("switches tabs and exits on q", async () => {
    tui = createTuiProcess();

    await waitFor(() => tui?.output().includes("Active: Sourcing") ?? false, {
      timeout: 8000,
      interval: 50
    });

    tui.process.write("2");
    await waitFor(() => tui?.output().includes("Active: Pipeline") ?? false, {
      timeout: 8000,
      interval: 50
    });

    tui.process.write("q");
    const exit = await waitForExit(tui.process, 8000);

    expect(exit.exitCode).toBe(0);
  });
});
