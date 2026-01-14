import type { LlmProvider } from "./types.js";
import { createMockLlmProvider } from "./mockProvider.js";

const normalizeProvider = (value: string | undefined): string => {
  return value?.trim().toLowerCase() ?? "mock";
};

export const getLlmProvider = (): LlmProvider => {
  const provider = normalizeProvider(process.env.PE_LLM_PROVIDER);

  if (provider === "mock") {
    return createMockLlmProvider();
  }

  throw new Error(`Unsupported PE_LLM_PROVIDER: ${provider}`);
};
