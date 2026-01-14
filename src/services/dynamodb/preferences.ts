import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { getDocumentClient } from "./client.js";

const DEFAULT_TABLE_NAME = "microacquire-listings";

export type UserPreferencesServiceOptions = {
  client?: DynamoDBDocumentClient;
  tableName?: string;
};

const buildUpdateExpression = (updates: Record<string, unknown>) => {
  const keys = Object.keys(updates);
  if (keys.length === 0) {
    throw new Error("No preference updates provided");
  }

  const setParts = keys.map((key) => `#${key} = :${key}`);
  const expressionNames: Record<string, string> = {};
  const expressionValues: Record<string, unknown> = {};

  for (const key of keys) {
    expressionNames[`#${key}`] = key;
    expressionValues[`:${key}`] = updates[key];
  }

  return {
    UpdateExpression: `SET ${setParts.join(", ")}`,
    ExpressionAttributeNames: expressionNames,
    ExpressionAttributeValues: expressionValues
  };
};

export class UserPreferencesService {
  private client: DynamoDBDocumentClient;
  private tableName: string;

  constructor(options: UserPreferencesServiceOptions = {}) {
    this.client = options.client ?? getDocumentClient();
    this.tableName = options.tableName ?? process.env.DYNAMODB_TABLE_NAME ?? DEFAULT_TABLE_NAME;
  }

  async addToShortlist(listingId: string): Promise<void> {
    if (!listingId) {
      throw new Error("Listing id is required");
    }
    await this.updateListing(listingId, { IsShortlisted: true });
  }

  async removeFromShortlist(listingId: string): Promise<void> {
    if (!listingId) {
      throw new Error("Listing id is required");
    }
    await this.updateListing(listingId, { IsShortlisted: false });
  }

  async dismissListing(listingId: string): Promise<void> {
    if (!listingId) {
      throw new Error("Listing id is required");
    }
    await this.updateListing(listingId, { IsDismissed: true, IsShortlisted: false });
  }

  async undismissListing(listingId: string): Promise<void> {
    if (!listingId) {
      throw new Error("Listing id is required");
    }
    await this.updateListing(listingId, { IsDismissed: false });
  }

  private async updateListing(listingId: string, updates: Record<string, unknown>): Promise<void> {
    const updateExpression = buildUpdateExpression(updates);

    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: {
          PK: `BUSINESS#${listingId}`,
          SK: `METADATA#${listingId}`
        },
        ConditionExpression: "attribute_exists(PK)",
        ...updateExpression
      })
    );
  }
}
