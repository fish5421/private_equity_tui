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

describe("UserPreferencesService shortlist", () => {
  it("sets and clears shortlist status on a listing", async () => {
    const preferences = new UserPreferencesService({
      client,
      tableName: listingsTableName
    });

    await preferences.addToShortlist("saas-001");
    const shortlisted = await getListingById("saas-001", {
      client,
      now: () => new Date("2026-01-14T00:00:00Z")
    });

    expect(shortlisted).not.toBeNull();
    if (!shortlisted) {
      throw new Error("Expected listing to be returned");
    }

    expect(shortlisted.isShortlisted).toBe(true);

    await preferences.removeFromShortlist("saas-001");
    const cleared = await getListingById("saas-001", {
      client,
      now: () => new Date("2026-01-14T00:00:00Z")
    });

    expect(cleared).not.toBeNull();
    if (!cleared) {
      throw new Error("Expected listing to be returned");
    }

    expect(cleared.isShortlisted).toBe(false);
  });
});
