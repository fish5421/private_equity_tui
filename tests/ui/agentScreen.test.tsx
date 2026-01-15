import React from "react";
import { describe, expect, it, vi } from "vitest";
import { AgentScreen } from "../../src/tui/screens/AgentScreen.js";
import type { AgentClient } from "../../src/tui/types.js";
import type { AgentRunResult } from "../../src/services/agent/types.js";
import { renderInk } from "../helpers/ink/render.js";
import { waitFor } from "../helpers/time.js";

const createAgentClient = (response: AgentRunResult): AgentClient => ({
  runAgent: vi.fn(async () => response)
});

const waitOptions = { timeout: 3000 };

describe("AgentScreen", () => {
  it("accepts input and shows plan and answer", async () => {
    const response: AgentRunResult = {
      prompt: "Find SaaS listings",
      plan: ["Search listings", "Return top matches"],
      commandResults: [
        {
          command: { tool: "listings.search", input: { types: ["SaaS"], limit: 2 } },
          tool: {
            name: "listings.search",
            description: "Search listings with filters.",
            isMutation: false
          },
          status: "ok",
          output: [{ id: "listing-1" }, { id: "listing-2" }]
        }
      ],
      answer: "Listings: listing-1, listing-2."
    };

    const view = renderInk(<AgentScreen agentClient={createAgentClient(response)} />);

    view.stdin.write("Find SaaS listings");
    view.stdin.write("\r");

    await waitFor(() => view.getOutput().includes("Answer: Listings: listing-1, listing-2."), {
      timeout: waitOptions.timeout
    });
    await waitFor(() => view.getOutput().includes("Status: Ready"), waitOptions);
    expect(view.getOutput()).toMatchSnapshot();
  });

  it("toggles command trace and raw JSON panel", async () => {
    const response: AgentRunResult = {
      prompt: "Find SaaS listings",
      plan: ["Search listings", "Return top matches"],
      commandResults: [
        {
          command: { tool: "listings.search", input: { types: ["SaaS"], limit: 2 } },
          tool: {
            name: "listings.search",
            description: "Search listings with filters.",
            isMutation: false
          },
          status: "ok",
          output: [{ id: "listing-1" }, { id: "listing-2" }]
        }
      ],
      answer: "Listings: listing-1, listing-2."
    };

    const view = renderInk(<AgentScreen agentClient={createAgentClient(response)} />);

    view.stdin.write("Find SaaS listings");
    view.stdin.write("\r");

    await waitFor(() => view.getOutput().includes("Answer: Listings: listing-1, listing-2."), {
      timeout: waitOptions.timeout
    });
    await waitFor(() => view.getOutput().includes("Status: Ready"), waitOptions);

    view.stdin.write("x");
    await waitFor(() => view.getOutput().includes("Raw JSON (last command)"), waitOptions);

    view.stdin.write("c");
    await waitFor(() => view.getOutput().includes("Command Trace (collapsed)"), waitOptions);

    expect(view.getOutput()).toMatchSnapshot();
  });
});
