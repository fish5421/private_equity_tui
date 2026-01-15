import { Command } from "commander";
import { formatOutput, resolveOutputMode, type CliOutputOptions } from "./output.js";
import {
  PipelineService,
  PIPELINE_STAGES,
  parsePipelineStage,
  type PipelineEntry,
  type PipelineStage
} from "../services/pipeline.js";

type SetStageOptions = {
  stage?: string;
};

type ListOptions = {
  stage?: string;
};

const parseStageOption = (value: string | undefined): PipelineStage | undefined => {
  if (typeof value === "undefined") {
    return undefined;
  }
  return parsePipelineStage(value);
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
        const entry = await service.setStage(id, stage);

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
};
