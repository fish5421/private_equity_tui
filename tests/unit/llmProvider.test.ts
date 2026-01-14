import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getLlmProvider } from "../../src/services/llm/provider.js";

const fixturesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/llm");

describe("getLlmProvider", () => {
  const originalProvider = process.env.PE_LLM_PROVIDER;
  const originalFixturesDir = process.env.PE_LLM_FIXTURES_DIR;

  beforeEach(() => {
    process.env.PE_LLM_PROVIDER = "mock";
    process.env.PE_LLM_FIXTURES_DIR = fixturesDir;
  });

  afterEach(() => {
    if (originalProvider === undefined) {
      delete process.env.PE_LLM_PROVIDER;
    } else {
      process.env.PE_LLM_PROVIDER = originalProvider;
    }

    if (originalFixturesDir === undefined) {
      delete process.env.PE_LLM_FIXTURES_DIR;
    } else {
      process.env.PE_LLM_FIXTURES_DIR = originalFixturesDir;
    }
  });

  it("returns deterministic mock responses from fixtures", async () => {
    const provider = getLlmProvider();
    const first = await provider.generate({ prompt: "Summarize sample deal" });
    const second = await provider.generate({ prompt: "Summarize sample deal" });

    expect(first).toEqual(second);
    expect(first).toEqual({
      id: "mock-summary-1",
      model: "mock-llm-v1",
      content: "Mock summary: recurring revenue with stable churn and a clear growth path."
    });
  });
});
