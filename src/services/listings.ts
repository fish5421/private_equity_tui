import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import { getDocumentClient } from "./dynamodb/client.js";

const DEFAULT_TABLE_NAME = "microacquire-listings";
const DAY_MS = 24 * 60 * 60 * 1000;
const HOLD_PERIOD_YEARS = 5;
const DEBT_SERVICE_RATE = 0.1;

export type ListingItem = {
  PK: string;
  SK: string;
  GSI1_PK: string;
  GSI1_SK: string;
  BusinessID: string;
  Title: string;
  Type: string;
  Description?: string;
  AskingPriceValue: number;
  TotalRevenueAnnual: number;
  AnnualProfit: number;
  DateListed: string;
  DateFounded: string;
  Location?: string;
  IsVerified?: boolean;
  IsRecast?: boolean;
  IsShortlisted?: boolean;
  IsDismissed?: boolean;
  UserNotes?: string;
  UserTags?: string[];
};

export type Listing = {
  id: string;
  title: string;
  type: string;
  description?: string;
  askingPrice: number;
  annualRevenue: number;
  annualProfit: number;
  dateListed: string;
  dateFounded: string;
  location?: string;
  isVerified?: boolean;
  isRecast?: boolean;
  isShortlisted?: boolean;
  isDismissed?: boolean;
  userNotes?: string | null;
  userTags?: string[];
};

export type ProcessedListing = Listing & {
  cashOnCashReturn: number;
  irr5yrUnlevered: number;
  moic: number;
  dscr: number;
  daysOnMarket: number;
};

export type ListingsSearchOptions = {
  types?: string[];
  minPrice?: number;
  maxPrice?: number;
  minProfit?: number;
  maxProfit?: number;
  minRevenue?: number;
  maxRevenue?: number;
  verified?: boolean;
  recast?: boolean;
  locations?: string[];
  minCoc?: number;
  maxCoc?: number;
  minIrr?: number;
  maxIrr?: number;
  minDscr?: number;
  maxDscr?: number;
  minMoic?: number;
  maxMoic?: number;
  minDaysOnMarket?: number;
  maxDaysOnMarket?: number;
  includeDismissed?: boolean;
  limit?: number;
};

export type ListingsServiceOptions = {
  client?: DynamoDBDocumentClient;
  tableName?: string;
  now?: () => Date;
  scanLimit?: number;
};

export const toListing = (item: ListingItem): Listing => ({
  id: item.BusinessID,
  title: item.Title,
  type: item.Type,
  description: item.Description,
  askingPrice: item.AskingPriceValue,
  annualRevenue: item.TotalRevenueAnnual,
  annualProfit: item.AnnualProfit,
  dateListed: item.DateListed,
  dateFounded: item.DateFounded,
  location: item.Location,
  isVerified: item.IsVerified,
  isRecast: item.IsRecast,
  isShortlisted: item.IsShortlisted,
  isDismissed: item.IsDismissed,
  userNotes: item.UserNotes,
  userTags: item.UserTags
});

const safeDivide = (numerator: number, denominator: number): number =>
  denominator === 0 ? 0 : numerator / denominator;

const calculateDaysOnMarket = (dateListed: string, now: Date): number => {
  const listedAt = Date.parse(dateListed);
  if (!Number.isFinite(listedAt)) {
    return 0;
  }
  return Math.max(0, Math.floor((now.getTime() - listedAt) / DAY_MS));
};

export const toProcessedListing = (listing: Listing, now: Date): ProcessedListing => {
  const cashOnCashReturn = safeDivide(listing.annualProfit, listing.askingPrice);
  const moic = listing.askingPrice
    ? (listing.annualProfit * HOLD_PERIOD_YEARS + listing.askingPrice) / listing.askingPrice
    : 0;
  const irr5yrUnlevered = moic > 0 ? Math.pow(moic, 1 / HOLD_PERIOD_YEARS) - 1 : 0;
  const dscr = listing.askingPrice
    ? listing.annualProfit / (listing.askingPrice * DEBT_SERVICE_RATE)
    : 0;
  const daysOnMarket = calculateDaysOnMarket(listing.dateListed, now);

  return {
    ...listing,
    cashOnCashReturn,
    irr5yrUnlevered,
    moic,
    dscr,
    daysOnMarket
  };
};

const normalizeList = (values?: string[]): string[] | undefined => {
  if (!values || values.length === 0) {
    return undefined;
  }
  const normalized = values.map((value) => value.trim()).filter(Boolean);
  return normalized.length > 0 ? normalized : undefined;
};

const normalizeLimit = (value?: number): number | undefined => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return undefined;
  }
  const normalized = Math.floor(value);
  return normalized >= 0 ? normalized : undefined;
};

const normalizePageLimit = (value?: number): number | undefined => {
  const normalized = normalizeLimit(value);
  if (typeof normalized === "number" && normalized > 0) {
    return normalized;
  }
  return undefined;
};

const matchesNumericRange = (value: number | undefined, min?: number, max?: number): boolean => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return typeof min === "undefined" && typeof max === "undefined";
  }
  if (typeof min === "number" && value < min) {
    return false;
  }
  if (typeof max === "number" && value > max) {
    return false;
  }
  return true;
};

const matchesFilters = (listing: Listing, options: ListingsSearchOptions): boolean => {
  if (options.types && options.types.length > 0) {
    const normalizedType = listing.type.toLowerCase();
    const matches = options.types.some((type) => type.toLowerCase() === normalizedType);
    if (!matches) {
      return false;
    }
  }

  if (!matchesNumericRange(listing.askingPrice, options.minPrice, options.maxPrice)) {
    return false;
  }

  if (!matchesNumericRange(listing.annualProfit, options.minProfit, options.maxProfit)) {
    return false;
  }

  if (!matchesNumericRange(listing.annualRevenue, options.minRevenue, options.maxRevenue)) {
    return false;
  }

  if (options.verified && listing.isVerified !== true) {
    return false;
  }

  if (options.recast && listing.isRecast !== true) {
    return false;
  }

  if (options.locations && options.locations.length > 0) {
    if (!listing.location) {
      return false;
    }
    const normalizedLocation = listing.location.toLowerCase();
    const matches = options.locations.some((location) =>
      normalizedLocation.includes(location.toLowerCase())
    );
    if (!matches) {
      return false;
    }
  }

  if (!options.includeDismissed && listing.isDismissed) {
    return false;
  }

  return true;
};

const matchesComputedFilters = (
  listing: ProcessedListing,
  options: ListingsSearchOptions
): boolean => {
  if (!matchesNumericRange(listing.cashOnCashReturn, options.minCoc, options.maxCoc)) {
    return false;
  }

  if (!matchesNumericRange(listing.irr5yrUnlevered, options.minIrr, options.maxIrr)) {
    return false;
  }

  if (!matchesNumericRange(listing.dscr, options.minDscr, options.maxDscr)) {
    return false;
  }

  if (!matchesNumericRange(listing.moic, options.minMoic, options.maxMoic)) {
    return false;
  }

  if (!matchesNumericRange(listing.daysOnMarket, options.minDaysOnMarket, options.maxDaysOnMarket)) {
    return false;
  }

  return true;
};

const scanListingsPage = async (
  client: DynamoDBDocumentClient,
  tableName: string,
  startKey?: Record<string, unknown>,
  limit?: number
): Promise<{ items: ListingItem[]; lastKey?: Record<string, unknown> }> => {
  const scanInput: {
    TableName: string;
    ExclusiveStartKey?: Record<string, unknown>;
    FilterExpression: string;
    ExpressionAttributeNames: Record<string, string>;
    ExpressionAttributeValues: Record<string, string>;
    Limit?: number;
  } = {
    TableName: tableName,
    ExclusiveStartKey: startKey,
    FilterExpression: "begins_with(#pk, :pk)",
    ExpressionAttributeNames: {
      "#pk": "PK"
    },
    ExpressionAttributeValues: {
      ":pk": "BUSINESS#"
    }
  };

  if (typeof limit === "number") {
    scanInput.Limit = limit;
  }

  const response = await client.send(new ScanCommand(scanInput));

  return {
    items: (response.Items ?? []) as ListingItem[],
    lastKey: response.LastEvaluatedKey
  };
};

export const listingsService = {
  searchListings: async (
    options: ListingsSearchOptions = {},
    serviceOptions: ListingsServiceOptions = {}
  ): Promise<ProcessedListing[]> => {
    const client = serviceOptions.client ?? getDocumentClient();
    const tableName =
      serviceOptions.tableName ??
      process.env.DYNAMODB_TABLE_NAME ??
      DEFAULT_TABLE_NAME;
    const now = serviceOptions.now ?? (() => new Date());

    const normalizedOptions: ListingsSearchOptions = {
      ...options,
      types: normalizeList(options.types),
      locations: normalizeList(options.locations)
    };
    const nowValue = now();
    const totalLimit = normalizeLimit(normalizedOptions.limit);

    if (totalLimit === 0) {
      return [];
    }

    const configuredScanLimit = normalizePageLimit(serviceOptions.scanLimit);
    const pageLimit =
      typeof configuredScanLimit === "number"
        ? typeof totalLimit === "number"
          ? Math.min(configuredScanLimit, totalLimit)
          : configuredScanLimit
        : typeof totalLimit === "number" && totalLimit > 0
          ? totalLimit
          : undefined;

    const results: ProcessedListing[] = [];
    let lastKey: Record<string, unknown> | undefined;

    do {
      const { items, lastKey: nextKey } = await scanListingsPage(
        client,
        tableName,
        lastKey,
        pageLimit
      );

      for (const item of items) {
        const listing = toListing(item);
        if (!matchesFilters(listing, normalizedOptions)) {
          continue;
        }

        const processed = toProcessedListing(listing, nowValue);
        if (!matchesComputedFilters(processed, normalizedOptions)) {
          continue;
        }

        results.push(processed);

        if (typeof totalLimit === "number" && results.length >= totalLimit) {
          return results.slice(0, totalLimit);
        }
      }

      lastKey = nextKey;
    } while (lastKey);

    return results;
  }
};
