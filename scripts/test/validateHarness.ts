#!/usr/bin/env tsx

import { execSync } from "child_process";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, GetCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { waitForDynamoDB } from "./waitForDynamoDB.js";
import { createTestTables } from "./createTestTables.js";

const DYNAMODB_ENDPOINT = "http://localhost:8000";
const TEST_TABLE = "microacquire-listings-test";

function logStep(message: string) {
  console.log(`\n🔍 ${message}...`);
}

function logSuccess(message: string) {
  console.log(`✓ ${message}`);
}

function logError(message: string) {
  console.error(`✗ ${message}`);
}

function logFinal(success: boolean) {
  console.log("\n" + "━".repeat(40));
  if (success) {
    console.log("✅ Harness validated. Ready to write tests.");
  } else {
    console.log("❌ Harness validation failed. See errors above.");
  }
  console.log("━".repeat(40) + "\n");
}

function isContainerRunning(namePattern: string): boolean {
  try {
    const output = execSync("docker ps --format '{{.Names}}'", { encoding: "utf-8" });
    return output.split("\n").some((name) => name.includes(namePattern));
  } catch {
    return false;
  }
}

function createDocClient(): DynamoDBDocumentClient {
  const client = new DynamoDBClient({
    endpoint: DYNAMODB_ENDPOINT,
    region: "us-east-1",
    credentials: { accessKeyId: "test", secretAccessKey: "test" },
  });
  return DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true },
  });
}

async function main() {
  let success = true;

  try {
    // Step 1: Check Docker
    logStep("Checking Docker");
    try {
      execSync("docker info", { stdio: "pipe" });
      logSuccess("Docker is running");
    } catch {
      logError("Docker is not running. Please start Docker Desktop.");
      process.exit(1);
    }

    // Step 2: Check/Start DynamoDB container
    logStep("Checking DynamoDB Local container");
    const containerRunning = isContainerRunning("dynamodb-local");
    if (containerRunning) {
      logSuccess("DynamoDB Local container is running");
    } else {
      console.log("  Starting DynamoDB Local...");
      execSync("docker compose up -d dynamodb-local", { stdio: "pipe", cwd: process.cwd() });
      logSuccess("DynamoDB Local container started");
    }

    // Step 3: Wait for DynamoDB to be ready
    logStep("Waiting for DynamoDB to respond");
    await waitForDynamoDB({ endpoint: DYNAMODB_ENDPOINT });
    logSuccess(`DynamoDB Local is ready (${DYNAMODB_ENDPOINT})`);

    // Step 4: Create test tables
    logStep("Creating test tables");
    await createTestTables();
    logSuccess(`Table ${TEST_TABLE} exists`);

    // Step 5: Test write operation
    logStep("Testing write operation");
    const docClient = createDocClient();
    const testItem = {
      PK: "TEST#harness-validation",
      SK: "VALIDATION#001",
      createdAt: new Date().toISOString(),
      purpose: "harness-validation",
    };
    await docClient.send(new PutCommand({ TableName: TEST_TABLE, Item: testItem }));
    logSuccess("Successfully wrote test item");

    // Step 6: Test read operation
    logStep("Testing read operation");
    const result = await docClient.send(
      new GetCommand({
        TableName: TEST_TABLE,
        Key: { PK: testItem.PK, SK: testItem.SK },
      })
    );
    if (result.Item?.purpose === "harness-validation") {
      logSuccess("Successfully read test item");
    } else {
      throw new Error("Read item does not match written item");
    }

    // Step 7: Cleanup
    logStep("Cleaning up");
    await docClient.send(
      new DeleteCommand({
        TableName: TEST_TABLE,
        Key: { PK: testItem.PK, SK: testItem.SK },
      })
    );
    logSuccess("Test item deleted");
  } catch (error) {
    success = false;
    logError(error instanceof Error ? error.message : String(error));
  }

  logFinal(success);
  process.exit(success ? 0 : 1);
}

main();
