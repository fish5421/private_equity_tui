import { Command } from "commander";
import { formatOutput, resolveOutputMode, type CliOutputOptions, type OutputMode } from "./output.js";
import { recordAuditEntry } from "../services/audit.js";
import {
  CHECKLIST_TEMPLATES,
  CHECKLIST_STATUSES,
  PipelineService,
  PIPELINE_STAGES,
  parseChecklistTemplate,
  parsePipelineStage,
  type ChecklistEntry,
  type ChecklistTemplate,
  type ChecklistStatus,
  type PipelineEntry,
  type PipelineStage
} from "../services/pipeline.js";

type SetStageOptions = {
  stage?: string;
};

type ListOptions = {
  stage?: string;
};

type ChecklistInitOptions = {
  template?: string;
};

type ChecklistCompleteOptions = {
  task?: string;
};

const parseStageOption = (value: string | undefined): PipelineStage | undefined => {
  if (typeof value === "undefined") {
    return undefined;
  }
  return parsePipelineStage(value);
};

const parseTemplateOption = (value: string | undefined): ChecklistTemplate | undefined => {
  if (typeof value === "undefined") {
    return undefined;
  }
  return parseChecklistTemplate(value);
};

const formatEntryText = (entry: PipelineEntry): string =>
  `Set ${entry.id} to ${entry.stage}. Updated at ${entry.lastUpdated}.`;

const formatListText = (entries: PipelineEntry[], stage?: PipelineStage): string => {
  if (entries.length === 0) {
    return stage ? `No listings in ${stage} stage.` : "No pipeline entries yet.";
  }
  return entries.map((entry) => `${entry.id} | ${entry.stage} | ${entry.lastUpdated}`).join("\n");
};

const tableFormat = {
  columns: [
    { key: "id", header: "ID" },
    { key: "stage", header: "Stage" },
    { key: "lastUpdated", header: "Last Updated" }
  ]
} satisfies { columns: Array<{ key: keyof PipelineEntry; header: string }> };

type ChecklistTaskRow = {
  task: string;
  status: string;
};

type PipelineSummary = {
  id: string;
  stage: PipelineStage;
  lastUpdated: string;
};

type ChecklistSummary = {
  id: string;
  template: string;
  lastUpdated: string;
  counts: Record<ChecklistStatus, number>;
};

const checklistTableFormat = {
  columns: [
    { key: "task", header: "Task" },
    { key: "status", header: "Status" }
  ]
} satisfies { columns: Array<{ key: keyof ChecklistTaskRow; header: string }> };

const summarizePipelineEntry = (entry: PipelineEntry | null): PipelineSummary | null =>
  entry
    ? {
        id: entry.id,
        stage: entry.stage,
        lastUpdated: entry.lastUpdated
      }
    : null;

const countChecklistStatuses = (tasks: ChecklistEntry["tasks"]): Record<ChecklistStatus, number> =>
  tasks.reduce<Record<ChecklistStatus, number>>(
    (acc, task) => {
      acc[task.status] += 1;
      return acc;
    },
    CHECKLIST_STATUSES.reduce<Record<ChecklistStatus, number>>((acc, status) => {
      acc[status] = 0;
      return acc;
    }, {} as Record<ChecklistStatus, number>)
  );

const summarizeChecklist = (entry: ChecklistEntry | null): ChecklistSummary | null => {
  if (!entry) {
    return null;
  }
  return {
    id: entry.id,
    template: entry.template,
    lastUpdated: entry.lastUpdated,
    counts: countChecklistStatuses(entry.tasks)
  };
};

const formatChecklistText = (entry: ChecklistEntry): string => {
  const lines = [
    `Checklist for ${entry.id} (${entry.template})`,
    `Updated: ${entry.lastUpdated}`,
    ...entry.tasks.map((task) => `[${task.status}] ${task.title}`)
  ];

  return lines.join("\n");
};

const toChecklistRows = (entry: ChecklistEntry): ChecklistTaskRow[] =>
  entry.tasks.map((task) => ({ task: task.title, status: task.status }));

const renderChecklistOutput = (entry: ChecklistEntry, outputMode: OutputMode): string => {
  if (outputMode === "json") {
    return formatOutput(entry, outputMode, {
      json: (data) => data
    });
  }

  if (outputMode === "table") {
    return formatOutput(toChecklistRows(entry), outputMode, {
      table: checklistTableFormat
    });
  }

  return formatChecklistText(entry);
};

export const registerPipelineCommands = (program: Command): void => {
  const pipeline = program.command("pipeline").description("Track pipeline stages");

  pipeline
    .command("set-stage")
    .description("Set the pipeline stage for a listing")
    .argument("<id>", "Listing ID")
    .requiredOption("--stage <stage>", `Stage (${PIPELINE_STAGES.join(", ")})`)
    .action(async (id: string, options: SetStageOptions, command: Command) => {
      try {
        const stage = parseStageOption(options.stage);
        if (!stage) {
          throw new Error("Stage is required.");
        }

        const service = new PipelineService();
        const before = await service.getEntry(id);
        const entry = await service.setStage(id, stage);
        await recordAuditEntry({
          before: summarizePipelineEntry(before),
          after: summarizePipelineEntry(entry)
        });

        const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
        const output = formatOutput(entry, outputMode, {
          json: (data) => data,
          text: formatEntryText,
          table: tableFormat
        });

        process.stdout.write(`${output}\n`);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });

  pipeline
    .command("list")
    .description("List pipeline entries")
    .option("--stage <stage>", "Filter by pipeline stage")
    .action(async (options: ListOptions, command: Command) => {
      try {
        const stage = parseStageOption(options.stage);
        const service = new PipelineService();
        const entries = await service.list({ stage });

        const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
        const output = formatOutput(entries, outputMode, {
          json: (data) => data,
          text: (data) => formatListText(data, stage),
          table: tableFormat
        });

        process.stdout.write(`${output}\n`);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });

  const checklist = pipeline.command("checklist").description("Manage diligence checklists");
  const templateOptions = Object.keys(CHECKLIST_TEMPLATES).join(", ");

  checklist
    .command("init")
    .description("Initialize a checklist from a template")
    .argument("<id>", "Listing ID")
    .requiredOption("--template <template>", `Template (${templateOptions})`)
    .action(async (id: string, options: ChecklistInitOptions, command: Command) => {
      try {
        const template = parseTemplateOption(options.template);
        if (!template) {
          throw new Error("Template is required.");
        }

        const service = new PipelineService();
        const before = await service.getChecklist(id);
        const entry = await service.initChecklist(id, template);
        await recordAuditEntry({
          before: summarizeChecklist(before),
          after: summarizeChecklist(entry)
        });

        const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
        const output = renderChecklistOutput(entry, outputMode);

        process.stdout.write(`${output}\n`);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });

  checklist
    .command("status")
    .description("Show checklist status for a listing")
    .argument("<id>", "Listing ID")
    .action(async (id: string, _options: unknown, command: Command) => {
      try {
        const service = new PipelineService();
        const entry = await service.getChecklist(id);

        if (!entry) {
          console.error(`Checklist not found for ${id}`);
          process.exitCode = 2;
          return;
        }

        const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
        const output = renderChecklistOutput(entry, outputMode);

        process.stdout.write(`${output}\n`);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });

  checklist
    .command("complete")
    .description("Mark a checklist task as done")
    .argument("<id>", "Listing ID")
    .requiredOption("--task <task>", "Task title to mark complete")
    .action(async (id: string, options: ChecklistCompleteOptions, command: Command) => {
      try {
        const task = options.task?.trim();
        if (!task) {
          throw new Error("Task title is required.");
        }

        const service = new PipelineService();
        const before = await service.getChecklist(id);
        const entry = await service.setChecklistTaskStatus(id, task, "done");
        await recordAuditEntry({
          before: summarizeChecklist(before),
          after: summarizeChecklist(entry)
        });

        const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
        const output = renderChecklistOutput(entry, outputMode);

        process.stdout.write(`${output}\n`);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });
};
