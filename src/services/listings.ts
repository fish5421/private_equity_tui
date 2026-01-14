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
  AskingPriceValue: number;
  TotalRevenueAnnual: number;
  AnnualProfit: number;
  DateListed: string;
  DateFounded: string;
  Location?: string;
  IsVerified?: boolean;
  IsRecast?: boolean;
};

export type Listing = {
  id: string;
  title: string;
  type: string;
  askingPrice: number;
  annualRevenue: number;
  annualProfit: number;
  dateListed: string;
  dateFounded: string;
  location?: string;
  isVerified?: boolean;
  isRecast?: boolean;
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
};

export type ListingsServiceOptions = {
  client?: DynamoDBDocumentClient;
  tableName?: string;
  now?: () => Date;
};

const toListing = (item: ListingItem): Listing => ({
  id: item.BusinessID,
  title: item.Title,
  type: item.Type,
  askingPrice: item.AskingPriceValue,
  annualRevenue: item.TotalRevenueAnnual,
  annualProfit: item.AnnualProfit,
  dateListed: item.DateListed,
  dateFounded: item.DateFounded,
  location: item.Location,
  isVerified: item.IsVerified,
  isRecast: item.IsRecast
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

const toProcessedListing = (listing: Listing, now: Date): ProcessedListing => {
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

  return true;
};

const scanListings = async (
  client: DynamoDBDocumentClient,
  tableName: string
): Promise<ListingItem[]> => {
  const items: ListingItem[] = [];
  let lastKey: Record<string, unknown> | undefined;

  do {
    const response = await client.send(
      new ScanCommand({
        TableName: tableName,
        ExclusiveStartKey: lastKey,
        FilterExpression: "begins_with(#pk, :pk)",
        ExpressionAttributeNames: {
          "#pk": "PK"
        },
        ExpressionAttributeValues: {
          ":pk": "BUSINESS#"
        }
      })
    );

    if (response.Items) {
      items.push(...(response.Items as ListingItem[]));
    }

    lastKey = response.LastEvaluatedKey;
  } while (lastKey);

  return items;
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

    const items = await scanListings(client, tableName);
    const listings = items
      .map(toListing)
      .filter((listing) => matchesFilters(listing, normalizedOptions));
    const nowValue = now();

    return listings.map((listing) => toProcessedListing(listing, nowValue));
  }
};
