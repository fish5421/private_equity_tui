# Plan: Test Harness Validation Setup

**Created:** 2026-01-13
**Status:** Pending Approval
**Objective:** Create minimal infrastructure validation that proves the test environment works before building features.

---

## Context

This is a greenfield project. We need to establish that the development environment (Docker + DynamoDB Local) is correctly configured before an agentic coding assistant (or developer) begins building features with tests.

**What we're building:** A harness validation script (`pnpm test:harness`)
**What we're NOT building:** A test suite runner (tests will come with features)

---

## Success Criteria

After implementation, running `pnpm test:harness` will:
1. Verify Docker is running
2. Verify DynamoDB Local container is up (or start it)
3. Wait for DynamoDB to be ready to accept connections
4. Create the test table with correct schema
5. Perform a write operation
6. Perform a read operation
7. Clean up and report success/failure

---

## Deliverables

| # | File | Action | Description |
|---|------|--------|-------------|
| 1 | `.gitignore` | Modify | Add `.dynamodb/` to prevent Docker volume data in repo |
| 2 | `scripts/test/waitForDynamoDB.ts` | Create | Health check utility with retry logic |
| 3 | `scripts/test/validateHarness.ts` | Create | Main harness validation script |
| 4 | `package.json` | Modify | Add `test:harness` script |

---

## Implementation Details

### Step 1: Update .gitignore

**File:** `.gitignore`
**Action:** Append entry

```gitignore
# DynamoDB Local data (Docker volume)
.dynamodb/
```

**Rationale:** The Docker Compose mounts `.dynamodb/` as a volume for data persistence. This should not be committed.

---

### Step 2: Create waitForDynamoDB.ts

**File:** `scripts/test/waitForDynamoDB.ts`
**Action:** Create new file

**Purpose:** Poll DynamoDB Local endpoint until it responds successfully.

**Implementation:**
```typescript
import { DynamoDBClient, ListTablesCommand } from "@aws-sdk/client-dynamodb";

interface WaitOptions {
  endpoint?: string;
  maxRetries?: number;
  retryDelayMs?: number;
}

const DEFAULT_OPTIONS: Required<WaitOptions> = {
  endpoint: "http://localhost:8000",
  maxRetries: 30,
  retryDelayMs: 1000,
};

export async function waitForDynamoDB(options?: WaitOptions): Promise<boolean> {
  const config = { ...DEFAULT_OPTIONS, ...options };

  const client = new DynamoDBClient({
    endpoint: config.endpoint,
    region: "us-east-1",
    credentials: { accessKeyId: "test", secretAccessKey: "test" },
  });

  for (let attempt = 1; attempt <= config.maxRetries; attempt++) {
    try {
      await client.send(new ListTablesCommand({}));
      return true;
    } catch (error) {
      if (attempt === config.maxRetries) {
        throw new Error(`DynamoDB not ready after ${config.maxRetries} attempts`);
      }
      await sleep(config.retryDelayMs);
    }
  }

  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
```

**Key Design Decisions:**
- Default 30 retries at 1s intervals = 30s max wait
- Uses ListTablesCommand as lightweight health check
- Throws on failure (caller decides how to handle)
- Configurable for different environments

---

### Step 3: Create validateHarness.ts

**File:** `scripts/test/validateHarness.ts`
**Action:** Create new file

**Purpose:** Orchestrate full harness validation with clear output.

**Implementation Outline:**

```typescript
#!/usr/bin/env tsx

import { execSync, spawn } from "child_process";
import { DynamoDBClient, ListTablesCommand } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, GetCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { waitForDynamoDB } from "./waitForDynamoDB";
import { createTestTables } from "./createTestTables";

// Configuration
const DYNAMODB_ENDPOINT = "http://localhost:8000";
const TEST_TABLE = "microacquire-listings-test";

// Logging helpers
function logStep(message: string) { console.log(`\n🔍 ${message}...`); }
function logSuccess(message: string) { console.log(`✓ ${message}`); }
function logError(message: string) { console.error(`✗ ${message}`); }
function logFinal(success: boolean) {
  console.log("\n" + "━".repeat(40));
  if (success) {
    console.log("✅ Harness validated. Ready to write tests.");
  } else {
    console.log("❌ Harness validation failed. See errors above.");
  }
  console.log("━".repeat(40) + "\n");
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
    const containerRunning = isContainerRunning("dynamodb");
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
    const result = await docClient.send(new GetCommand({
      TableName: TEST_TABLE,
      Key: { PK: testItem.PK, SK: testItem.SK },
    }));
    if (result.Item?.purpose === "harness-validation") {
      logSuccess("Successfully read test item");
    } else {
      throw new Error("Read item does not match written item");
    }

    // Step 7: Cleanup
    logStep("Cleaning up");
    await docClient.send(new DeleteCommand({
      TableName: TEST_TABLE,
      Key: { PK: testItem.PK, SK: testItem.SK },
    }));
    logSuccess("Test item deleted");

  } catch (error) {
    success = false;
    logError(error instanceof Error ? error.message : String(error));
  }

  logFinal(success);
  process.exit(success ? 0 : 1);
}

function isContainerRunning(namePattern: string): boolean {
  try {
    const output = execSync("docker ps --format '{{.Names}}'", { encoding: "utf-8" });
    return output.split("\n").some(name => name.includes(namePattern));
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

main();
```

**Key Design Decisions:**
- Exits with code 1 on failure (CI/CD friendly)
- Visual output with emojis for quick scanning
- Each step isolated so failures are clear
- Cleans up test data (doesn't pollute DB)
- Reuses existing `createTestTables` function

---

### Step 4: Update package.json

**File:** `package.json`
**Action:** Add script

```json
{
  "scripts": {
    "test:harness": "tsx scripts/test/validateHarness.ts"
  }
}
```

---

## Verification

After implementation, run:

```bash
pnpm test:harness
```

Expected output on success:
```
🔍 Checking Docker...
✓ Docker is running

🔍 Checking DynamoDB Local container...
✓ DynamoDB Local container is running

🔍 Waiting for DynamoDB to respond...
✓ DynamoDB Local is ready (localhost:8000)

🔍 Creating test tables...
✓ Table microacquire-listings-test exists

🔍 Testing write operation...
✓ Successfully wrote test item

🔍 Testing read operation...
✓ Successfully read test item

🔍 Cleaning up...
✓ Test item deleted

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
✅ Harness validated. Ready to write tests.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

---

## Dependencies

Existing dependencies required (should already be in package.json):
- `@aws-sdk/client-dynamodb`
- `@aws-sdk/lib-dynamodb`
- `tsx` (for running TypeScript scripts)

---

## Files Not Modified

These existing files remain unchanged:
- `docker-compose.yml` - Already correctly configured
- `scripts/test/createTestTables.ts` - Reused as-is
- `tests/helpers/*` - Not needed for harness validation
- `vitest.*.config.ts` - Not needed for harness validation

---

## Future Considerations (Out of Scope)

These are noted but NOT part of this plan:
- Watch mode scripts (`test:unit:watch`, etc.)
- Coverage configuration
- Query monitoring/slow query logging
- CI/CD pipeline integration

These will be addressed as features are built and actual tests are written.

---

## Rollback

If issues arise, the changes are minimal and reversible:
1. Remove `scripts/test/waitForDynamoDB.ts`
2. Remove `scripts/test/validateHarness.ts`
3. Remove `test:harness` from package.json scripts
4. Remove `.dynamodb/` from .gitignore (optional, recommended to keep)
