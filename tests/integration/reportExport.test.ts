import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { afterEach, describe, expect, it } from "vitest";
import { generateShortlistCsv } from "../../src/services/report/export.js";
import { listingFactory, resetListingFactory } from "../factories/listingFactory.js";
import { createTestDynamoClient } from "../helpers/dynamodb/client.js";
import { truncateTable } from "../helpers/dynamodb/truncateTable.js";

const listingsTableName = process.env.DYNAMODB_TABLE_NAME ?? "microacquire-listings-test";
const tasksTableName = process.env.TASKS_TABLE_NAME ?? "micro-pe-tasks-test";

const client = createTestDynamoClient();

afterEach(async () => {
  await truncateTable(client, listingsTableName);
  await truncateTable(client, tasksTableName);
  resetListingFactory();
});

describe("generateShortlistCsv", () => {
  it("writes a header plus one row per shortlisted listing", async () => {
    const shortlistedFirst = {
      ...listingFactory({ BusinessID: "short-001" }),
      IsShortlisted: true
    };
    const shortlistedSecond = {
      ...listingFactory({ BusinessID: "short-002" }),
      IsShortlisted: true
    };
    const unlisted = {
      ...listingFactory({ BusinessID: "short-003" }),
      IsShortlisted: false
    };

    for (const item of [shortlistedFirst, shortlistedSecond, unlisted]) {
      await client.send(
        new PutCommand({
          TableName: listingsTableName,
          Item: item
        })
      );
    }

    const exportDoc = await generateShortlistCsv({
      client,
      tableName: listingsTableName,
      now: () => new Date("2026-01-14T00:00:00Z")
    });

    expect(exportDoc.listings).toHaveLength(2);
    const lines = exportDoc.csv.trim().split("\n");
    expect(lines).toHaveLength(exportDoc.listings.length + 1);
  });
});
