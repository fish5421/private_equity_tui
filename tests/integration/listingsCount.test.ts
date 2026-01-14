import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { seedListings } from "../../scripts/db/seed.js";
import { listingsService } from "../../src/services/listings.js";
import { getListingsCount } from "../../src/services/dynamodb/queries.js";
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

describe("getListingsCount", () => {
  it("matches search results for DynamoDB-filterable criteria", async () => {
    const filters = {
      types: ["SaaS"],
      minPrice: 350000,
      maxPrice: 450000,
      minProfit: 70000,
      maxProfit: 100000
    };

    const count = await getListingsCount({ client, ...filters });
    const results = await listingsService.searchListings(filters, {
      client,
      now: () => new Date("2026-01-14T00:00:00Z")
    });

    expect(count).toBe(results.length);
    expect(count).toBeGreaterThan(0);
  });
});
