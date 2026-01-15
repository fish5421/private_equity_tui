import { promises as fs } from "node:fs";
import { dirname, resolve } from "node:path";
import { resolveConfigDir } from "./config/store.js";

const PIPELINE_FILE_NAME = "pipeline.db";
const PIPELINE_STORE_VERSION = 1;

export const PIPELINE_STAGES = [
  "New",
  "Contacted",
  "NDA",
  "LOI",
  "Diligence",
  "Closed/Lost"
] as const;

export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export type PipelineEntry = {
  id: string;
  stage: PipelineStage;
  lastUpdated: string;
};

type PipelineStore = {
  version: number;
  items: Record<string, PipelineEntry>;
};

export type PipelineServiceOptions = {
  path?: string;
  now?: () => Date;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isErrnoException = (error: unknown): error is NodeJS.ErrnoException =>
  isRecord(error) && "code" in error;

const normalizeStageValue = (value: string): PipelineStage | null => {
  const normalized = value.trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  const match = PIPELINE_STAGES.find((stage) => stage.toLowerCase() === normalized);
  return match ?? null;
};

export const parsePipelineStage = (value: string): PipelineStage => {
  const stage = normalizeStageValue(value);
  if (!stage) {
    throw new Error(`Stage must be one of: ${PIPELINE_STAGES.join(", ")}`);
  }
  return stage;
};

export const resolvePipelinePath = (): string => resolve(resolveConfigDir(), PIPELINE_FILE_NAME);

const defaultStore = (): PipelineStore => ({
  version: PIPELINE_STORE_VERSION,
  items: {}
});

const normalizeEntry = (id: string, value: unknown): PipelineEntry | null => {
  if (!isRecord(value)) {
    return null;
  }

  const entryId = typeof value.id === "string" ? value.id.trim() : id.trim();
  if (!entryId) {
    return null;
  }

  const stageValue = typeof value.stage === "string" ? value.stage : "";
  const stage = normalizeStageValue(stageValue);
  if (!stage) {
    return null;
  }

  const lastUpdated = typeof value.lastUpdated === "string" ? value.lastUpdated.trim() : "";
  if (!lastUpdated) {
    return null;
  }

  return { id: entryId, stage, lastUpdated };
};

const loadStore = async (path: string): Promise<PipelineStore> => {
  try {
    const raw = await fs.readFile(path, "utf-8");
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) {
      return defaultStore();
    }

    const itemsValue = parsed.items;
    const normalizedItems: Record<string, PipelineEntry> = {};
    if (isRecord(itemsValue)) {
      for (const [key, value] of Object.entries(itemsValue)) {
        const entry = normalizeEntry(key, value);
        if (entry) {
          normalizedItems[entry.id] = entry;
        }
      }
    }

    const version =
      typeof parsed.version === "number" && Number.isFinite(parsed.version)
        ? parsed.version
        : PIPELINE_STORE_VERSION;

    return {
      version,
      items: normalizedItems
    };
  } catch (error) {
    if (isErrnoException(error) && error.code === "ENOENT") {
      return defaultStore();
    }
    throw new Error(
      `Failed to read pipeline store at ${path}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
};

const saveStore = async (path: string, store: PipelineStore): Promise<void> => {
  await fs.mkdir(dirname(path), { recursive: true });
  const raw = JSON.stringify(store, null, 2);
  await fs.writeFile(path, `${raw}\n`, "utf-8");
};

const parseTimestamp = (value: string): number => {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export class PipelineService {
  private path: string;
  private now: () => Date;

  constructor(options: PipelineServiceOptions = {}) {
    this.path = options.path ?? resolvePipelinePath();
    this.now = options.now ?? (() => new Date());
  }

  async setStage(listingId: string, stage: PipelineStage): Promise<PipelineEntry> {
    const trimmedId = listingId.trim();
    if (!trimmedId) {
      throw new Error("Listing id is required.");
    }

    const store = await loadStore(this.path);
    const entry: PipelineEntry = {
      id: trimmedId,
      stage,
      lastUpdated: this.now().toISOString()
    };
    store.items[trimmedId] = entry;
    await saveStore(this.path, store);
    return entry;
  }

  async list(options: { stage?: PipelineStage } = {}): Promise<PipelineEntry[]> {
    const store = await loadStore(this.path);
    const entries = Object.values(store.items);
    const filtered = options.stage
      ? entries.filter((entry) => entry.stage === options.stage)
      : entries;

    return [...filtered].sort((a, b) => {
      const delta = parseTimestamp(b.lastUpdated) - parseTimestamp(a.lastUpdated);
      if (delta !== 0) {
        return delta;
      }
      return a.id.localeCompare(b.id);
    });
  }
}
