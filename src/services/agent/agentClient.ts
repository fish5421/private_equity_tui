import { getLlmProvider } from "../llm/provider.js";
import { createAgentToolRegistry } from "./agentTools.js";
import { runAgent } from "./agentRunner.js";
import type { AgentClient, AgentClientOptions } from "./types.js";

export const createAgentClient = (options: AgentClientOptions = {}): AgentClient => {
  const llmProvider = options.llmProvider ?? getLlmProvider();
  const tools =
    options.tools ??
    createAgentToolRegistry({
      listingsClient: options.listingsClient,
      preferencesClient: options.preferencesClient
    });

  return {
    runAgent: async (prompt, runOptions) =>
      runAgent(prompt, {
        llmProvider,
        tools,
        autoApprove: runOptions?.autoApprove,
        confirm: runOptions?.confirm
      })
  };
};
