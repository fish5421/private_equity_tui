import { GetCommand } from "@aws-sdk/lib-dynamodb";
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
