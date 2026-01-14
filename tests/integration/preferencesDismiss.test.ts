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

describe("UserPreferencesService dismiss", () => {
  it("dismisses and restores listings while clearing shortlist", async () => {
    const preferences = new UserPreferencesService({
      client,
      tableName: listingsTableName
    });

    await preferences.addToShortlist("saas-001");
    await preferences.dismissListing("saas-001");

    const dismissed = await getListingById("saas-001", {
      client,
      now: () => new Date("2026-01-14T00:00:00Z")
    });

    expect(dismissed).not.toBeNull();
    if (!dismissed) {
      throw new Error("Expected listing to be returned");
    }

    expect(dismissed.isDismissed).toBe(true);
    expect(dismissed.isShortlisted).toBe(false);

    await preferences.undismissListing("saas-001");
    const restored = await getListingById("saas-001", {
      client,
      now: () => new Date("2026-01-14T00:00:00Z")
    });

    expect(restored).not.toBeNull();
    if (!restored) {
      throw new Error("Expected listing to be returned");
    }

    expect(restored.isDismissed).toBe(false);
    expect(restored.isShortlisted).toBe(false);
  });
});
