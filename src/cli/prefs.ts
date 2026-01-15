import { Command } from "commander";
import { recordAuditEntry } from "../services/audit.js";
import { UserPreferencesService } from "../services/dynamodb/preferences.js";
import { getListingById, type ListingDetail } from "../services/dynamodb/queries.js";
import { formatOutput, resolveOutputMode, type CliOutputOptions } from "./output.js";

type ShortlistStatus = {
  id: string;
  isShortlisted: boolean;
};

type DismissStatus = {
  id: string;
  isDismissed: boolean;
};

type NotesStatus = {
  id: string;
  userNotes: string;
};

type TagsStatus = {
  id: string;
  userTags: string[];
};

type PreferencesSummary = {
  id: string;
  isShortlisted: boolean;
  isDismissed: boolean;
  userNotes: string | null;
  userTags: string[];
};

type NoteCommandOptions = {
  text?: string;
};

type TagCommandOptions = {
  add?: string;
  remove?: string;
};

const formatShortlistValue = (value: unknown): string => (value === true ? "Yes" : "No");
const formatDismissedValue = (value: unknown): string => (value === true ? "Yes" : "No");
const formatNotesValue = (value: unknown): string => {
  if (typeof value !== "string") {
    return "None";
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : "None";
};
const formatTagsValue = (value: unknown): string => {
  if (!Array.isArray(value)) {
    return "None";
  }
  return value.length > 0 ? value.join(", ") : "None";
};

const formatShortlistText = (data: ShortlistStatus): string =>
  data.isShortlisted ? `Shortlisted ${data.id}.` : `Removed ${data.id} from shortlist.`;

const formatDismissedText = (data: DismissStatus): string =>
  data.isDismissed
    ? `Dismissed ${data.id} and cleared shortlist.`
    : `Restored ${data.id} from dismissed.`;

const formatNotesText = (data: NotesStatus): string =>
  `Saved notes for ${data.id}: ${formatNotesValue(data.userNotes)}`;

const formatTagsText = (data: TagsStatus): string =>
  `Updated tags for ${data.id}: ${formatTagsValue(data.userTags)}`;

const summarizeListingPreferences = (listing: ListingDetail | null): PreferencesSummary | null => {
  if (!listing) {
    return null;
  }
  return {
    id: listing.id,
    isShortlisted: listing.isShortlisted,
    isDismissed: listing.isDismissed,
    userNotes: listing.userNotes ?? null,
    userTags: listing.userTags ?? []
  };
};

const runShortlist = async (
  id: string,
  isShortlisted: boolean,
  command: Command
): Promise<void> => {
  const preferences = new UserPreferencesService();
  const before = await getListingById(id);
  if (isShortlisted) {
    await preferences.addToShortlist(id);
  } else {
    await preferences.removeFromShortlist(id);
  }
  const after = await getListingById(id);
  await recordAuditEntry({
    before: summarizeListingPreferences(before),
    after: summarizeListingPreferences(after)
  });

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

const runNote = async (id: string, text: string, command: Command): Promise<void> => {
  const preferences = new UserPreferencesService();
  const normalizedText = text.trim();
  if (!normalizedText) {
    throw new Error("Note text is required.");
  }

  const before = await getListingById(id);
  const savedNotes = await preferences.setNotes(id, normalizedText);
  const after = await getListingById(id);
  await recordAuditEntry({
    before: summarizeListingPreferences(before),
    after: summarizeListingPreferences(after)
  });
  const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
  const payload: NotesStatus = { id, userNotes: savedNotes };
  const output = formatOutput(payload, outputMode, {
    json: (data) => data,
    text: formatNotesText,
    table: {
      columns: [
        { key: "id", header: "ID" },
        { key: "userNotes", header: "Notes", format: (value) => formatNotesValue(value) }
      ]
    }
  });

  process.stdout.write(`${output}\n`);
};

const runTag = async (id: string, options: TagCommandOptions, command: Command): Promise<void> => {
  const { add, remove } = options;
  if ((add && remove) || (!add && !remove)) {
    throw new Error("Specify either --add or --remove.");
  }
  const tag = (add ?? remove ?? "").trim();
  if (!tag) {
    throw new Error("Tag is required.");
  }

  const preferences = new UserPreferencesService();
  const before = await getListingById(id);
  const userTags = add
    ? await preferences.addTag(id, tag)
    : await preferences.removeTag(id, tag);
  const after = await getListingById(id);
  await recordAuditEntry({
    before: summarizeListingPreferences(before),
    after: summarizeListingPreferences(after)
  });

  const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
  const payload: TagsStatus = { id, userTags };
  const output = formatOutput(payload, outputMode, {
    json: (data) => data,
    text: formatTagsText,
    table: {
      columns: [
        { key: "id", header: "ID" },
        { key: "userTags", header: "Tags", format: (value) => formatTagsValue(value) }
      ]
    }
  });

  process.stdout.write(`${output}\n`);
};

const runDismiss = async (
  id: string,
  isDismissed: boolean,
  command: Command
): Promise<void> => {
  const preferences = new UserPreferencesService();
  const before = await getListingById(id);
  if (isDismissed) {
    await preferences.dismissListing(id);
  } else {
    await preferences.undismissListing(id);
  }
  const after = await getListingById(id);
  await recordAuditEntry({
    before: summarizeListingPreferences(before),
    after: summarizeListingPreferences(after)
  });

  const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
  const payload: DismissStatus = { id, isDismissed };
  const output = formatOutput(payload, outputMode, {
    json: (data) => data,
    text: formatDismissedText,
    table: {
      columns: [
        { key: "id", header: "ID" },
        {
          key: "isDismissed",
          header: "Dismissed",
          format: (value) => formatDismissedValue(value)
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

  prefs
    .command("dismiss")
    .description("Dismiss a listing")
    .argument("<id>", "Listing ID")
    .action(async (id: string, _options: unknown, command: Command) => {
      try {
        await runDismiss(id, true, command);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });

  prefs
    .command("undismiss")
    .description("Restore a dismissed listing")
    .argument("<id>", "Listing ID")
    .action(async (id: string, _options: unknown, command: Command) => {
      try {
        await runDismiss(id, false, command);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });

  prefs
    .command("note")
    .description("Add or update notes for a listing")
    .argument("<id>", "Listing ID")
    .requiredOption("--text <text>", "Note text")
    .action(async (id: string, options: NoteCommandOptions, command: Command) => {
      try {
        if (!options.text) {
          throw new Error("Note text is required.");
        }
        await runNote(id, options.text, command);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });

  prefs
    .command("tag")
    .description("Add or remove a tag for a listing")
    .argument("<id>", "Listing ID")
    .option("--add <tag>", "Add a tag")
    .option("--remove <tag>", "Remove a tag")
    .action(async (id: string, options: TagCommandOptions, command: Command) => {
      try {
        await runTag(id, options, command);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });
};
