# Private Equity TUI - Test Harness

This repo is intentionally small and focused on a deterministic testing harness for:
- core logic (unit tests)
- DynamoDB Local repositories (integration tests)
- Ink UI rendering (UI tests)

## Quick start

```bash
pnpm install
pnpm db:local
pnpm test
```

## Commands

```bash
pnpm typecheck
pnpm test:unit
pnpm test:integration
pnpm test:ui
pnpm test
pnpm db:local
pnpm dynamodb:down
pnpm test:db:setup
pnpm test:db:truncate
```

## Test layout

- `tests/unit/**.test.ts`
- `tests/integration/**.test.ts`
- `tests/ui/**.test.tsx`
- `tests/helpers/**`
- `tests/factories/**`

Snapshots live in `tests/ui/__snapshots__`.
