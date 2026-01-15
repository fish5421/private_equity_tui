import type {
  AgentCommandResult,
  AgentConfirmHandler,
  AgentPlan,
  AgentPlannedCommand,
  AgentRunResult,
  AgentRunnerOptions,
  AgentToolDefinition,
  AgentToolSummary
} from "./types.js";

const PLAN_PROMPT_PREFIX = "Agent plan request:";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const normalizePlanLines = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry).trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? [trimmed] : [];
  }
  return [];
};

const normalizeCommands = (value: unknown): AgentPlannedCommand[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry): AgentPlannedCommand | null => {
      if (!isRecord(entry)) {
        return null;
      }
      const tool = typeof entry.tool === "string" ? entry.tool.trim() : "";
      if (!tool) {
        return null;
      }
      const command: AgentPlannedCommand = { tool };
      if ("input" in entry) {
        command.input = entry.input;
      }
      return command;
    })
    .filter((entry): entry is AgentPlannedCommand => Boolean(entry));
};

export const buildAgentPlanPrompt = (prompt: string): string =>
  `${PLAN_PROMPT_PREFIX} ${prompt}`.trim();

export const parseAgentPlan = (content: string): AgentPlan => {
  const trimmed = content.trim();
  if (!trimmed) {
    return { plan: [], commands: [] };
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (isRecord(parsed)) {
      return {
        plan: normalizePlanLines(parsed.plan),
        commands: normalizeCommands(parsed.commands)
      };
    }
  } catch {
    // Fall back to treating content as a plan-only response.
  }

  return {
    plan: trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
    commands: []
  };
};

const resolveAutoApprove = (value: boolean | undefined): boolean => {
  if (typeof value === "boolean") {
    return value;
  }
  return process.env.PE_AGENT_AUTO_APPROVE === "1";
};

const toToolSummary = (tool: AgentToolDefinition): AgentToolSummary => ({
  name: tool.name,
  description: tool.description,
  isMutation: tool.isMutation
});

const extractListingIds = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => extractListingIds(entry));
  }
  if (!isRecord(value)) {
    return [];
  }
  const id = typeof value.id === "string" ? value.id : undefined;
  if (id) {
    return [id];
  }
  return [];
};

const extractInputId = (input: unknown): string | undefined => {
  if (!isRecord(input)) {
    return undefined;
  }
  return typeof input.id === "string" ? input.id : undefined;
};

const buildAnswer = (results: AgentCommandResult[]): string => {
  const ids = new Set<string>();

  for (const result of results) {
    if (result.status === "ok") {
      for (const id of extractListingIds(result.output)) {
        ids.add(id);
      }
    }

    const inputId = extractInputId(result.command.input);
    if (inputId) {
      ids.add(inputId);
    }
  }

  if (ids.size === 0) {
    return "No listings matched the request.";
  }

  return `Listings: ${Array.from(ids).join(", ")}.`;
};

const executeCommand = async (
  command: AgentPlannedCommand,
  tool: AgentToolDefinition,
  confirm: AgentConfirmHandler | undefined,
  autoApprove: boolean
): Promise<AgentCommandResult> => {
  const summary = toToolSummary(tool);

  if (tool.isMutation && !autoApprove) {
    if (!confirm) {
      return {
        command,
        tool: summary,
        status: "error",
        error: "Confirmation required"
      };
    }

    const approved = await confirm({ command, tool: summary });
    if (!approved) {
      return {
        command,
        tool: summary,
        status: "skipped"
      };
    }
  }

  try {
    const output = await tool.execute(command.input);
    return {
      command,
      tool: summary,
      status: "ok",
      output
    };
  } catch (error) {
    return {
      command,
      tool: summary,
      status: "error",
      error: error instanceof Error ? error.message : String(error)
    };
  }
};

export const runAgent = async (prompt: string, options: AgentRunnerOptions): Promise<AgentRunResult> => {
  const planPrompt = buildAgentPlanPrompt(prompt);
  const response = await options.llmProvider.generate({ prompt: planPrompt });
  const parsedPlan = parseAgentPlan(response.content);

  const commandResults: AgentCommandResult[] = [];
  const autoApprove = resolveAutoApprove(options.autoApprove);

  for (const command of parsedPlan.commands) {
    const tool = options.tools[command.tool];
    if (!tool) {
      commandResults.push({
        command,
        tool: { name: command.tool, description: "Unknown tool", isMutation: false },
        status: "error",
        error: `Unknown tool: ${command.tool}`
      });
      continue;
    }

    const result = await executeCommand(command, tool, options.confirm, autoApprove);
    commandResults.push(result);
  }

  return {
    prompt,
    plan: parsedPlan.plan,
    commandResults,
    answer: buildAnswer(commandResults)
  };
};
