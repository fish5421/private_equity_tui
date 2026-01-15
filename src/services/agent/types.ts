import type { ListingsSearchOptions, ProcessedListing } from "../listings.js";
import type { LlmProvider } from "../llm/types.js";

export type AgentPlannedCommand = {
  tool: string;
  input?: unknown;
};

export type AgentPlan = {
  plan: string[];
  commands: AgentPlannedCommand[];
};

export type AgentToolDefinition = {
  name: string;
  description: string;
  isMutation: boolean;
  execute: (input: unknown) => Promise<unknown>;
};

export type AgentToolSummary = Pick<AgentToolDefinition, "name" | "description" | "isMutation">;

export type AgentToolRegistry = Record<string, AgentToolDefinition>;

export type AgentCommandResult = {
  command: AgentPlannedCommand;
  tool: AgentToolSummary;
  status: "ok" | "skipped" | "error";
  output?: unknown;
  error?: string;
};

export type AgentRunResult = {
  prompt: string;
  plan: string[];
  commandResults: AgentCommandResult[];
  answer: string;
};

export type AgentConfirmationRequest = {
  command: AgentPlannedCommand;
  tool: AgentToolSummary;
};

export type AgentConfirmHandler = (request: AgentConfirmationRequest) => Promise<boolean>;

export type AgentRunOptions = {
  confirm?: AgentConfirmHandler;
  autoApprove?: boolean;
};

export type AgentRunnerOptions = AgentRunOptions & {
  llmProvider: LlmProvider;
  tools: AgentToolRegistry;
};

export type AgentClient = {
  runAgent(prompt: string, options?: AgentRunOptions): Promise<AgentRunResult>;
};

export type AgentListingsClient = {
  searchListings(options?: ListingsSearchOptions): Promise<ProcessedListing[]>;
};

export type AgentPreferencesClient = {
  setShortlist(listingId: string, isShortlisted: boolean): Promise<void>;
  setDismissed(listingId: string, isDismissed: boolean): Promise<void>;
  setNotes(listingId: string, notes: string): Promise<string>;
  setTags(listingId: string, tags: string[]): Promise<string[]>;
};

export type AgentToolContext = {
  listingsClient?: AgentListingsClient;
  preferencesClient?: AgentPreferencesClient;
};

export type AgentClientOptions = AgentToolContext & {
  llmProvider?: LlmProvider;
  tools?: AgentToolRegistry;
};
