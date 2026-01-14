import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { seedListings } from "../../scripts/db/seed.js";
import { getListingById } from "../../src/services/dynamodb/queries.js";
import { UserPreferencesService } from "../../src/services/dynamodb/preferences.js";
import { createTestDynamoClient } from "../helpers/dynamodb/client.js";
import { truncateTable } from "../helpers/dynamodb/truncateTable.js";

const listingsTableName = process.env.DYNAMODB_TABLE_NAME ?? "microacquire-listings-test";
const tasksTableName = process.env.TASKS_TABLE_NAME ?? "micro-pe-tasks-test";

const client = createTestDynamoClient();

beforeEach(async () => {
  await seedListings();
});

afterEach(async () => {
  await truncateTable(client, listingsTableName);
  await truncateTable(client, tasksTableName);
});

describe("UserPreferencesService notes and tags", () => {
  it("saves notes and manages tags", async () => {
    const preferences = new UserPreferencesService({
      client,
      tableName: listingsTableName
    });

    const noteText = "Follow up after Q3 results.";
    const firstTag = "vertical:fintech";
    const secondTag = "status:reachout";

    await preferences.setNotes("saas-001", noteText);
    await preferences.addTag("saas-001", firstTag);
    await preferences.addTag("saas-001", secondTag);

    const updated = await getListingById("saas-001", {
      client,
      now: () => new Date("2026-01-14T00:00:00Z")
    });

    expect(updated).not.toBeNull();
    if (!updated) {
      throw new Error("Expected listing to be returned");
    }

    expect(updated.userNotes).toBe(noteText);
    expect(updated.userTags).toEqual([firstTag, secondTag]);

    await preferences.removeTag("saas-001", secondTag);
    const pruned = await getListingById("saas-001", {
      client,
      now: () => new Date("2026-01-14T00:00:00Z")
    });

    expect(pruned).not.toBeNull();
    if (!pruned) {
      throw new Error("Expected listing to be returned");
    }

    expect(pruned.userTags).toEqual([firstTag]);
  });
});
