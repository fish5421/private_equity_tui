import { Command } from "commander";
import { formatOutput, resolveOutputMode, type CliOutputOptions } from "./output.js";
import { tailAuditEntries, type AuditEntry } from "../services/audit.js";

type TailOptions = {
  limit?: string;
};

const parseLimit = (value?: string): number => {
  if (!value) {
    return 20;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error("Limit must be a positive number.");
  }
  return Math.floor(parsed);
};

const formatAuditText = (entries: AuditEntry[]): string => {
  if (entries.length === 0) {
    return "No audit entries found.";
  }
  return entries
    .map((entry) => {
      const before = entry.before ? JSON.stringify(entry.before) : "null";
      const after = entry.after ? JSON.stringify(entry.after) : "null";
      return `[${entry.timestamp}] (${entry.actor}) ${entry.command}\n  before: ${before}\n  after: ${after}`;
    })
    .join("\n");
};

const tableFormat = {
  columns: [
    { key: "timestamp", header: "Timestamp" },
    { key: "actor", header: "Actor" },
    { key: "command", header: "Command" }
  ]
} satisfies { columns: Array<{ key: keyof AuditEntry; header: string }> };

export const registerAuditCommands = (program: Command): void => {
  const audit = program.command("audit").description("Audit log commands");

  audit
    .command("tail")
    .description("Show recent audit entries")
    .option("--limit <number>", "Number of entries to show", "20")
    .action(async (options: TailOptions, command: Command) => {
      try {
        const limit = parseLimit(options.limit);
        const entries = await tailAuditEntries(limit);

        const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
        const output = formatOutput(entries, outputMode, {
          json: (data) => data,
          text: formatAuditText,
          table: tableFormat
        });

        process.stdout.write(`${output}\n`);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });
};
