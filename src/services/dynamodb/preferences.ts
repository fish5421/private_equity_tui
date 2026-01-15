import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { getDocumentClient } from "./client.js";
import type { ScenarioMetrics, ScenarioParams } from "../analysis.js";

const DEFAULT_TABLE_NAME = "microacquire-listings";

export type UserPreferencesServiceOptions = {
  client?: DynamoDBDocumentClient;
  tableName?: string;
  now?: () => Date;
};

export type SavedAnalysisRecord = {
  params: ScenarioParams;
  results: ScenarioMetrics;
  savedAt: string;
};

export type SavedAnalysis = SavedAnalysisRecord & {
  id: string;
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

const normalizeNote = (notes: string): string => notes.trim();

const normalizeTag = (tag: string): string => tag.trim();

const normalizeTagList = (tags: unknown): string[] => {
  if (!Array.isArray(tags)) {
    return [];
  }
  const cleaned = tags
    .map((tag) => (typeof tag === "string" ? tag.trim() : ""))
    .filter(Boolean);
  return Array.from(new Set(cleaned));
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const normalizeAnalysisRecord = (value: unknown): SavedAnalysisRecord | null => {
  if (!isRecord(value)) {
    return null;
  }
  const params = value.params;
  const results = value.results;
  const savedAt = value.savedAt;
  if (!isRecord(params) || !isRecord(results) || typeof savedAt !== "string") {
    return null;
  }
  const trimmedSavedAt = savedAt.trim();
  if (!trimmedSavedAt) {
    return null;
  }
  return {
    params: params as ScenarioParams,
    results: results as ScenarioMetrics,
    savedAt: trimmedSavedAt
  };
};

export class UserPreferencesService {
  private client: DynamoDBDocumentClient;
  private tableName: string;
  private now: () => Date;

  constructor(options: UserPreferencesServiceOptions = {}) {
    this.client = options.client ?? getDocumentClient();
    this.tableName = options.tableName ?? process.env.DYNAMODB_TABLE_NAME ?? DEFAULT_TABLE_NAME;
    this.now = options.now ?? (() => new Date());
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

  async setNotes(listingId: string, notes: string): Promise<string> {
    if (!listingId) {
      throw new Error("Listing id is required");
    }
    if (typeof notes !== "string") {
      throw new Error("Note text is required");
    }
    const normalizedNotes = normalizeNote(notes);
    if (!normalizedNotes) {
      throw new Error("Note text is required");
    }

    await this.updateListing(listingId, { UserNotes: normalizedNotes });
    return normalizedNotes;
  }

  async addTag(listingId: string, tag: string): Promise<string[]> {
    if (!listingId) {
      throw new Error("Listing id is required");
    }
    if (typeof tag !== "string") {
      throw new Error("Tag is required");
    }
    const normalizedTag = normalizeTag(tag);
    if (!normalizedTag) {
      throw new Error("Tag is required");
    }

    const existingTags = await this.getTags(listingId);
    const nextTags = normalizeTagList([...existingTags, normalizedTag]);
    await this.updateListing(listingId, { UserTags: nextTags });
    return nextTags;
  }

  async setTags(listingId: string, tags: string[]): Promise<string[]> {
    if (!listingId) {
      throw new Error("Listing id is required");
    }
    if (!Array.isArray(tags)) {
      throw new Error("Tags are required");
    }

    const nextTags = normalizeTagList(tags);
    await this.updateListing(listingId, { UserTags: nextTags });
    return nextTags;
  }

  async removeTag(listingId: string, tag: string): Promise<string[]> {
    if (!listingId) {
      throw new Error("Listing id is required");
    }
    if (typeof tag !== "string") {
      throw new Error("Tag is required");
    }
    const normalizedTag = normalizeTag(tag);
    if (!normalizedTag) {
      throw new Error("Tag is required");
    }

    const existingTags = await this.getTags(listingId);
    const nextTags = normalizeTagList(existingTags.filter((entry) => entry !== normalizedTag));
    await this.updateListing(listingId, { UserTags: nextTags });
    return nextTags;
  }

  async saveAnalysisResults(
    listingId: string,
    params: ScenarioParams,
    results: ScenarioMetrics
  ): Promise<SavedAnalysis> {
    if (!listingId) {
      throw new Error("Listing id is required");
    }
    if (!isRecord(params)) {
      throw new Error("Analysis params are required");
    }
    if (!isRecord(results)) {
      throw new Error("Analysis results are required");
    }

    const record: SavedAnalysisRecord = {
      params,
      results,
      savedAt: this.now().toISOString()
    };

    await this.updateListing(listingId, { LastAnalysis: record });
    return { id: listingId, ...record };
  }

  async getAnalysisResults(listingId: string): Promise<SavedAnalysis | null> {
    if (!listingId) {
      throw new Error("Listing id is required");
    }

    const response = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: `BUSINESS#${listingId}`,
          SK: `METADATA#${listingId}`
        },
        ProjectionExpression: "LastAnalysis"
      })
    );

    if (!response.Item) {
      return null;
    }

    const record = normalizeAnalysisRecord(
      (response.Item as { LastAnalysis?: unknown }).LastAnalysis
    );

    if (!record) {
      return null;
    }

    return { id: listingId, ...record };
  }

  private async getTags(listingId: string): Promise<string[]> {
    const response = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: `BUSINESS#${listingId}`,
          SK: `METADATA#${listingId}`
        },
        ProjectionExpression: "UserTags"
      })
    );

    return normalizeTagList(response.Item?.UserTags);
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
