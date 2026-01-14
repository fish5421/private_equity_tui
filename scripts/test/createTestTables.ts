import {
  CreateTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
  ResourceNotFoundException
} from "@aws-sdk/client-dynamodb";
import { pathToFileURL } from "node:url";

const region = process.env.AWS_REGION ?? "us-east-1";
const endpoint = process.env.DYNAMODB_ENDPOINT ?? "http://localhost:8000";
const listingsTableName = process.env.DYNAMODB_TABLE_NAME ?? "microacquire-listings-test";
const tasksTableName = process.env.TASKS_TABLE_NAME ?? "micro-pe-tasks-test";
const typeIndexName = process.env.TYPE_INDEX_NAME ?? "GSI1";

const client = new DynamoDBClient({
  region,
  endpoint,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "test",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "test"
  }
});

const waitForActive = async (tableName: string) => {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const describe = await client.send(new DescribeTableCommand({ TableName: tableName }));
    if (describe.Table?.TableStatus === "ACTIVE") {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(`Timed out waiting for table to become ACTIVE: ${tableName}`);
};

const ensureTable = async (tableName: string, command: CreateTableCommand) => {
  try {
    await client.send(new DescribeTableCommand({ TableName: tableName }));
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (err instanceof ResourceNotFoundException || name === "ResourceNotFoundException") {
      await client.send(command);
      await waitForActive(tableName);
      return;
    }

    throw err;
  }
};

export const createTestTables = async () => {
  try {
    await ensureTable(
      listingsTableName,
      new CreateTableCommand({
        TableName: listingsTableName,
        AttributeDefinitions: [
          { AttributeName: "PK", AttributeType: "S" },
          { AttributeName: "SK", AttributeType: "S" },
          { AttributeName: "GSI1_PK", AttributeType: "S" },
          { AttributeName: "GSI1_SK", AttributeType: "S" }
        ],
        KeySchema: [
          { AttributeName: "PK", KeyType: "HASH" },
          { AttributeName: "SK", KeyType: "RANGE" }
        ],
        GlobalSecondaryIndexes: [
          {
            IndexName: typeIndexName,
            KeySchema: [
              { AttributeName: "GSI1_PK", KeyType: "HASH" },
              { AttributeName: "GSI1_SK", KeyType: "RANGE" }
            ],
            Projection: { ProjectionType: "ALL" },
            ProvisionedThroughput: {
              ReadCapacityUnits: 1,
              WriteCapacityUnits: 1
            }
          }
        ],
        ProvisionedThroughput: {
          ReadCapacityUnits: 1,
          WriteCapacityUnits: 1
        }
      })
    );

    await ensureTable(
      tasksTableName,
      new CreateTableCommand({
        TableName: tasksTableName,
        AttributeDefinitions: [
          { AttributeName: "PK", AttributeType: "S" },
          { AttributeName: "SK", AttributeType: "S" }
        ],
        KeySchema: [
          { AttributeName: "PK", KeyType: "HASH" },
          { AttributeName: "SK", KeyType: "RANGE" }
        ],
        ProvisionedThroughput: {
          ReadCapacityUnits: 1,
          WriteCapacityUnits: 1
        }
      })
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("ECONNREFUSED") || message.includes("connect ECONNREFUSED")) {
      throw new Error(
        "DynamoDB Local is not running. Start it with `pnpm db:local` before running integration tests."
      );
    }
    throw err;
  }
};

const isDirectRun =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  createTestTables().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
