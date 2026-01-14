import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seedListings } from "../../scripts/db/seed.js";
import { listingsService } from "../../src/services/listings.js";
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

describe("listingsService.searchListings", () => {
  it("filters seeded listings and adds derived metrics", async () => {
    const results = await listingsService.searchListings(
      {
        types: ["SaaS"],
        minPrice: 350000,
        maxPrice: 400000,
        minProfit: 70000,
        maxProfit: 86000,
        minRevenue: 180000,
        maxRevenue: 224000
      },
      {
        client,
        now: () => new Date("2026-01-14T00:00:00Z")
      }
    );

    expect(results).toHaveLength(3);

    for (const listing of results) {
      expect(listing.type).toBe("SaaS");
      expect(listing.askingPrice).toBeGreaterThanOrEqual(350000);
      expect(listing.askingPrice).toBeLessThanOrEqual(400000);
      expect(listing.annualProfit).toBeGreaterThanOrEqual(70000);
      expect(listing.annualProfit).toBeLessThanOrEqual(86000);
      expect(listing.annualRevenue).toBeGreaterThanOrEqual(180000);
      expect(listing.annualRevenue).toBeLessThanOrEqual(224000);

      const expectedCashOnCash = listing.annualProfit / listing.askingPrice;
      const expectedMoic =
        (listing.annualProfit * 5 + listing.askingPrice) / listing.askingPrice;
      const expectedIrr = Math.pow(expectedMoic, 1 / 5) - 1;
      const expectedDscr = listing.annualProfit / (listing.askingPrice * 0.1);

      expect(listing.cashOnCashReturn).toBeCloseTo(expectedCashOnCash, 6);
      expect(listing.moic).toBeCloseTo(expectedMoic, 6);
      expect(listing.irr5yrUnlevered).toBeCloseTo(expectedIrr, 6);
      expect(listing.dscr).toBeCloseTo(expectedDscr, 6);
      expect(listing.daysOnMarket).toBeGreaterThanOrEqual(0);
    }
  });

  it("excludes dismissed listings by default and includes them when requested", async () => {
    const preferences = new UserPreferencesService({
      client,
      tableName: listingsTableName
    });

    await preferences.dismissListing("saas-001");

    const defaultResults = await listingsService.searchListings(
      {},
      {
        client,
        now: () => new Date("2026-01-14T00:00:00Z")
      }
    );

    expect(defaultResults.map((listing) => listing.id)).not.toContain("saas-001");

    const includeDismissedResults = await listingsService.searchListings(
      { includeDismissed: true },
      {
        client,
        now: () => new Date("2026-01-14T00:00:00Z")
      }
    );

    expect(includeDismissedResults.map((listing) => listing.id)).toContain("saas-001");
  });

  it("applies computed metric filters and paginates to fill the limit", async () => {
    const sendSpy = vi.fn(client.send.bind(client));
    const spyClient = { send: sendSpy } as unknown as DynamoDBDocumentClient;

    const results = await listingsService.searchListings(
      {
        minCoc: 0.23,
        limit: 20
      },
      {
        client: spyClient,
        now: () => new Date("2026-01-14T00:00:00Z"),
        scanLimit: 5
      }
    );

    expect(results).toHaveLength(20);

    for (const listing of results) {
      expect(listing.cashOnCashReturn).toBeGreaterThanOrEqual(0.23);
    }

    expect(sendSpy.mock.calls.length).toBeGreaterThan(1);

    for (const [command] of sendSpy.mock.calls) {
      expect(command).toBeInstanceOf(ScanCommand);
      const filterExpression = (command as ScanCommand).input.FilterExpression ?? "";
      expect(filterExpression).not.toMatch(
        /cashOnCashReturn|irr5yrUnlevered|moic|dscr|daysOnMarket/
      );
    }
  });
});
