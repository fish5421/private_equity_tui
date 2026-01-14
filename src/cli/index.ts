import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { Command } from "commander";
import { getConfigValue, setConfigValue } from "../services/config/store.js";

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

const createProgram = (): Command => {
  const pkg = readPackageJson();
  const program = new Command();

  program
    .name("pe")
    .description("Private equity CLI and TUI tooling")
    .version(pkg.version ?? "0.0.0");

  program.command("listings").description("Search and inspect listings");
  const configCommand = program.command("config").description("Manage CLI configuration");
  configCommand
    .command("set")
    .description("Set a configuration value")
    .argument("<key>", "Config key in dot notation")
    .argument("<value>", "Value to store")
    .action(async (key: string, value: string) => {
      await setConfigValue(key, value);
    });
  configCommand
    .command("get")
    .description("Get a configuration value")
    .argument("<key>", "Config key in dot notation")
    .action(async (key: string) => {
      const value = await getConfigValue(key);
      if (typeof value === "undefined") {
        console.error(`Config key not found: ${key}`);
        process.exitCode = 1;
        return;
      }
      console.log(typeof value === "string" ? value : JSON.stringify(value));
    });
  program.command("prefs").description("Manage listing preferences");
  program.command("analysis").description("Run scenario analysis");
  program.command("pipeline").description("Track pipeline stages");
  program.command("report").description("Generate reports");
  program.command("tui").description("Launch the interactive TUI");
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
