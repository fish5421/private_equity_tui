import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { seedListings } from "../../scripts/db/seed.js";
import { runScenarioAnalysis } from "../../src/services/analysis.js";
import { UserPreferencesService } from "../../src/services/dynamodb/preferences.js";
import { createTestDynamoClient } from "../helpers/dynamodb/client.js";
import { truncateTable } from "../helpers/dynamodb/truncateTable.js";

const listingsTableName = process.env.DYNAMODB_TABLE_NAME ?? "microacquire-listings-test";
const tasksTableName = process.env.TASKS_TABLE_NAME ?? "micro-pe-tasks-test";

const client = createTestDynamoClient();

beforeEach(async () => {
  await seedListings();
});

afterEach(async () => {
  await truncateTable(client, listingsTableName);
  await truncateTable(client, tasksTableName);
});

describe("UserPreferencesService analysis", () => {
  it("saves and retrieves analysis results", async () => {
    const preferences = new UserPreferencesService({
      client,
      tableName: listingsTableName,
      now: () => new Date("2026-02-01T12:00:00Z")
    });

    const params = {
      leverage: 0.5,
      holdPeriodYears: 5,
      exitMultipleDelta: 0
    };

    const scenario = await runScenarioAnalysis("saas-001", params, { client });

    expect(scenario).not.toBeNull();
    if (!scenario) {
      throw new Error("Expected scenario analysis to return data");
    }

    const metrics = {
      irr: scenario.irr,
      moic: scenario.moic,
      dscr: scenario.dscr,
      cashOnCashReturn: scenario.cashOnCashReturn,
      paybackPeriod: scenario.paybackPeriod
    };

    const saved = await preferences.saveAnalysisResults("saas-001", params, metrics);

    expect(saved.savedAt).toBe("2026-02-01T12:00:00.000Z");

    const fetched = await preferences.getAnalysisResults("saas-001");

    expect(fetched).not.toBeNull();
    if (!fetched) {
      throw new Error("Expected saved analysis to be returned");
    }

    expect(fetched.params).toEqual(params);
    expect(fetched.results).toEqual(metrics);
    expect(fetched.savedAt).toBe("2026-02-01T12:00:00.000Z");
  });

  it("returns null when no analysis is saved", async () => {
    const preferences = new UserPreferencesService({
      client,
      tableName: listingsTableName
    });

    const fetched = await preferences.getAnalysisResults("saas-002");

    expect(fetched).toBeNull();
  });
});
