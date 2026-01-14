import { GetCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { getDocumentClient } from "./client.js";
import { toListing, toProcessedListing, type ListingItem, type ProcessedListing } from "../listings.js";

const DEFAULT_TABLE_NAME = "microacquire-listings";

export type ListingDetail = ProcessedListing & {
  isShortlisted: boolean;
  isDismissed: boolean;
  userNotes: string | null;
  userTags: string[];
};

export type GetListingByIdOptions = {
  client?: DynamoDBDocumentClient;
  tableName?: string;
  now?: () => Date;
};

export type ListingsCountFilters = {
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

export type GetListingsCountOptions = ListingsCountFilters & {
  client?: DynamoDBDocumentClient;
  tableName?: string;
};

const applyPreferenceDefaults = (listing: ProcessedListing): ListingDetail => ({
  ...listing,
  isShortlisted: listing.isShortlisted ?? false,
  isDismissed: listing.isDismissed ?? false,
  userNotes: listing.userNotes ?? null,
  userTags: Array.isArray(listing.userTags) ? listing.userTags : []
});

export const getListingById = async (
  id: string,
  options: GetListingByIdOptions = {}
): Promise<ListingDetail | null> => {
  const client = options.client ?? getDocumentClient();
  const tableName = options.tableName ?? process.env.DYNAMODB_TABLE_NAME ?? DEFAULT_TABLE_NAME;
  const now = options.now ?? (() => new Date());

  const response = await client.send(
    new GetCommand({
      TableName: tableName,
      Key: {
        PK: `BUSINESS#${id}`,
        SK: `METADATA#${id}`
      }
    })
  );

  if (!response.Item) {
    return null;
  }

  const item = response.Item as ListingItem;
  const listing = toListing(item);
  const processed = toProcessedListing(listing, now());

  return applyPreferenceDefaults(processed);
};

const normalizeList = (values?: string[]): string[] | undefined => {
  if (!values || values.length === 0) {
    return undefined;
  }
  const normalized = values.map((value) => value.trim()).filter(Boolean);
  return normalized.length > 0 ? normalized : undefined;
};

const buildListingsCountFilter = (filters: ListingsCountFilters) => {
  const expressions: string[] = ["begins_with(#pk, :pk)"];
  const names: Record<string, string> = {
    "#pk": "PK"
  };
  const values: Record<string, unknown> = {
    ":pk": "BUSINESS#"
  };

  if (filters.types && filters.types.length > 0) {
    names["#type"] = "Type";
    const placeholders = filters.types.map((type, index) => {
      const key = `:type${index}`;
      values[key] = type;
      return key;
    });

    if (placeholders.length === 1) {
      expressions.push(`#type = ${placeholders[0]}`);
    } else {
      expressions.push(`#type IN (${placeholders.join(", ")})`);
    }
  }

  const addRangeFilter = (
    attributeName: string,
    nameToken: string,
    minValue: number | undefined,
    maxValue: number | undefined,
    minToken: string,
    maxToken: string
  ) => {
    if (typeof minValue === "number") {
      names[nameToken] = attributeName;
      values[minToken] = minValue;
      expressions.push(`${nameToken} >= ${minToken}`);
    }

    if (typeof maxValue === "number") {
      names[nameToken] = attributeName;
      values[maxToken] = maxValue;
      expressions.push(`${nameToken} <= ${maxToken}`);
    }
  };

  addRangeFilter(
    "AskingPriceValue",
    "#askingPrice",
    filters.minPrice,
    filters.maxPrice,
    ":minPrice",
    ":maxPrice"
  );
  addRangeFilter(
    "AnnualProfit",
    "#annualProfit",
    filters.minProfit,
    filters.maxProfit,
    ":minProfit",
    ":maxProfit"
  );
  addRangeFilter(
    "TotalRevenueAnnual",
    "#annualRevenue",
    filters.minRevenue,
    filters.maxRevenue,
    ":minRevenue",
    ":maxRevenue"
  );

  if (filters.verified) {
    names["#isVerified"] = "IsVerified";
    values[":verified"] = true;
    expressions.push("#isVerified = :verified");
  }

  if (filters.recast) {
    names["#isRecast"] = "IsRecast";
    values[":recast"] = true;
    expressions.push("#isRecast = :recast");
  }

  if (filters.locations && filters.locations.length > 0) {
    names["#location"] = "Location";
    const locationExpressions = filters.locations.map((location, index) => {
      const key = `:location${index}`;
      values[key] = location;
      return `contains(#location, ${key})`;
    });

    if (locationExpressions.length === 1) {
      expressions.push(locationExpressions[0]);
    } else {
      expressions.push(`(${locationExpressions.join(" OR ")})`);
    }
  }

  return {
    filterExpression: expressions.join(" AND "),
    expressionAttributeNames: names,
    expressionAttributeValues: values
  };
};

export const getListingsCount = async (options: GetListingsCountOptions = {}): Promise<number> => {
  const client = options.client ?? getDocumentClient();
  const tableName = options.tableName ?? process.env.DYNAMODB_TABLE_NAME ?? DEFAULT_TABLE_NAME;
  const { client: _client, tableName: _tableName, ...filters } = options;
  const normalizedFilters: ListingsCountFilters = {
    ...filters,
    types: normalizeList(filters.types),
    locations: normalizeList(filters.locations)
  };
  const { filterExpression, expressionAttributeNames, expressionAttributeValues } =
    buildListingsCountFilter(normalizedFilters);

  let total = 0;
  let lastKey: Record<string, unknown> | undefined;

  do {
    const response = await client.send(
      new ScanCommand({
        TableName: tableName,
        ExclusiveStartKey: lastKey,
        FilterExpression: filterExpression,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        Select: "COUNT"
      })
    );

    total += response.Count ?? 0;
    lastKey = response.LastEvaluatedKey;
  } while (lastKey);

  return total;
};
