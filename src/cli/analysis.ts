import { Command } from "commander";
import { formatOutput, resolveOutputMode, type CliOutputOptions } from "./output.js";
import { runScenarioAnalysis, type ScenarioResult } from "../services/analysis.js";

type AnalysisRunOptions = {
  leverage?: string;
  hold?: string;
  exitMultipleDelta?: string;
};

const parseRequiredNumber = (value: unknown, label: string): number => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`${label} must be a number.`);
  }
  return parsed;
};

const formatPercent = (value: unknown): string => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "";
  }
  return `${(value * 100).toFixed(1)}%`;
};

const formatMetric = (value: unknown): string => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "";
  }
  return value.toFixed(2);
};

const formatPayback = (value: unknown): string => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "";
  }
  return value.toFixed(2);
};

const formatScenarioText = (data: ScenarioResult): string => {
  const lines = [
    `Scenario for ${data.id}`,
    `IRR: ${formatPercent(data.irr)}`,
    `MOIC: ${formatMetric(data.moic)}`,
    `DSCR: ${formatMetric(data.dscr)}`,
    `Cash on Cash: ${formatPercent(data.cashOnCashReturn)}`,
    `Payback: ${formatPayback(data.paybackPeriod)} yrs`
  ];

  return lines.join("\n");
};

export const registerAnalysisCommands = (program: Command): void => {
  const analysis = program.command("analysis").description("Run scenario analysis");

  analysis
    .command("run")
    .description("Run a scenario analysis for a listing")
    .argument("<id>", "Listing ID")
    .requiredOption("--leverage <number>", "Debt leverage ratio (0-1)")
    .requiredOption("--hold <years>", "Hold period in years")
    .requiredOption("--exit-multiple-delta <number>", "Exit multiple delta")
    .action(async (id: string, options: AnalysisRunOptions, command: Command) => {
      try {
        const leverage = parseRequiredNumber(options.leverage, "leverage");
        if (leverage < 0 || leverage > 1) {
          throw new Error("leverage must be between 0 and 1.");
        }

        const hold = parseRequiredNumber(options.hold, "hold");
        if (hold <= 0) {
          throw new Error("hold must be greater than 0.");
        }

        const exitMultipleDelta = parseRequiredNumber(
          options.exitMultipleDelta,
          "exit-multiple-delta"
        );

        const result = await runScenarioAnalysis(id, {
          leverage,
          holdPeriodYears: hold,
          exitMultipleDelta
        });

        if (!result) {
          console.error(`Listing not found: ${id}`);
          process.exitCode = 2;
          return;
        }

        const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
        const output = formatOutput(result, outputMode, {
          json: (data) => ({
            irr: data.irr,
            moic: data.moic,
            dscr: data.dscr,
            cashOnCashReturn: data.cashOnCashReturn,
            paybackPeriod: data.paybackPeriod
          }),
          text: formatScenarioText,
          table: {
            columns: [
              { key: "id", header: "ID" },
              { key: "irr", header: "IRR", align: "right", format: formatPercent },
              { key: "moic", header: "MOIC", align: "right", format: formatMetric },
              { key: "dscr", header: "DSCR", align: "right", format: formatMetric },
              {
                key: "cashOnCashReturn",
                header: "CoC",
                align: "right",
                format: formatPercent
              },
              { key: "paybackPeriod", header: "Payback", align: "right", format: formatPayback }
            ]
          }
        });

        process.stdout.write(`${output}\n`);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });
};
