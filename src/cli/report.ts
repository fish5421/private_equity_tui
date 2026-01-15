import { Command } from "commander";
import {
  generateMemoMarkdown,
  resolveMemoOutputPath,
  writeMemoFile
} from "../services/report/memo.js";

type ReportMemoOptions = {
  format?: string;
  out?: string;
};

const normalizeFormat = (value: string | undefined): string => value?.trim().toLowerCase() ?? "md";

export const registerReportCommands = (program: Command): void => {
  const report = program.command("report").description("Generate reports");

  report
    .command("memo")
    .description("Generate an investment memo")
    .argument("<id>", "Listing ID")
    .requiredOption("--format <format>", "Output format (md)")
    .option("--out <path>", "Output file path")
    .action(async (id: string, options: ReportMemoOptions) => {
      try {
        const format = normalizeFormat(options.format);
        if (format !== "md") {
          throw new Error(`Unsupported memo format: ${options.format ?? "unknown"}`);
        }

        const memo = await generateMemoMarkdown(id);
        if (!memo) {
          console.error(`Listing not found: ${id}`);
          process.exitCode = 2;
          return;
        }

        const outputPath = resolveMemoOutputPath(id, options.out);
        await writeMemoFile(outputPath, memo.markdown);
        process.stdout.write(`Memo written to ${outputPath}\n`);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });
};
