import { promises as fs } from "node:fs";
import { dirname, resolve } from "node:path";
import { resolveConfigDir } from "./config/store.js";

const AUDIT_FILE_NAME = "audit.log";

export type AuditActor = "human" | "agent";

export type AuditEntry = {
  timestamp: string;
  actor: AuditActor;
  command: string;
  before: unknown | null;
  after: unknown | null;
};

export type AuditLogOptions = {
  path?: string;
  now?: () => Date;
  actor?: AuditActor;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isErrnoException = (error: unknown): error is NodeJS.ErrnoException =>
  typeof error === "object" && error !== null && "code" in error;

const normalizeActor = (value: string | undefined): AuditActor =>
  value?.trim().toLowerCase() === "agent" ? "agent" : "human";

const resolveActor = (actor?: AuditActor): AuditActor =>
  actor ?? normalizeActor(process.env.PE_ACTOR);

const resolveCommand = (command?: string): string => {
  const trimmed = command?.trim();
  if (trimmed) {
    return trimmed;
  }
  const args = process.argv.slice(2);
  return args.length > 0 ? `pe ${args.join(" ")}` : "pe";
};

export const resolveAuditLogPath = (): string => resolve(resolveConfigDir(), AUDIT_FILE_NAME);

export const recordAuditEntry = async (
  entry: { command?: string; before?: unknown; after?: unknown; actor?: AuditActor },
  options: AuditLogOptions = {}
): Promise<AuditEntry> => {
  const now = options.now ?? (() => new Date());
  const logEntry: AuditEntry = {
    timestamp: now().toISOString(),
    actor: resolveActor(entry.actor ?? options.actor),
    command: resolveCommand(entry.command),
    before: typeof entry.before === "undefined" ? null : entry.before,
    after: typeof entry.after === "undefined" ? null : entry.after
  };
  const path = options.path ?? resolveAuditLogPath();
  await fs.mkdir(dirname(path), { recursive: true });
  await fs.appendFile(path, `${JSON.stringify(logEntry)}\n`, "utf-8");
  return logEntry;
};

const parseAuditEntry = (value: string): AuditEntry | null => {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!isRecord(parsed)) {
      return null;
    }
    const timestamp = typeof parsed.timestamp === "string" ? parsed.timestamp : "";
    const actor = normalizeActor(
      typeof parsed.actor === "string" ? parsed.actor : undefined
    );
    const command = typeof parsed.command === "string" ? parsed.command : "";
    if (!timestamp || !command) {
      return null;
    }
    return {
      timestamp,
      actor,
      command,
      before: "before" in parsed ? parsed.before : null,
      after: "after" in parsed ? parsed.after : null
    };
  } catch {
    return null;
  }
};

export const tailAuditEntries = async (
  limit = 20,
  options: { path?: string } = {}
): Promise<AuditEntry[]> => {
  const normalizedLimit = Number.isFinite(limit) ? Math.floor(limit) : 0;
  if (normalizedLimit <= 0) {
    return [];
  }
  const path = options.path ?? resolveAuditLogPath();
  try {
    const raw = await fs.readFile(path, "utf-8");
    const entries = raw
      .split(/\r?\n/)
      .map(parseAuditEntry)
      .filter((entry): entry is AuditEntry => Boolean(entry));
    return entries.slice(-normalizedLimit);
  } catch (error) {
    if (isErrnoException(error) && error.code === "ENOENT") {
      return [];
    }
    throw new Error(
      `Failed to read audit log at ${path}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
};
