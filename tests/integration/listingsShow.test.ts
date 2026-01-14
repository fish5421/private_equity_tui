import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { seedListings } from "../../scripts/db/seed.js";
import { getListingById } from "../../src/services/dynamodb/queries.js";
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

describe("getListingById", () => {
  it("returns a processed listing with preference defaults", async () => {
    const listing = await getListingById("saas-001", {
      client,
      now: () => new Date("2026-01-14T00:00:00Z")
    });

    expect(listing).not.toBeNull();
    if (!listing) {
      throw new Error("Expected listing to be returned");
    }

    expect(listing.id).toBe("saas-001");

    const expectedCashOnCash = listing.annualProfit / listing.askingPrice;
    const expectedMoic =
      (listing.annualProfit * 5 + listing.askingPrice) / listing.askingPrice;

    expect(listing.cashOnCashReturn).toBeCloseTo(expectedCashOnCash, 6);
    expect(listing.moic).toBeCloseTo(expectedMoic, 6);
    expect(listing.isShortlisted).toBe(false);
    expect(listing.isDismissed).toBe(false);
    expect(listing.userNotes).toBeNull();
    expect(listing.userTags).toEqual([]);
  });

  it("returns null when the listing is missing", async () => {
    const listing = await getListingById("does-not-exist", { client });

    expect(listing).toBeNull();
  });
});
