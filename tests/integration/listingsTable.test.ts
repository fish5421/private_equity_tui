import { afterEach, describe, expect, it } from "vitest";
import { PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { createTestDynamoClient } from "../helpers/dynamodb/client.js";
import { truncateTable } from "../helpers/dynamodb/truncateTable.js";
import { listingFactory } from "../factories/listingFactory.js";

const listingsTableName = process.env.DYNAMODB_TABLE_NAME ?? "microacquire-listings-test";
const tasksTableName = process.env.TASKS_TABLE_NAME ?? "micro-pe-tasks-test";
const typeIndexName = process.env.TYPE_INDEX_NAME ?? "GSI1";

const client = createTestDynamoClient();

afterEach(async () => {
  await truncateTable(client, listingsTableName);
  await truncateTable(client, tasksTableName);
});

describe("Listings table (DynamoDB Local)", () => {
  it("writes and queries by GSI1 type", async () => {
    const listing = listingFactory({ Type: "SaaS" });

    await client.send(
      new PutCommand({
        TableName: listingsTableName,
        Item: listing
      })
    );

    const response = await client.send(
      new QueryCommand({
        TableName: listingsTableName,
        IndexName: typeIndexName,
        KeyConditionExpression: "#gsiPk = :gsiPk",
        ExpressionAttributeNames: {
          "#gsiPk": "GSI1_PK"
        },
        ExpressionAttributeValues: {
          ":gsiPk": listing.GSI1_PK
        }
      })
    );

    expect(response.Items ?? []).toHaveLength(1);
    expect(response.Items?.[0]?.BusinessID).toBe(listing.BusinessID);
  });
});
