import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAgentClient } from "../../src/services/agent/agentClient.js";
import { runAgent } from "../../src/services/agent/agentRunner.js";
import type { AgentToolRegistry } from "../../src/services/agent/types.js";

const fixturesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/llm");

const captureEnv = () => ({
  provider: process.env.PE_LLM_PROVIDER,
  fixturesDir: process.env.PE_LLM_FIXTURES_DIR,
  autoApprove: process.env.PE_AGENT_AUTO_APPROVE
});

describe("agent runner", () => {
  const originalEnv = captureEnv();

  beforeEach(() => {
    process.env.PE_LLM_PROVIDER = "mock";
    process.env.PE_LLM_FIXTURES_DIR = fixturesDir;
    delete process.env.PE_AGENT_AUTO_APPROVE;
  });

  afterEach(() => {
    if (originalEnv.provider === undefined) {
      delete process.env.PE_LLM_PROVIDER;
    } else {
      process.env.PE_LLM_PROVIDER = originalEnv.provider;
    }

    if (originalEnv.fixturesDir === undefined) {
      delete process.env.PE_LLM_FIXTURES_DIR;
    } else {
      process.env.PE_LLM_FIXTURES_DIR = originalEnv.fixturesDir;
    }

    if (originalEnv.autoApprove === undefined) {
      delete process.env.PE_AGENT_AUTO_APPROVE;
    } else {
      process.env.PE_AGENT_AUTO_APPROVE = originalEnv.autoApprove;
    }
  });

  it("uses mock fixtures to plan and execute commands", async () => {
    const tools: AgentToolRegistry = {
      "listings.search": {
        name: "listings.search",
        description: "Search listings",
        isMutation: false,
        execute: async () => [{ id: "listing-1" }, { id: "listing-2" }]
      }
    };

    const agent = createAgentClient({ tools });
    const result = await agent.runAgent("Find SaaS listings");

    expect(result.plan).toEqual(["Search listings", "Return top matches"]);
    expect(result.commandResults).toHaveLength(1);
    expect(result.commandResults[0]?.status).toBe("ok");
    expect(result.answer).toContain("listing-1");
    expect(result.answer).toContain("listing-2");
  });

  it("requires confirmation for mutating commands unless auto-approved", async () => {
    const tools: AgentToolRegistry = {
      "prefs.shortlist": {
        name: "prefs.shortlist",
        description: "Shortlist a listing",
        isMutation: true,
        execute: async () => ({ id: "listing-1", isShortlisted: true })
      }
    };

    const llmProvider = {
      generate: async () => ({
        id: "mock",
        model: "mock",
        content: JSON.stringify({
          plan: ["Shortlist listing"],
          commands: [{ tool: "prefs.shortlist", input: { id: "listing-1", value: true } }]
        })
      })
    };

    const blocked = await runAgent("Shortlist listing-1", {
      llmProvider,
      tools
    });

    expect(blocked.commandResults[0]?.status).toBe("error");
    expect(blocked.commandResults[0]?.error).toBe("Confirmation required");

    process.env.PE_AGENT_AUTO_APPROVE = "1";

    const allowed = await runAgent("Shortlist listing-1", {
      llmProvider,
      tools
    });

    expect(allowed.commandResults[0]?.status).toBe("ok");
  });
});
