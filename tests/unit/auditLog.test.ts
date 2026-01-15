import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { recordAuditEntry, tailAuditEntries } from "../../src/services/audit.js";

let tempDir: string | null = null;

const getLogPath = async (): Promise<string> => {
  if (!tempDir) {
    tempDir = await mkdtemp(join(tmpdir(), "pe-audit-"));
  }
  return join(tempDir, "audit.log");
};

afterEach(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
});

describe("audit log", () => {
  it("appends entries and tails the latest", async () => {
    const logPath = await getLogPath();

    await recordAuditEntry(
      {
        command: "pe prefs shortlist short-001",
        before: { id: "short-001", isShortlisted: false },
        after: { id: "short-001", isShortlisted: true }
      },
      {
        path: logPath,
        now: () => new Date("2026-01-14T00:00:00Z")
      }
    );

    await recordAuditEntry(
      {
        command: "pe prefs shortlist short-002",
        before: { id: "short-002", isShortlisted: false },
        after: { id: "short-002", isShortlisted: true }
      },
      {
        path: logPath,
        now: () => new Date("2026-01-14T00:01:00Z")
      }
    );

    const entries = await tailAuditEntries(1, { path: logPath });

    expect(entries).toHaveLength(1);
    expect(entries[0].command).toBe("pe prefs shortlist short-002");
    expect(entries[0].timestamp).toBe("2026-01-14T00:01:00.000Z");
  });
});
