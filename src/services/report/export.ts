import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import { getDocumentClient } from "../dynamodb/client.js";
import { toListing, toProcessedListing, type ListingItem, type ProcessedListing } from "../listings.js";

const DEFAULT_TABLE_NAME = "microacquire-listings";

export type ShortlistExportOptions = {
  client?: DynamoDBDocumentClient;
  tableName?: string;
  now?: () => Date;
};

export type ShortlistExportDocument = {
  generatedAt: string;
  listings: ProcessedListing[];
  csv: string;
};

type CsvColumn<T> = {
  header: string;
  value: (row: T) => unknown;
};

const SHORTLIST_COLUMNS: Array<CsvColumn<ProcessedListing>> = [
  { header: "ID", value: (listing) => listing.id },
  { header: "Title", value: (listing) => listing.title },
  { header: "Type", value: (listing) => listing.type },
  { header: "Location", value: (listing) => listing.location },
  { header: "AskingPrice", value: (listing) => listing.askingPrice },
  { header: "AnnualRevenue", value: (listing) => listing.annualRevenue },
  { header: "AnnualProfit", value: (listing) => listing.annualProfit },
  { header: "CashOnCashReturn", value: (listing) => listing.cashOnCashReturn },
  { header: "IRR5yrUnlevered", value: (listing) => listing.irr5yrUnlevered },
  { header: "MOIC", value: (listing) => listing.moic },
  { header: "DSCR", value: (listing) => listing.dscr },
  { header: "DaysOnMarket", value: (listing) => listing.daysOnMarket },
  { header: "DateListed", value: (listing) => listing.dateListed },
  { header: "DateFounded", value: (listing) => listing.dateFounded },
  { header: "Verified", value: (listing) => listing.isVerified ?? false },
  { header: "Recast", value: (listing) => listing.isRecast ?? false },
  { header: "Notes", value: (listing) => listing.userNotes ?? "" },
  { header: "Tags", value: (listing) => listing.userTags ?? [] }
];

const normalizeCsvValue = (value: unknown): string => {
  if (value === null || typeof value === "undefined") {
    return "";
  }
  if (Array.isArray(value)) {
    return value.map((entry) => normalizeCsvValue(entry)).filter(Boolean).join("; ");
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value.toString() : "";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "string") {
    return value;
  }
  const serialized = JSON.stringify(value);
  return typeof serialized === "string" ? serialized : String(value);
};

const escapeCsvValue = (value: unknown): string => {
  const normalized = normalizeCsvValue(value).replace(/\r?\n/g, " ");
  const escaped = normalized.replace(/"/g, "\"\"");
  if (/[",\n]/.test(escaped)) {
    return `"${escaped}"`;
  }
  return escaped;
};

const buildCsv = <T>(rows: T[], columns: Array<CsvColumn<T>>): string => {
  const header = columns.map((column) => escapeCsvValue(column.header)).join(",");
  const lines = rows.map((row) =>
    columns.map((column) => escapeCsvValue(column.value(row))).join(",")
  );
  return [header, ...lines].join("\n");
};

const scanShortlistPage = async (
  client: DynamoDBDocumentClient,
  tableName: string,
  startKey?: Record<string, unknown>
): Promise<{ items: ListingItem[]; lastKey?: Record<string, unknown> }> => {
  const response = await client.send(
    new ScanCommand({
      TableName: tableName,
      ExclusiveStartKey: startKey,
      FilterExpression: "begins_with(#pk, :pk) AND #shortlisted = :shortlisted",
      ExpressionAttributeNames: {
        "#pk": "PK",
        "#shortlisted": "IsShortlisted"
      },
      ExpressionAttributeValues: {
        ":pk": "BUSINESS#",
        ":shortlisted": true
      }
    })
  );

  return {
    items: (response.Items ?? []) as ListingItem[],
    lastKey: response.LastEvaluatedKey
  };
};

export const fetchShortlistedListings = async (
  options: ShortlistExportOptions = {}
): Promise<ProcessedListing[]> => {
  const client = options.client ?? getDocumentClient();
  const tableName = options.tableName ?? process.env.DYNAMODB_TABLE_NAME ?? DEFAULT_TABLE_NAME;
  const now = options.now ?? (() => new Date());
  const nowValue = now();

  const listings: ProcessedListing[] = [];
  let lastKey: Record<string, unknown> | undefined;

  do {
    const { items, lastKey: nextKey } = await scanShortlistPage(client, tableName, lastKey);

    for (const item of items) {
      const listing = toListing(item);
      listings.push(toProcessedListing(listing, nowValue));
    }

    lastKey = nextKey;
  } while (lastKey);

  return listings.sort((a, b) => a.id.localeCompare(b.id));
};

export const buildShortlistCsv = (listings: ProcessedListing[]): string =>
  buildCsv(listings, SHORTLIST_COLUMNS);

export const generateShortlistCsv = async (
  options: ShortlistExportOptions = {}
): Promise<ShortlistExportDocument> => {
  const now = options.now ?? (() => new Date());
  const listings = await fetchShortlistedListings(options);
  const csv = buildShortlistCsv(listings);

  return {
    generatedAt: now().toISOString(),
    listings,
    csv
  };
};

export const resolveExportOutputPath = (outPath?: string): string => {
  if (outPath) {
    return resolve(outPath);
  }
  return resolve(process.cwd(), "out", "shortlist.csv");
};

export const writeExportFile = async (path: string, csv: string): Promise<void> => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${csv}\n`, "utf-8");
};
