import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { Command } from "commander";
import { getConfigValue, setConfigValue } from "../services/config/store.js";
import { formatOutput, resolveOutputMode, type CliOutputOptions } from "./output.js";
import { registerAnalysisCommands } from "./analysis.js";
import { registerAuditCommands } from "./audit.js";
import { registerListingsCommands } from "./listings.js";
import { registerPrefsCommands } from "./prefs.js";
import { registerPipelineCommands } from "./pipeline.js";
import { registerReportCommands } from "./report.js";
import { runTui } from "../tui/index.js";
import { recordAuditEntry } from "../services/audit.js";

type PackageJson = {
  name?: string;
  version?: string;
};

const readPackageJson = (): PackageJson => {
  try {
    const raw = readFileSync(new URL("../../package.json", import.meta.url), "utf-8");
    return JSON.parse(raw) as PackageJson;
  } catch {
    return {};
  }
};

const formatConfigText = (value: unknown): string => {
  if (typeof value === "string") {
    return value;
  }
  const serialized = JSON.stringify(value, null, 2);
  return typeof serialized === "string" ? serialized : "";
};

const formatConfigInline = (value: unknown): string => {
  if (typeof value === "string") {
    return value;
  }
  const serialized = JSON.stringify(value);
  return typeof serialized === "string" ? serialized : "";
};

const createProgram = (): Command => {
  const pkg = readPackageJson();
  const program = new Command();

  program
    .name("pe")
    .description("Private equity CLI and TUI tooling")
    .version(pkg.version ?? "0.0.0")
    .option("--json", "output JSON only")
    .option("--output <mode>", "output mode (text|table|json)");

  registerListingsCommands(program);
  registerPrefsCommands(program);
  registerAnalysisCommands(program);
  registerPipelineCommands(program);
  registerReportCommands(program);
  registerAuditCommands(program);
  const configCommand = program.command("config").description("Manage CLI configuration");
  configCommand
    .command("set")
    .description("Set a configuration value")
    .argument("<key>", "Config key in dot notation")
    .argument("<value>", "Value to store")
    .action(async (key: string, value: string) => {
      try {
        const before = await getConfigValue(key);
        await setConfigValue(key, value);
        const after = await getConfigValue(key);
        await recordAuditEntry({
          before: { key, value: before ?? null },
          after: { key, value: after ?? null }
        });
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });
  configCommand
    .command("get")
    .description("Get a configuration value")
    .argument("<key>", "Config key in dot notation")
    .action(async (key: string, _options: unknown, command: Command) => {
      try {
        const value = await getConfigValue(key);
        if (typeof value === "undefined") {
          console.error(`Config key not found: ${key}`);
          process.exitCode = 1;
          return;
        }

        const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
        const output = formatOutput({ key, value }, outputMode, {
          json: (data) => ({ key: data.key, value: data.value }),
          text: (data) => formatConfigText(data.value),
          table: {
            columns: [
              { key: "key", header: "Key" },
              { key: "value", header: "Value", format: formatConfigInline },
            ],
          },
        });

        process.stdout.write(`${output}\n`);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });
  program
    .command("tui")
    .description("Launch the interactive TUI")
    .action(async () => {
      try {
        await runTui();
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });
  program.command("agent").description("Run the agent orchestrator");

  program.showHelpAfterError();

  return program;
};

export const runCli = async (argv = process.argv): Promise<void> => {
  const program = createProgram();
  await program.parseAsync(argv);
};

const isMain = (): boolean => {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return resolve(entry) === resolve(fileURLToPath(import.meta.url));
};

if (isMain()) {
  void runCli();
}
