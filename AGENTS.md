# Agent Instructions

Instructions for AI coding assistants working on this project.

## First Steps

### 1. Validate Environment

Before making changes that involve the data layer or tests:

```bash
pnpm test:harness
```

**Do not proceed if this fails.** Fix the environment first.

### 2. Understand the Stack

| Layer | Technology |
|-------|------------|
| Runtime | Node.js 20+ |
| Package Manager | pnpm |
| Language | TypeScript (strict) |
| UI Framework | Ink (React for CLI) |
| Database | DynamoDB (Local for dev/test) |
| Testing | Vitest |
| Containerization | Docker |

### 3. Read the Plan

Check `thoughts/shared/plans/` for any active implementation plans before starting work.

## Development Workflow

### Environment Setup

```bash
# Install dependencies
pnpm install

# Start DynamoDB Local (requires Docker)
pnpm db:local

# Validate harness
pnpm test:harness

# When done
pnpm dynamodb:down
```

### Test Commands

| Command | Purpose | Requires Docker |
|---------|---------|-----------------|
| `pnpm test:harness` | Validate test environment | Yes |
| `pnpm test:unit` | Run unit tests | No |
| `pnpm test:integration` | Run integration tests | Yes |
| `pnpm test:ui` | Run UI component tests | No |
| `pnpm test:visual` | Run TUI visual diff tests | No |
| `pnpm test:e2e` | Run TUI pseudo-terminal E2E tests | No |
| `pnpm test` | Run all tests | Yes |

### Type Checking

```bash
pnpm typecheck
```

## Code Conventions

### File Organization

- **Source code**: `src/`
- **Tests**: `tests/` (mirrors `src/` structure)
- **Scripts**: `scripts/`
- **Documentation**: `thoughts/shared/`

### Naming

| Type | Convention | Example |
|------|------------|---------|
| Files | camelCase | `taskRepository.ts` |
| Components | PascalCase | `TaskScreen.tsx` |
| Tests | `*.test.ts` | `taskRepository.test.ts` |
| Factories | `*Factory.ts` | `taskFactory.ts` |

### DynamoDB Keys

Use single-table design:

```typescript
// Primary Key
PK: "BUSINESS#123"
SK: "METADATA#123"

// GSI1 (Type Index)
GSI1_PK: "TYPE#saas"
GSI1_SK: "BUSINESS#123"
```

### Listing Preferences

- Listing preference attributes live on the listing item (`IsShortlisted`, `IsDismissed`, `UserNotes`, `UserTags`) and are mapped to camelCase in `toListing`.
- `UserPreferencesService` accepts a `now` option for deterministic timestamps when saving analysis results.

### Test Patterns

```typescript
// Unit test - no external dependencies
describe("myFunction", () => {
  it("should do something", () => {
    expect(myFunction(input)).toBe(expected);
  });
});

// Integration test - uses DynamoDB Local
describe("MyRepository", () => {
  afterEach(async () => {
    await truncateTable("table-name");
  });

  it("should persist data", async () => {
    // Uses real DynamoDB Local
  });
});
```

### CLI

- CLI entrypoint lives at `src/cli/index.ts` and is executed via `bin/pe.js` using `node --import tsx`.
- Local pipeline stages are stored at `~/.pe/pipeline.db` as JSON (uses `XDG_CONFIG_HOME` when set).
- Audit log entries are stored at `~/.pe/audit.log` (uses `XDG_CONFIG_HOME` when set).

### TUI

- Prefer injecting service clients into TUI screens via props so UI tests can mock data sources (e.g., `listingsClient`).
- Keep Ink UI tests single-threaded (`vitest.ui.config.ts` sets `threads: false`) to avoid input event collisions; `renderInk` auto-unmounts after each test.
- When using `useInput` hotkeys gated on an input buffer, keep any refs in sync immediately to avoid stale values.

## Planning

### Creating Plans

Plans go in `thoughts/shared/plans/` with naming convention:
```
NNN-short-description.md
```

Example: `001-test-harness-validation.md`

### Plan Structure

Plans should include:
- Objective
- Success criteria
- Deliverables (files to create/modify)
- Implementation steps
- Verification steps

## Guardrails

### Do

- Run `pnpm test:harness` before integration work
- Use factories for test data
- Clean up test data with `truncateTable`
- Keep integration tests single-threaded to avoid DynamoDB Local table contention
- Follow existing patterns in the codebase
- Check for existing plans before starting work
- Use `PE_LLM_PROVIDER=mock` (optionally `PE_LLM_FIXTURES_DIR`) to load fixture responses from `tests/fixtures/llm` when testing agent features

### Don't

- Skip environment validation
- Commit `.dynamodb/` directory
- Write integration tests without cleanup
- Create new patterns when existing ones work
- Ignore TypeScript errors

## Troubleshooting

### Docker Issues

```bash
# Check if Docker is running
docker info

# Check running containers
docker ps

# Restart DynamoDB Local
pnpm dynamodb:down && pnpm db:local
```

### DynamoDB Connection Issues

```bash
# Full reset
pnpm dynamodb:down
rm -rf .dynamodb
pnpm db:local
pnpm test:harness
```

### Test Failures

1. Run `pnpm test:harness` first
2. Check if the right test suite is running
3. Ensure factories are reset in `beforeEach`
4. Verify table cleanup in `afterEach`

### TSX IPC Issues

If `tsx` fails with EPERM on IPC sockets, run scripts with `node --import tsx` instead.

### PTY/E2E Gotchas

- If `node-pty` throws `posix_spawnp failed`, ensure its `spawn-helper` binary is executable (the E2E test will try to `chmod` it).

### ESM/Ink Gotchas

- NodeNext builds require explicit `.js` extensions on relative imports.
- Ink UI tests should use the custom renderer in `tests/helpers/ink/render.ts`; `ink-testing-library` fails under ESM because it `require()`s Ink (TLA) and stdin must expose `ref`/`unref`.
- For Ink UI tests, send arrow key presses with escape sequences (`\u001b[A`/`\u001b[B`) via stdin.

## References

- [CLAUDE.md](./CLAUDE.md) - Claude Code specific instructions
- [thoughts/shared/plans/](./thoughts/shared/plans/) - Implementation plans
- [tests/helpers/](./tests/helpers/) - Test utilities documentation
