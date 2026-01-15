import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PipelineService } from "../../src/services/pipeline.js";

describe("PipelineService", () => {
  let testDir: string;
  let pipelinePath: string;

  beforeEach(async () => {
    testDir = await fs.mkdtemp(join(tmpdir(), "pe-pipeline-"));
    pipelinePath = join(testDir, "pipeline.db");
  });

  afterEach(async () => {
    await fs.rm(testDir, { recursive: true, force: true });
  });

  it("stores stages and filters by stage", async () => {
    const service = new PipelineService({
      path: pipelinePath,
      now: () => new Date("2026-01-14T00:00:00Z")
    });

    const entry = await service.setStage("listing-1", "NDA");

    expect(entry).toEqual({
      id: "listing-1",
      stage: "NDA",
      lastUpdated: "2026-01-14T00:00:00.000Z"
    });

    const allEntries = await service.list();
    expect(allEntries).toEqual([entry]);

    const filtered = await service.list({ stage: "NDA" });
    expect(filtered).toEqual([entry]);

    const empty = await service.list({ stage: "LOI" });
    expect(empty).toEqual([]);
  });
});
