import { createTestDynamoClient } from "../../tests/helpers/dynamodb/client.js";
import { truncateTable } from "../../tests/helpers/dynamodb/truncateTable.js";
import { pathToFileURL } from "node:url";

const listingsTableName = process.env.DYNAMODB_TABLE_NAME ?? "microacquire-listings-test";
const tasksTableName = process.env.TASKS_TABLE_NAME ?? "micro-pe-tasks-test";

export const truncateTables = async () => {
  const client = createTestDynamoClient();
  await truncateTable(client, listingsTableName);
  await truncateTable(client, tasksTableName);
};

const isDirectRun =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  truncateTables().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
