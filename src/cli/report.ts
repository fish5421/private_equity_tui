import { Command } from "commander";
import {
  generateShortlistCsv,
  resolveExportOutputPath,
  writeExportFile
} from "../services/report/export.js";
import {
  generateMemoMarkdown,
  resolveMemoOutputPath,
  writeMemoFile
} from "../services/report/memo.js";

type ReportMemoOptions = {
  format?: string;
  out?: string;
};

type ReportExportOptions = {
  format?: string;
  out?: string;
  shortlist?: boolean;
};

const normalizeMemoFormat = (value: string | undefined): string => value?.trim().toLowerCase() ?? "md";
const normalizeExportFormat = (value: string | undefined): string =>
  value?.trim().toLowerCase() ?? "csv";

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
        const format = normalizeMemoFormat(options.format);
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

  report
    .command("export")
    .description("Export listings to CSV")
    .option("--shortlist", "Export shortlisted listings")
    .requiredOption("--format <format>", "Output format (csv)")
    .option("--out <path>", "Output file path")
    .action(async (options: ReportExportOptions) => {
      try {
        if (!options.shortlist) {
          throw new Error("Export target required. Use --shortlist.");
        }

        const format = normalizeExportFormat(options.format);
        if (format !== "csv") {
          throw new Error(`Unsupported export format: ${options.format ?? "unknown"}`);
        }

        const exportDoc = await generateShortlistCsv();
        const outputPath = resolveExportOutputPath(options.out);
        await writeExportFile(outputPath, exportDoc.csv);

        process.stdout.write(
          `Exported ${exportDoc.listings.length} shortlisted listings to ${outputPath}\n`
        );
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });
};
