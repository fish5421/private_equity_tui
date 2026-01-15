import { promises as fs } from "node:fs";
import { dirname, resolve } from "node:path";
import { resolveConfigDir } from "./config/store.js";

const PIPELINE_FILE_NAME = "pipeline.db";
const PIPELINE_STORE_VERSION = 2;

export const PIPELINE_STAGES = [
  "New",
  "Contacted",
  "NDA",
  "LOI",
  "Diligence",
  "Closed/Lost"
] as const;

export const CHECKLIST_STATUSES = ["todo", "doing", "done", "blocked"] as const;

export const CHECKLIST_TEMPLATES = {
  "saas-basic": [
    "Verify churn cohorts",
    "Review revenue concentration",
    "Validate gross margin stability",
    "Confirm customer contract terms",
    "Assess product roadmap health",
    "Audit infrastructure costs",
    "Review security and compliance posture",
    "Evaluate competitive landscape"
  ]
} as const;

export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export type ChecklistStatus = (typeof CHECKLIST_STATUSES)[number];

export type ChecklistTemplate = keyof typeof CHECKLIST_TEMPLATES;

export type PipelineEntry = {
  id: string;
  stage: PipelineStage;
  lastUpdated: string;
};

export type ChecklistTask = {
  title: string;
  status: ChecklistStatus;
};

export type ChecklistEntry = {
  id: string;
  template: string;
  lastUpdated: string;
  tasks: ChecklistTask[];
};

type PipelineStore = {
  version: number;
  items: Record<string, PipelineEntry>;
  checklists: Record<string, ChecklistEntry>;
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

const normalizeChecklistStatus = (value: string): ChecklistStatus | null => {
  const normalized = value.trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  const match = CHECKLIST_STATUSES.find((status) => status === normalized);
  return match ?? null;
};

const normalizeTaskTitle = (value: string): string => value.trim().toLowerCase();

export const parsePipelineStage = (value: string): PipelineStage => {
  const stage = normalizeStageValue(value);
  if (!stage) {
    throw new Error(`Stage must be one of: ${PIPELINE_STAGES.join(", ")}`);
  }
  return stage;
};

export const parseChecklistTemplate = (value: string): ChecklistTemplate => {
  const normalized = value.trim().toLowerCase();
  const templates = Object.keys(CHECKLIST_TEMPLATES) as ChecklistTemplate[];
  const match = templates.find((template) => template.toLowerCase() === normalized);
  if (!match) {
    throw new Error(`Template must be one of: ${templates.join(", ")}`);
  }
  return match;
};

export const resolvePipelinePath = (): string => resolve(resolveConfigDir(), PIPELINE_FILE_NAME);

const defaultStore = (): PipelineStore => ({
  version: PIPELINE_STORE_VERSION,
  items: {},
  checklists: {}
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

const normalizeChecklistTask = (value: unknown): ChecklistTask | null => {
  if (!isRecord(value)) {
    return null;
  }

  const title = typeof value.title === "string" ? value.title.trim() : "";
  if (!title) {
    return null;
  }

  const statusValue = typeof value.status === "string" ? value.status : "";
  const status = normalizeChecklistStatus(statusValue);
  if (!status) {
    return null;
  }

  return { title, status };
};

const normalizeChecklistEntry = (id: string, value: unknown): ChecklistEntry | null => {
  if (!isRecord(value)) {
    return null;
  }

  const entryId = typeof value.id === "string" ? value.id.trim() : id.trim();
  if (!entryId) {
    return null;
  }

  const template = typeof value.template === "string" ? value.template.trim() : "";
  if (!template) {
    return null;
  }

  const lastUpdated = typeof value.lastUpdated === "string" ? value.lastUpdated.trim() : "";
  if (!lastUpdated) {
    return null;
  }

  const tasksValue = value.tasks;
  const tasks: ChecklistTask[] = [];
  if (Array.isArray(tasksValue)) {
    for (const taskValue of tasksValue) {
      const task = normalizeChecklistTask(taskValue);
      if (task) {
        tasks.push(task);
      }
    }
  }

  return { id: entryId, template, lastUpdated, tasks };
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

    const checklistsValue = parsed.checklists;
    const normalizedChecklists: Record<string, ChecklistEntry> = {};
    if (isRecord(checklistsValue)) {
      for (const [key, value] of Object.entries(checklistsValue)) {
        const entry = normalizeChecklistEntry(key, value);
        if (entry) {
          normalizedChecklists[entry.id] = entry;
        }
      }
    }

    const version =
      typeof parsed.version === "number" && Number.isFinite(parsed.version)
        ? parsed.version
        : PIPELINE_STORE_VERSION;

    return {
      version,
      items: normalizedItems,
      checklists: normalizedChecklists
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

  async getEntry(listingId: string): Promise<PipelineEntry | null> {
    const trimmedId = listingId.trim();
    if (!trimmedId) {
      throw new Error("Listing id is required.");
    }

    const store = await loadStore(this.path);
    return store.items[trimmedId] ?? null;
  }

  async initChecklist(listingId: string, template: ChecklistTemplate): Promise<ChecklistEntry> {
    const trimmedId = listingId.trim();
    if (!trimmedId) {
      throw new Error("Listing id is required.");
    }

    const store = await loadStore(this.path);
    const existing = store.checklists[trimmedId];
    if (existing) {
      if (existing.template !== template) {
        throw new Error(`Checklist already initialized with template ${existing.template}.`);
      }
      return existing;
    }

    const lastUpdated = this.now().toISOString();
    const tasks = CHECKLIST_TEMPLATES[template].map<ChecklistTask>((title) => ({
      title,
      status: "todo"
    }));
    const checklist: ChecklistEntry = {
      id: trimmedId,
      template,
      lastUpdated,
      tasks
    };

    store.checklists[trimmedId] = checklist;
    await saveStore(this.path, store);
    return checklist;
  }

  async getChecklist(listingId: string): Promise<ChecklistEntry | null> {
    const trimmedId = listingId.trim();
    if (!trimmedId) {
      throw new Error("Listing id is required.");
    }

    const store = await loadStore(this.path);
    return store.checklists[trimmedId] ?? null;
  }

  async setChecklistTaskStatus(
    listingId: string,
    taskTitle: string,
    status: ChecklistStatus
  ): Promise<ChecklistEntry> {
    const trimmedId = listingId.trim();
    if (!trimmedId) {
      throw new Error("Listing id is required.");
    }

    const normalizedTitle = normalizeTaskTitle(taskTitle);
    if (!normalizedTitle) {
      throw new Error("Task title is required.");
    }

    const store = await loadStore(this.path);
    const checklist = store.checklists[trimmedId];
    if (!checklist) {
      throw new Error(`Checklist not found for ${trimmedId}.`);
    }

    const taskIndex = checklist.tasks.findIndex(
      (task) => normalizeTaskTitle(task.title) === normalizedTitle
    );
    if (taskIndex === -1) {
      throw new Error(`Task not found: ${taskTitle}`);
    }

    const updatedTask: ChecklistTask = {
      title: checklist.tasks[taskIndex].title,
      status
    };

    const nextTasks = [...checklist.tasks];
    nextTasks[taskIndex] = updatedTask;

    const nextChecklist: ChecklistEntry = {
      ...checklist,
      tasks: nextTasks,
      lastUpdated: this.now().toISOString()
    };

    store.checklists[trimmedId] = nextChecklist;
    await saveStore(this.path, store);
    return nextChecklist;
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
