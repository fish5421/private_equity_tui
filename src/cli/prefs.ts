import { Command } from "commander";
import { UserPreferencesService } from "../services/dynamodb/preferences.js";
import { formatOutput, resolveOutputMode, type CliOutputOptions } from "./output.js";

type ShortlistStatus = {
  id: string;
  isShortlisted: boolean;
};

const formatShortlistValue = (value: unknown): string => (value === true ? "Yes" : "No");

const formatShortlistText = (data: ShortlistStatus): string =>
  data.isShortlisted ? `Shortlisted ${data.id}.` : `Removed ${data.id} from shortlist.`;

const runShortlist = async (
  id: string,
  isShortlisted: boolean,
  command: Command
): Promise<void> => {
  const preferences = new UserPreferencesService();
  if (isShortlisted) {
    await preferences.addToShortlist(id);
  } else {
    await preferences.removeFromShortlist(id);
  }

  const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
  const payload: ShortlistStatus = { id, isShortlisted };
  const output = formatOutput(payload, outputMode, {
    json: (data) => data,
    text: formatShortlistText,
    table: {
      columns: [
        { key: "id", header: "ID" },
        {
          key: "isShortlisted",
          header: "Shortlisted",
          format: (value) => formatShortlistValue(value)
        }
      ]
    }
  });

  process.stdout.write(`${output}\n`);
};

export const registerPrefsCommands = (program: Command): void => {
  const prefs = program.command("prefs").description("Manage listing preferences");

  prefs
    .command("shortlist")
    .description("Shortlist a listing")
    .argument("<id>", "Listing ID")
    .action(async (id: string, _options: unknown, command: Command) => {
      try {
        await runShortlist(id, true, command);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });

  prefs
    .command("unshortlist")
    .description("Remove a listing from the shortlist")
    .argument("<id>", "Listing ID")
    .action(async (id: string, _options: unknown, command: Command) => {
      try {
        await runShortlist(id, false, command);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });
};
