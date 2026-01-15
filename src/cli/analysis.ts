import { Command } from "commander";
import {
  formatOutput,
  resolveOutputMode,
  type CliOutputOptions,
  type OutputMode
} from "./output.js";
import {
  runScenarioAnalysis,
  type ScenarioMetrics,
  type ScenarioParams,
  type ScenarioResult
} from "../services/analysis.js";
import { recordAuditEntry } from "../services/audit.js";
import { UserPreferencesService, type SavedAnalysis } from "../services/dynamodb/preferences.js";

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

const parseScenarioParams = (options: AnalysisRunOptions): ScenarioParams => {
  const leverage = parseRequiredNumber(options.leverage, "leverage");
  if (leverage < 0 || leverage > 1) {
    throw new Error("leverage must be between 0 and 1.");
  }

  const holdPeriodYears = parseRequiredNumber(options.hold, "hold");
  if (holdPeriodYears <= 0) {
    throw new Error("hold must be greater than 0.");
  }

  const exitMultipleDelta = parseRequiredNumber(options.exitMultipleDelta, "exit-multiple-delta");

  return {
    leverage,
    holdPeriodYears,
    exitMultipleDelta
  };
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

const formatSavedAnalysisText = (data: SavedAnalysis): string => {
  const lines = [
    `Analysis for ${data.id}`,
    `Saved: ${data.savedAt}`,
    `Leverage: ${formatPercent(data.params.leverage)}`,
    `Hold: ${formatMetric(data.params.holdPeriodYears)} yrs`,
    `Exit Multiple Delta: ${formatMetric(data.params.exitMultipleDelta)}`,
    `IRR: ${formatPercent(data.results.irr)}`,
    `MOIC: ${formatMetric(data.results.moic)}`,
    `DSCR: ${formatMetric(data.results.dscr)}`,
    `Cash on Cash: ${formatPercent(data.results.cashOnCashReturn)}`,
    `Payback: ${formatPayback(data.results.paybackPeriod)} yrs`
  ];

  return lines.join("\n");
};

const summarizeAnalysis = (analysis: SavedAnalysis | null): SavedAnalysis | null =>
  analysis
    ? {
        id: analysis.id,
        savedAt: analysis.savedAt,
        params: analysis.params,
        results: analysis.results
      }
    : null;

const renderSavedAnalysisOutput = (data: SavedAnalysis, outputMode: OutputMode): string =>
  formatOutput(data, outputMode, {
    json: (payload) => ({
      id: payload.id,
      savedAt: payload.savedAt,
      params: payload.params,
      results: payload.results
    }),
    text: formatSavedAnalysisText,
    table: {
      columns: [
        { key: "id", header: "ID" },
        { key: "savedAt", header: "Saved At" },
        {
          key: "leverage",
          header: "Leverage",
          align: "right",
          format: (_value, row) => formatPercent(row.params.leverage)
        },
        {
          key: "holdPeriodYears",
          header: "Hold",
          align: "right",
          format: (_value, row) => formatMetric(row.params.holdPeriodYears)
        },
        {
          key: "exitMultipleDelta",
          header: "Exit Δ",
          align: "right",
          format: (_value, row) => formatMetric(row.params.exitMultipleDelta)
        },
        {
          key: "irr",
          header: "IRR",
          align: "right",
          format: (_value, row) => formatPercent(row.results.irr)
        },
        {
          key: "moic",
          header: "MOIC",
          align: "right",
          format: (_value, row) => formatMetric(row.results.moic)
        },
        {
          key: "dscr",
          header: "DSCR",
          align: "right",
          format: (_value, row) => formatMetric(row.results.dscr)
        },
        {
          key: "cashOnCashReturn",
          header: "CoC",
          align: "right",
          format: (_value, row) => formatPercent(row.results.cashOnCashReturn)
        },
        {
          key: "paybackPeriod",
          header: "Payback",
          align: "right",
          format: (_value, row) => formatPayback(row.results.paybackPeriod)
        }
      ]
    }
  });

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
        const params = parseScenarioParams(options);
        const result = await runScenarioAnalysis(id, params);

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

  analysis
    .command("save")
    .description("Save a scenario analysis for a listing")
    .argument("<id>", "Listing ID")
    .requiredOption("--leverage <number>", "Debt leverage ratio (0-1)")
    .requiredOption("--hold <years>", "Hold period in years")
    .requiredOption("--exit-multiple-delta <number>", "Exit multiple delta")
    .action(async (id: string, options: AnalysisRunOptions, command: Command) => {
      try {
        const params = parseScenarioParams(options);
        const result = await runScenarioAnalysis(id, params);

        if (!result) {
          console.error(`Listing not found: ${id}`);
          process.exitCode = 2;
          return;
        }

        const metrics: ScenarioMetrics = {
          irr: result.irr,
          moic: result.moic,
          dscr: result.dscr,
          cashOnCashReturn: result.cashOnCashReturn,
          paybackPeriod: result.paybackPeriod
        };

        const preferences = new UserPreferencesService();
        const before = await preferences.getAnalysisResults(id);
        const saved = await preferences.saveAnalysisResults(id, params, metrics);
        await recordAuditEntry({
          before: summarizeAnalysis(before),
          after: summarizeAnalysis(saved)
        });

        const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
        const output = renderSavedAnalysisOutput(saved, outputMode);

        process.stdout.write(`${output}\n`);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });

  analysis
    .command("get")
    .description("Get saved analysis results for a listing")
    .argument("<id>", "Listing ID")
    .action(async (id: string, _options: unknown, command: Command) => {
      try {
        const preferences = new UserPreferencesService();
        const saved = await preferences.getAnalysisResults(id);

        if (!saved) {
          console.error(`Saved analysis not found for ${id}`);
          process.exitCode = 2;
          return;
        }

        const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
        const output = renderSavedAnalysisOutput(saved, outputMode);

        process.stdout.write(`${output}\n`);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });
};
