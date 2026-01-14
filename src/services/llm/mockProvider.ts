import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { LlmFixture, LlmProvider, LlmRequest, LlmResponse } from "./types.js";

export type MockLlmProviderOptions = {
  fixturesDir?: string;
};

const DEFAULT_FIXTURES_DIR = path.resolve(process.cwd(), "tests/fixtures/llm");
const fixtureCache = new Map<string, LlmFixture[]>();

const isFixture = (value: unknown): value is LlmFixture => {
  if (!value || typeof value !== "object") {
    return false;
  }

  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.model === "string" &&
    typeof record.content === "string" &&
    typeof record.prompt === "string"
  );
};

const resolveFixturesDir = (options?: MockLlmProviderOptions): string => {
  return options?.fixturesDir ?? process.env.PE_LLM_FIXTURES_DIR ?? DEFAULT_FIXTURES_DIR;
};

const loadFixtures = async (fixturesDir: string): Promise<LlmFixture[]> => {
  const cached = fixtureCache.get(fixturesDir);
  if (cached) {
    return cached;
  }

  const entries = await readdir(fixturesDir);
  const fixtureFiles = entries.filter((entry) => entry.endsWith(".json")).sort();
  const fixtures: LlmFixture[] = [];

  for (const file of fixtureFiles) {
    const raw = await readFile(path.join(fixturesDir, file), "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!isFixture(parsed)) {
      throw new Error(`Invalid LLM fixture in ${file}`);
    }
    fixtures.push(parsed);
  }

  fixtureCache.set(fixturesDir, fixtures);
  return fixtures;
};

export const createMockLlmProvider = (options: MockLlmProviderOptions = {}): LlmProvider => {
  const fixturesDir = resolveFixturesDir(options);

  return {
    async generate(request: LlmRequest): Promise<LlmResponse> {
      const fixtures = await loadFixtures(fixturesDir);
      if (fixtures.length === 0) {
        throw new Error(`No mock LLM fixtures found in ${fixturesDir}`);
      }

      const match = fixtures.find((fixture) => fixture.prompt === request.prompt);
      if (!match) {
        throw new Error(`No mock LLM fixture found for prompt: ${request.prompt}`);
      }

      return {
        id: match.id,
        model: match.model,
        content: match.content
      };
    }
  };
};
