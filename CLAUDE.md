# Claude Code Instructions

This file is automatically read by Claude Code at session start.

## Project Overview

**private-equity-tui** - A terminal UI application for managing private equity deal flow, built with Ink (React for CLI) and DynamoDB.

## Before Writing Code

### Validate the Test Harness

Before writing any integration tests or working with the data layer, validate the environment:

```bash
pnpm test:harness
```

This checks:
- Docker is running
- DynamoDB Local container is up
- Tables exist with correct schema
- Read/write operations work

**If this fails**, fix the environment before proceeding.

### Prerequisites

- Docker Desktop must be running
- Node.js 20+
- pnpm

## Project Structure

```
src/
  mcp/           # MCP tools for AI assistant integration
  services/      # Business logic and repositories
  tui/           # Ink components and screens
scripts/
  test/          # Test utilities and setup scripts
tests/
  unit/          # Fast, isolated tests (no DB)
  integration/   # Tests against DynamoDB Local
  ui/            # Ink component tests
  helpers/       # Shared test utilities
  factories/     # Test data factories
thoughts/
  shared/
    plans/       # Implementation plans
```

## DynamoDB Patterns

### Table Schema

All tables use single-table design with composite keys:
- **PK** (Partition Key): `{ENTITY}#{id}` (e.g., `BUSINESS#123`)
- **SK** (Sort Key): `{TYPE}#{id}` (e.g., `METADATA#123`)

### GSI1 (Type Index)

For querying by type:
- **GSI1_PK**: `TYPE#{type}` (e.g., `TYPE#saas`)
- **GSI1_SK**: `BUSINESS#{id}`

### Test Tables

| Table | Purpose |
|-------|---------|
| `microacquire-listings-test` | Business listings with GSI1 |
| `micro-pe-tasks-test` | Task management |

## Testing Conventions

### Running Tests

```bash
# Validate environment first
pnpm test:harness

# Run specific test suites
pnpm test:unit        # Fast, no DB required
pnpm test:integration # Requires Docker + DynamoDB
pnpm test:ui          # Ink component tests

# Run all tests
pnpm test
```

### Writing Tests

1. **Unit tests** go in `tests/unit/` - no external dependencies
2. **Integration tests** go in `tests/integration/` - use real DynamoDB Local
3. **UI tests** go in `tests/ui/` - use mock tool client

### Test Data Factories

Use factories for deterministic test data:

```typescript
import { taskFactory, resetTaskFactory } from "../factories/taskFactory";
import { listingFactory, resetListingFactory } from "../factories/listingFactory";

// Reset before tests that need deterministic IDs
beforeEach(() => {
  resetTaskFactory();
});
```

### Cleanup Pattern

Integration tests must clean up after themselves:

```typescript
import { truncateTable } from "../helpers/dynamodb/truncateTable";

afterEach(async () => {
  await truncateTable("microacquire-listings-test");
});
```

## Docker Commands

```bash
pnpm db:local       # Start DynamoDB Local
pnpm dynamodb:down  # Stop DynamoDB Local
```

## Common Issues

### "Docker is not running"
Start Docker Desktop and wait for it to fully initialize.

### "ECONNREFUSED" errors
DynamoDB Local isn't ready. Run `pnpm test:harness` to diagnose.

### Table already exists
This is fine - `createTestTables` is idempotent.

## See Also

- [AGENTS.md](./AGENTS.md) - General agent instructions
- [thoughts/shared/plans/](./thoughts/shared/plans/) - Implementation plans
