import { Command } from "commander";
import type { CliOutputOptions } from "./output.js";
import { formatOutput, resolveOutputMode } from "./output.js";
import {
  listingsService,
  type ListingsSearchOptions,
  type ProcessedListing
} from "../services/listings.js";
import {
  getListingById,
  getListingsCount,
  type ListingDetail
} from "../services/dynamodb/queries.js";

type ListingsSearchCommandOptions = {
  type?: string[];
  minPrice?: string;
  maxPrice?: string;
  minProfit?: string;
  maxProfit?: string;
  minRevenue?: string;
  maxRevenue?: string;
  minCoc?: string;
  maxCoc?: string;
  minIrr?: string;
  maxIrr?: string;
  minDscr?: string;
  maxDscr?: string;
  minMoic?: string;
  maxMoic?: string;
  minDaysOnMarket?: string;
  maxDaysOnMarket?: string;
  verified?: boolean;
  recast?: boolean;
  locations?: string[];
  includeDismissed?: boolean;
  limit?: string;
};

type ListingsCountCommandOptions = {
  type?: string[];
  minPrice?: string;
  maxPrice?: string;
  minProfit?: string;
  maxProfit?: string;
  minRevenue?: string;
  maxRevenue?: string;
  verified?: boolean;
  recast?: boolean;
  locations?: string[];
};

const collectListValues = (value: string, previous: string[] | undefined): string[] => {
  const entries = value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return [...(previous ?? []), ...entries];
};

const parseOptionalNumber = (value: unknown, label: string): number | undefined => {
  if (typeof value === "undefined") {
    return undefined;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`${label} must be a number.`);
  }
  return parsed;
};

const parseOptionalInteger = (value: unknown, label: string): number | undefined => {
  if (typeof value === "undefined") {
    return undefined;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${label} must be a positive integer.`);
  }
  return parsed;
};

const normalizeListOption = (values?: string[]): string[] | undefined => {
  if (!values || values.length === 0) {
    return undefined;
  }
  const normalized = values.map((entry) => entry.trim()).filter(Boolean);
  return normalized.length > 0 ? normalized : undefined;
};

const formatCurrency = (value: unknown): string => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "";
  }
  return `$${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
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

const formatListingText = (listing: ProcessedListing): string => {
  const metrics = [
    `Asking: ${formatCurrency(listing.askingPrice)}`,
    `Profit: ${formatCurrency(listing.annualProfit)}`,
    `Revenue: ${formatCurrency(listing.annualRevenue)}`
  ].join(" | ");
  const derived = [
    `CoC: ${formatPercent(listing.cashOnCashReturn)}`,
    `IRR(5y): ${formatPercent(listing.irr5yrUnlevered)}`,
    `MOIC: ${formatMetric(listing.moic)}`,
    `DSCR: ${formatMetric(listing.dscr)}`,
    `Days: ${listing.daysOnMarket}`
  ].join(" | ");

  return [`${listing.id}: ${listing.title} (${listing.type})`, metrics, derived].join("\n");
};

const formatPreferenceValue = (value: string | null | undefined): string => {
  if (typeof value !== "string") {
    return "None";
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : "None";
};

const formatPreferenceTags = (tags: string[]): string =>
  tags.length > 0 ? tags.join(", ") : "None";

const formatListingDetailText = (listing: ListingDetail): string => {
  const preferences = [
    `Shortlisted: ${listing.isShortlisted ? "Yes" : "No"}`,
    `Dismissed: ${listing.isDismissed ? "Yes" : "No"}`,
    `Notes: ${formatPreferenceValue(listing.userNotes)}`,
    `Tags: ${formatPreferenceTags(listing.userTags)}`
  ].join("\n");

  return [formatListingText(listing), preferences].join("\n");
};

const formatSearchText = (data: ProcessedListing[]): string => {
  if (data.length === 0) {
    return "No listings found.";
  }
  return data.map(formatListingText).join("\n\n");
};

const formatCountText = (data: { count: number }): string => `Count: ${data.count}`;

const buildSearchOptions = (options: ListingsSearchCommandOptions): ListingsSearchOptions => ({
  types: normalizeListOption(options.type),
  minPrice: parseOptionalNumber(options.minPrice, "min-price"),
  maxPrice: parseOptionalNumber(options.maxPrice, "max-price"),
  minProfit: parseOptionalNumber(options.minProfit, "min-profit"),
  maxProfit: parseOptionalNumber(options.maxProfit, "max-profit"),
  minRevenue: parseOptionalNumber(options.minRevenue, "min-revenue"),
  maxRevenue: parseOptionalNumber(options.maxRevenue, "max-revenue"),
  minCoc: parseOptionalNumber(options.minCoc, "min-coc"),
  maxCoc: parseOptionalNumber(options.maxCoc, "max-coc"),
  minIrr: parseOptionalNumber(options.minIrr, "min-irr"),
  maxIrr: parseOptionalNumber(options.maxIrr, "max-irr"),
  minDscr: parseOptionalNumber(options.minDscr, "min-dscr"),
  maxDscr: parseOptionalNumber(options.maxDscr, "max-dscr"),
  minMoic: parseOptionalNumber(options.minMoic, "min-moic"),
  maxMoic: parseOptionalNumber(options.maxMoic, "max-moic"),
  minDaysOnMarket: parseOptionalNumber(options.minDaysOnMarket, "min-days-on-market"),
  maxDaysOnMarket: parseOptionalNumber(options.maxDaysOnMarket, "max-days-on-market"),
  verified: options.verified,
  recast: options.recast,
  locations: normalizeListOption(options.locations),
  includeDismissed: options.includeDismissed,
  limit: parseOptionalInteger(options.limit, "limit")
});

const buildCountOptions = (options: ListingsCountCommandOptions) => ({
  types: normalizeListOption(options.type),
  minPrice: parseOptionalNumber(options.minPrice, "min-price"),
  maxPrice: parseOptionalNumber(options.maxPrice, "max-price"),
  minProfit: parseOptionalNumber(options.minProfit, "min-profit"),
  maxProfit: parseOptionalNumber(options.maxProfit, "max-profit"),
  minRevenue: parseOptionalNumber(options.minRevenue, "min-revenue"),
  maxRevenue: parseOptionalNumber(options.maxRevenue, "max-revenue"),
  verified: options.verified,
  recast: options.recast,
  locations: normalizeListOption(options.locations)
});

export const registerListingsCommands = (program: Command) => {
  const listings = program.command("listings").description("Search and inspect listings");

  listings
    .command("show")
    .description("Show a listing by ID")
    .argument("<id>", "Listing ID")
    .action(async (id: string, _options: unknown, command: Command) => {
      try {
        const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
        const listing = await getListingById(id);

        if (!listing) {
          console.error(`Listing not found: ${id}`);
          process.exitCode = 2;
          return;
        }

        const output = formatOutput(listing, outputMode, {
          json: (data) => data,
          text: formatListingDetailText,
          table: {
            columns: [
              { key: "id", header: "ID" },
              { key: "title", header: "Title" },
              { key: "type", header: "Type" },
              { key: "askingPrice", header: "Asking", align: "right", format: formatCurrency },
              { key: "annualProfit", header: "Profit", align: "right", format: formatCurrency },
              {
                key: "cashOnCashReturn",
                header: "CoC",
                align: "right",
                format: formatPercent
              },
              {
                key: "irr5yrUnlevered",
                header: "IRR",
                align: "right",
                format: formatPercent
              },
              { key: "moic", header: "MOIC", align: "right", format: formatMetric },
              { key: "dscr", header: "DSCR", align: "right", format: formatMetric },
              { key: "daysOnMarket", header: "Days", align: "right" },
              {
                key: "isShortlisted",
                header: "Shortlisted",
                format: (value) => (value === true ? "Yes" : "No")
              },
              {
                key: "isDismissed",
                header: "Dismissed",
                format: (value) => (value === true ? "Yes" : "No")
              },
              {
                key: "userTags",
                header: "Tags",
                format: (value) => (Array.isArray(value) ? value.join(", ") : "")
              }
            ]
          }
        });

        process.stdout.write(`${output}\n`);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });

  listings
    .command("count")
    .description("Count listings that match filters")
    .option("--type <type>", "Filter by listing type", collectListValues)
    .option("--min-price <number>", "Minimum asking price")
    .option("--max-price <number>", "Maximum asking price")
    .option("--min-profit <number>", "Minimum annual profit")
    .option("--max-profit <number>", "Maximum annual profit")
    .option("--min-revenue <number>", "Minimum annual revenue")
    .option("--max-revenue <number>", "Maximum annual revenue")
    .option("--verified", "Only include verified listings")
    .option("--recast", "Only include recast listings")
    .option("--locations <location>", "Filter by location (repeatable)", collectListValues)
    .action(async (options: ListingsCountCommandOptions, command: Command) => {
      try {
        const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
        const count = await getListingsCount(buildCountOptions(options));
        const payload = { count };
        const output = formatOutput(payload, outputMode, {
          json: (data) => data,
          text: formatCountText,
          table: {
            columns: [{ key: "count", header: "Count", align: "right" }]
          }
        });

        process.stdout.write(`${output}\n`);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      }
    });

  listings
    .command("search")
    .description("Search listings with filters")
    .option("--type <type>", "Filter by listing type", collectListValues)
    .option("--min-price <number>", "Minimum asking price")
    .option("--max-price <number>", "Maximum asking price")
    .option("--min-profit <number>", "Minimum annual profit")
    .option("--max-profit <number>", "Maximum annual profit")
    .option("--min-revenue <number>", "Minimum annual revenue")
    .option("--max-revenue <number>", "Maximum annual revenue")
    .option("--min-coc <number>", "Minimum cash-on-cash return")
    .option("--max-coc <number>", "Maximum cash-on-cash return")
    .option("--min-irr <number>", "Minimum unlevered IRR (5yr)")
    .option("--max-irr <number>", "Maximum unlevered IRR (5yr)")
    .option("--min-dscr <number>", "Minimum debt service coverage ratio")
    .option("--max-dscr <number>", "Maximum debt service coverage ratio")
    .option("--min-moic <number>", "Minimum MOIC")
    .option("--max-moic <number>", "Maximum MOIC")
    .option("--min-days-on-market <number>", "Minimum days on market")
    .option("--max-days-on-market <number>", "Maximum days on market")
    .option("--verified", "Only include verified listings")
    .option("--recast", "Only include recast listings")
    .option("--locations <location>", "Filter by location (repeatable)", collectListValues)
    .option("--include-dismissed", "Include dismissed listings in results")
    .option("--limit <number>", "Limit number of results returned")
    .action(async (options: ListingsSearchCommandOptions, command: Command) => {
      try {
        const outputMode = await resolveOutputMode(command.optsWithGlobals<CliOutputOptions>());
        const searchOptions = buildSearchOptions(options);
        const results = await listingsService.searchListings(searchOptions);
        const output = formatOutput(results, outputMode, {
          json: (data) => data,
          text: formatSearchText,
          table: {
            columns: [
              { key: "id", header: "ID" },
              { key: "title", header: "Title" },
              { key: "type", header: "Type" },
              { key: "askingPrice", header: "Asking", align: "right", format: formatCurrency },
              { key: "annualProfit", header: "Profit", align: "right", format: formatCurrency },
              {
                key: "cashOnCashReturn",
                header: "CoC",
                align: "right",
                format: formatPercent
              },
              {
                key: "irr5yrUnlevered",
                header: "IRR",
                align: "right",
                format: formatPercent
              },
              { key: "moic", header: "MOIC", align: "right", format: formatMetric },
              { key: "dscr", header: "DSCR", align: "right", format: formatMetric },
              { key: "daysOnMarket", header: "Days", align: "right" }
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
