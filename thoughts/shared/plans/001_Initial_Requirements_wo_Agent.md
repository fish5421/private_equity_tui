# EPIC A — Dev Harness & Deterministic Environment

### A1 — Local DynamoDB + seed fixtures

**User story:** As a developer/agent, I want a reproducible local DynamoDB environment with seeded fixtures so that integration tests run deterministically.

**Acceptance criteria**

* `npm run db:local` starts DynamoDB Local on port `8000`
* `npm run db:seed` creates table `microacquire-listings` and inserts ≥ 25 fixture listings
* `npm run test:integration` passes without AWS credentials or network

**Test steps**

1. `npm run db:local`
2. In another shell: `AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test NODE_ENV=test npm run db:seed`
3. `NODE_ENV=test npm run test:integration`
4. Verify test output includes “passed” and no live AWS calls.

---

### A2 — Frozen time utilities for deterministic metrics

**User story:** As a developer/agent, I want time to be controllable so that `daysOnMarket` and time‑based outputs don’t flake.

**Acceptance criteria**

* A shared helper `tests/utils/freezeTime.ts` can freeze to `2026-01-14T00:00:00Z`
* Metric tests that depend on `Date.now()` pass consistently

**Test steps**

1. `npm run test -- tests/metrics/daysOnMarket.test.ts`
2. Re-run twice; results must match exactly.

---

### A3 — Mock LLM provider + record/replay interface

**User story:** As a developer/agent, I want agent features to run in “mock mode” so tests never call a real model.

**Acceptance criteria**

* Env `PE_LLM_PROVIDER=mock` forces deterministic responses
* Mock responses stored in `tests/fixtures/llm/*.json`
* Agent unit tests pass with no network

**Test steps**

1. `PE_LLM_PROVIDER=mock npm run test -- tests/agent/*.test.ts`
2. Verify no outbound requests (optionally by running tests with network disabled).

---

# EPIC B — CLI Core (Scriptable Access Point)

### B1 — CLI bootstrap + help contract

**User story:** As a Principal and as the agent, I want a single `pe` command with discoverable subcommands.

**Acceptance criteria**

* `pe --help` prints command list
* `pe listings --help`, `pe prefs --help`, `pe tui --help` exist
* `pe --version` prints semver

**Test steps**

1. `npm run pe -- --help`
2. Assert output contains `listings`, `prefs`, `analysis`, `pipeline`, `report`, `tui`, `agent`.
3. `npm run test -- tests/cli/help-contract.test.ts` asserts stable help text snapshot.

---

### B2 — Global config + profiles

**User story:** As a user, I want a config file to set defaults (region, table, endpoint, output mode).

**Acceptance criteria**

* `pe config set dynamodb.endpoint http://localhost:8000`
* Config stored at `~/.pe/config.json` (or `XDG_CONFIG_HOME`)
* `pe config get dynamodb.endpoint` returns the saved value

**Test steps**

1. Run in temp HOME: `HOME=$(mktemp -d) npm run pe -- config set dynamodb.endpoint http://localhost:8000`
2. `HOME=... npm run pe -- config get dynamodb.endpoint --json | jq -r '.value'` equals URL.

---

### B3 — Output modes: json/table/text

**User story:** As a user and agent, I want stable machine output and readable human output.

**Acceptance criteria**

* `--json` outputs valid JSON only
* `--output table` prints a table (aligned columns)
* `--output text` prints a readable summary

**Test steps**

1. `npm run pe -- listings search --limit 3 --json | jq '.items | length'` equals `3`
2. `npm run pe -- listings search --limit 3 --output table` snapshot matches
3. `npm run test -- tests/cli/output-modes.test.ts`

---

# EPIC C — Listings: Search, Detail, Count (Reusing existing services)

### C1 — Search listings via existing service layer

**User story:** As an Analyst, I want to search listings by type and ranges to quickly find candidates.

**Implementation note (must reuse):** Call `listingsService.searchListings` from `src/services/listings.ts`.

**Acceptance criteria**

* `pe listings search` supports:

  * `--type SaaS`
  * `--min-price`, `--max-price`
  * `--min-profit`, `--max-profit`
  * `--min-revenue`, `--max-revenue`
  * `--verified`, `--recast`
  * `--locations "US,Canada"` (OR semantics)
* Results include derived fields in JSON: `cashOnCashReturn`, `irr5yrUnlevered`, `moic`, `dscr`, `daysOnMarket`

**Test steps**

1. Seed DB (Epic A1)
2. `npm run pe -- listings search --type SaaS --max-price 500000 --json > /tmp/out.json`
3. `jq '.items[0] | has("cashOnCashReturn") and has("dscr") and has("daysOnMarket")' /tmp/out.json` => `true`
4. `npm run test -- tests/cli/listings-search.test.ts`

---

### C2 — Fix computed-metric filtering (post-fetch)

**User story:** As an Analyst, I want filters on computed metrics (CoC, IRR, DSCR, MOIC, daysOnMarket) to be correct even though DynamoDB can’t filter them.

**Acceptance criteria**

* `pe listings search --min-coc 0.25` returns only items where `cashOnCashReturn >= 0.25`
* Pagination remains correct: requesting `--limit 20` returns 20 matching items (by fetching additional Dynamo pages until enough matches or exhausted)
* No DynamoDB filter expressions are used for computed metrics

**Test steps**

1. `npm run pe -- listings search --min-coc 0.25 --limit 10 --json | jq '.items | all(.cashOnCashReturn >= 0.25)'` => `true`
2. Run integration test: `npm run test:integration -- tests/integration/computed-filter-pagination.test.ts`
3. In that test, assert that the DynamoDB request filterExpression does not include computed fields (use a spy/mocked client).

---

### C3 — Listing detail view

**User story:** As an Analyst, I want to fetch a single listing by ID for deep review.

**Implementation note:** Use `getListingById` in `src/services/dynamodb/queries.ts`.

**Acceptance criteria**

* `pe listings show <id> --json` returns a single `ProcessedListing`
* Returns exit code `2` if not found
* Includes user preference fields (shortlist/dismiss/notes/tags)

**Test steps**

1. Pick fixture id `fixture-saas-001`
2. `npm run pe -- listings show fixture-saas-001 --json | jq -r '.id'` equals `fixture-saas-001`
3. `npm run pe -- listings show does-not-exist` exits `2`

---

### C4 — Count listings (fast)

**User story:** As a Principal, I want counts for a filter set without fetching full items.

**Implementation note:** Use `getListingsCount` in `src/services/dynamodb/queries.ts`.

**Acceptance criteria**

* `pe listings count --type SaaS --max-price 500000 --json` returns `{count: <number>}`
* Count matches the number you’d get by searching and counting items (for same *Dynamo‑filterable* criteria)

**Test steps**

1. `COUNT=$(npm run pe -- listings count --type SaaS --max-price 500000 --json | jq '.count')`
2. `SEARCH=$(npm run pe -- listings search --type SaaS --max-price 500000 --limit 9999 --json | jq '.items | length')`
3. Assert `COUNT == SEARCH` in integration test `tests/integration/count-vs-search.test.ts`

---

# EPIC D — Preferences & Notes (Shortlist, Dismiss, Tags)

### D1 — Shortlist / unshortlist

**User story:** As an Analyst, I want to shortlist deals and retrieve them later.

**Implementation note:** Use `UserPreferencesService.addToShortlist/removeFromShortlist` in `src/services/dynamodb/preferences.ts`.

**Acceptance criteria**

* `pe prefs shortlist <id>` sets `IsShortlisted=true`
* `pe prefs unshortlist <id>` sets `IsShortlisted=false`
* `pe listings show <id>` reflects changes

**Test steps**

1. `npm run pe -- prefs shortlist fixture-saas-001`
2. `npm run pe -- listings show fixture-saas-001 --json | jq '.isShortlisted'` => `true`
3. `npm run pe -- prefs unshortlist fixture-saas-001`
4. Verify `.isShortlisted` => `false`

---

### D2 — Dismiss / undismiss

**User story:** As an Analyst, I want to dismiss irrelevant listings so they stop showing up.

**Acceptance criteria**

* `pe prefs dismiss <id>` sets `IsDismissed=true` and clears shortlist
* `pe prefs undismiss <id>` sets `IsDismissed=false`
* By default, `pe listings search` excludes dismissed unless `--include-dismissed`

**Test steps**

1. Dismiss fixture
2. Search without include flag; ensure ID not present
3. Search with `--include-dismissed`; ensure ID present
4. Integration test `tests/integration/dismiss-visibility.test.ts`

---

### D3 — Notes and tags

**User story:** As an Analyst, I want notes/tags to capture investment context.

**Acceptance criteria**

* `pe prefs note <id> --text "…" ` saves `UserNotes`
* `pe prefs tag <id> --add "vertical:fintech" --add "status:reachout"`
* `pe prefs tag <id> --remove "status:reachout"`
* `pe listings show <id>` returns tags as array of strings

**Test steps**

1. `pe prefs note fixture-saas-001 --text "Strong retention. Need cohort data."`
2. `pe listings show … --json | jq -r '.userNotes'` contains substring
3. Tag add/remove assertions via integration test.

---

# EPIC E — Underwriting: Scenario Model + Saved Analysis

### E1 — Run a deterministic scenario analysis

**User story:** As an Analyst, I want to run a scenario model (leverage, hold period, exit multiple delta) and get IRR/MOIC/DSCR outputs.

**Acceptance criteria**

* `pe analysis run <id> --leverage 0.5 --hold 5 --exit-multiple-delta 0 --json`
  returns:

  * `irr`, `moic`, `dscr`, `cashOnCashReturn`, `paybackPeriod`
* For a deterministic fixture, metrics match expected values within tolerance.

**Test steps (example fixture values)**

1. Ensure fixture `fixture-saas-irr-001` exists with:

   * askingPrice=500000, annualProfit=100000, annualGrowth=0.10
2. Run `pe analysis run fixture-saas-irr-001 --leverage 0.5 --hold 5 --exit-multiple-delta 0 --json`
3. Assert in test:

   * `cashOnCashReturn ≈ 0.2`
   * `paybackPeriod ≈ 5.0`
   * `moic ≈ 1.7`
   * `dscr ≈ 1.6439`
   * `irr ≈ 0.2497`
4. Use `toBeCloseTo` with 3 decimals to avoid floating drift.

---

### E2 — Save and retrieve analysis to DynamoDB

**User story:** As an Analyst, I want to save scenario results onto the listing for future reference.

**Implementation note:** Use `UserPreferencesService.saveAnalysisResults/getAnalysisResults` in `src/services/dynamodb/preferences.ts`.

**Acceptance criteria**

* `pe analysis save <id> --params … --json` persists under `LastAnalysis`
* `pe analysis get <id> --json` returns saved analysis
* Saved analysis includes `savedAt` timestamp

**Test steps**

1. Run analysis; save it
2. Fetch it; assert `parameters` and `results` present
3. Verify `savedAt` is ISO timestamp (regex).

---

# EPIC F — TUI Foundation (Ink UI Shell)

> Ink provides React-style component rendering in terminal and uses Yoga for Flexbox layouts. ([GitHub][1])
> Testing must use ink-testing-library (`render`, `stdin.write`, `stdout.lastFrame`). ([GitHub][3])

### F1 — TUI entrypoint + navigation shell

**User story:** As a Principal, I want to launch `pe tui` and navigate between main sections.

**Acceptance criteria**

* `pe tui` starts without crashing
* Top nav includes: `Sourcing`, `Pipeline`, `Analysis`, `Reports`, `Agent`
* Keyboard shortcuts:

  * `1..5` switch tabs
  * `q` quits

**Test steps**

* **Ink unit test**:

  1. `render(<App/>)`
  2. `expect(stdout.lastFrame()).toContain("Sourcing")`
  3. `stdin.write("2")`; assert Pipeline tab header visible
  4. `stdin.write("q")`; assert `unmount` triggered (or app exit state)
* Snapshot `stdout.lastFrame()` for each tab.

---

### F2 — Global status bar (data + mode)

**User story:** As a user, I want to always see which DB endpoint/profile I’m on and whether I’m in mock/real mode.

**Acceptance criteria**

* Status bar shows:

  * active profile name
  * DynamoDB endpoint
  * cache status (on/off)
  * LLM provider (mock/real)
* Visible in all tabs

**Test steps**

* Render with config context and snapshot the last frame.

---

### F3 — Loading / error / empty states

**User story:** As a user, I want clear feedback when data is loading or unavailable.

**Acceptance criteria**

* When query in flight: show spinner + “Loading listings…”
* When DB unreachable: show error panel with retry hint
* When no results: show “No results” + suggested filter changes

**Test steps**

* Component tests with mocked service layer:

  * success empty array
  * throw connection error
  * delayed promise for loading state

---

# EPIC G — TUI Listings (Sourcing workflow)

### G1 — Listings table view with sort + paging

**User story:** As an Analyst, I want a sortable table of listings with key metrics.

**Acceptance criteria**

* Table columns (MVP): Title, Type, Asking, Profit, CoC, IRR, DSCR, Days, Status
* Arrow keys move selection
* `Enter` opens detail pane
* `n/p` for next/previous page

**Test steps**

* Ink tests using fixtures:

  1. render sourcing view with 10 items
  2. snapshot includes column headers
  3. `stdin.write("\u001B[B")` (down arrow) updates selected row indicator
  4. `stdin.write("\r")` (enter) opens detail header containing listing title

---

### G2 — Filters drawer (type + ranges + computed metrics)

**User story:** As an Analyst, I want to filter interactively, including computed metrics.

**Acceptance criteria**

* `f` toggles filter drawer
* Filters include:

  * type multiselect
  * price/profit/revenue ranges
  * computed filters: min/max CoC, IRR, DSCR, MOIC, daysOnMarket
* Applying filters updates result count and table

**Test steps**

* Ink tests:

  1. open drawer: `stdin.write("f")`; assert “Filters” visible
  2. set minCoC to 0.25 (simulate input)
  3. apply: `stdin.write("\r")`
  4. assert all displayed rows have CoC >= 0.25 by parsing `stdout.lastFrame()` for known fixture rows
* Integration test ensures CLI call uses post-fetch filter logic (Epic C2).

---

### G3 — Listing detail pane (with preference actions)

**User story:** As an Analyst, I want to see details and take actions (shortlist/dismiss/notes) without leaving the screen.

**Acceptance criteria**

* Detail pane shows:

  * full description (scrollable)
  * key metrics + badges (verified/recast/removed)
  * preference status (shortlisted/dismissed)
* Hotkeys:

  * `s` shortlist toggle
  * `d` dismiss toggle
  * `e` edit notes
  * `t` edit tags

**Test steps**

* Ink tests with mocked CLI adapter:

  1. open detail
  2. `stdin.write("s")` calls shortlist action; UI updates badge to “Shortlisted”
  3. verify mock was called with `pe prefs shortlist <id>` command

---

# EPIC H — Agent Orchestration (Claude skill uses CLI)

### H1 — Agent “chat” panel that can call CLI tools

**User story:** As a Principal, I want to ask in natural language and have the system run the right CLI commands and summarize results.

**Acceptance criteria**

* Agent panel accepts user input
* In mock mode (`PE_LLM_PROVIDER=mock`), the agent:

  * receives prompt
  * emits a plan (“I will run: pe listings search …”)
  * executes CLI calls via internal adapter
  * displays a final answer with citations to listing IDs
* Guardrail: if action is mutating (shortlist/dismiss/save), require explicit confirmation unless `PE_AGENT_AUTO_APPROVE=1`

**Test steps**

1. `PE_LLM_PROVIDER=mock npm run pe -- agent --prompt "Show SaaS under 500k with CoC>25%" --json`
2. Assert JSON output contains:

   * `plannedCommands` includes `pe listings search …`
   * `executedCommands` list matches
   * `finalAnswer` contains at least 3 listing IDs
3. TUI test: render agent pane, simulate input, snapshot final answer.

---

### H2 — “Explainability”: show command trace + raw JSON

**User story:** As an Analyst, I want to inspect exactly what the agent did.

**Acceptance criteria**

* Agent output includes a collapsible “Command Trace”
* User can toggle raw JSON for last command (`x`)

**Test steps**

* Ink tests:

  1. run agent with mock response
  2. `stdin.write("x")` shows raw JSON panel
  3. snapshot includes `"schemaVersion"` field.

---

# EPIC I — Pipeline & Due Diligence

### I1 — Pipeline stages persisted locally

**User story:** As a Principal, I want to track stage per listing (New, Contacted, NDA, LOI, Diligence, Closed/Lost) even if the listing disappears from marketplace.

**Acceptance criteria**

* `pe pipeline set-stage <id> --stage NDA`
* Pipeline stored locally (SQLite or JSON) at `~/.pe/pipeline.db` (offline-first)
* `pe pipeline list --stage NDA --json` returns items with lastUpdated

**Test steps**

1. Temp HOME run:

   * set stage
   * list stage
2. Assert returned JSON includes the ID and stage.

---

### I2 — Due diligence checklist templates + per-deal execution

**User story:** As an Analyst, I want a standardized diligence checklist I can run and mark complete.

**Acceptance criteria**

* `pe pipeline checklist init <id> --template saas-basic`
* `pe pipeline checklist status <id>` shows tasks with states (todo/doing/done/blocked)
* `pe pipeline checklist complete <id> --task "Verify churn cohorts"`

**Test steps**

1. Initialize checklist
2. Mark a task done
3. Assert status returns that task as `done`

---

# EPIC J — Reports & Exports (shareable artifacts)

### J1 — Investment memo generation (non-LLM + LLM optional)

**User story:** As a Principal, I want a consistent memo format I can export as Markdown.

**Acceptance criteria**

* `pe report memo <id> --format md` writes `./out/<id>-memo.md`
* Memo contains:

  * Deal summary
  * Key metrics
  * Risks & mitigations
  * Diligence status
  * Scenario analysis (latest saved)
* In mock LLM mode, “market/competition” sections come from fixtures

**Test steps**

1. Save analysis for listing
2. Generate memo
3. `grep` expected headings in the markdown file
4. Snapshot test for memo content (with stable ordering).

---

### J2 — CSV export for shortlist/pipeline

**User story:** As Ops, I want to export my shortlist to CSV for external sharing.

**Acceptance criteria**

* `pe report export --shortlist --format csv --out shortlist.csv`
* CSV has header row and one row per shortlisted deal

**Test steps**

1. Shortlist 2 fixtures
2. Export CSV
3. Assert line count == 3 (header + 2)

---

# EPIC K — Observability, Safety, and Quality Gates

### K1 — Audit log for all mutations

**User story:** As a Principal, I want an audit trail so changes can be explained and undone.

**Acceptance criteria**

* Every mutating command writes an entry (local append-only log):

  * timestamp, actor (human/agent), command, before/after summary
* `pe audit tail --limit 20` shows latest entries

**Test steps**

1. Shortlist a deal
2. Tail audit log
3. Assert entry includes command name and id.

---

### K2 — Visual regression baseline for top 3 screens (hardening)

**User story:** As a product team, we want to prevent UI regressions in the terminal layout.

**Acceptance criteria**

* Visual baselines exist for:

  * Sourcing table
  * Listing detail
  * Agent panel
* `npm run test:visual` runs pixel diffs using `ink-visual-testing` presets ([GitHub][4])

**Test steps**

1. `npm run test:visual`
2. Ensure it exits 0 and produces no diffs
3. If intentional UI change, update baselines via documented script.

---

### K3 — E2E key flows via pseudo-terminal (hardening)

**User story:** As QA/engineering, we want confidence the packaged TUI responds to real key input.

**Acceptance criteria**

* E2E test uses `node-pty` to:

  * spawn `pe tui`
  * send keystrokes
  * assert output transitions ([GitHub][5])

**Test steps**

1. `npm run test:e2e -- tests/e2e/tui-navigation.pty.test.ts`
2. Assert it navigates from Sourcing → Pipeline and exits on `q`.


## 10) Definition of Done (applies to every story)

A story is done when:

1. Acceptance criteria met
2. Automated tests exist and pass (`unit`, `integration`, and `ink` snapshot as applicable)
3. `--json` output schema is documented (README + typed interface)
4. No network calls in CI tests (unless explicitly marked and isolated)
5. Audit logging added for any mutation
6. Agent can exercise the feature via CLI with deterministic mock mode

---
