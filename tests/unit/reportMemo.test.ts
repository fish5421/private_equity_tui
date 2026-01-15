import { describe, expect, it } from "vitest";
import { toProcessedListing, type Listing } from "../../src/services/listings.js";
import type { ListingDetail } from "../../src/services/dynamodb/queries.js";
import type { SavedAnalysis } from "../../src/services/dynamodb/preferences.js";
import { CHECKLIST_TEMPLATES, type ChecklistEntry } from "../../src/services/pipeline.js";
import { generateMemoMarkdown } from "../../src/services/report/memo.js";

describe("generateMemoMarkdown", () => {
  it("builds a memo with fixture-backed market insights", async () => {
    const now = new Date("2026-01-14T00:00:00Z");
    const listing: Listing = {
      id: "saas-001",
      title: "Recurring Revenue CRM",
      type: "SaaS",
      description: "Recurring revenue CRM for mid-market sales teams.",
      askingPrice: 350000,
      annualRevenue: 180000,
      annualProfit: 70000,
      dateListed: "2025-12-15T00:00:00Z",
      dateFounded: "2014-01-01T00:00:00Z",
      location: "Remote",
      isVerified: true,
      isRecast: false,
      isShortlisted: true,
      isDismissed: false,
      userNotes: "Strong retention. Need cohort data.",
      userTags: ["vertical:crm", "status:review"]
    };
    const processed = toProcessedListing(listing, now);
    const detail: ListingDetail = {
      ...processed,
      isShortlisted: true,
      isDismissed: false,
      userNotes: listing.userNotes ?? null,
      userTags: listing.userTags ?? []
    };

    const analysis: SavedAnalysis = {
      id: "saas-001",
      savedAt: "2026-01-14T00:00:00.000Z",
      params: {
        leverage: 0.5,
        holdPeriodYears: 5,
        exitMultipleDelta: 0
      },
      results: {
        irr: 0.23,
        moic: 2.4,
        dscr: 1.8,
        cashOnCashReturn: 0.22,
        paybackPeriod: 3.4
      }
    };

    const checklist: ChecklistEntry = {
      id: "saas-001",
      template: "saas-basic",
      lastUpdated: "2026-01-14T00:00:00.000Z",
      tasks: CHECKLIST_TEMPLATES["saas-basic"].map((title, index) => ({
        title,
        status: index === 0 ? "done" : index === 1 ? "doing" : index === 2 ? "blocked" : "todo"
      }))
    };

    const memo = await generateMemoMarkdown("saas-001", {
      now: () => now,
      listingFetcher: async () => detail,
      analysisFetcher: async () => analysis,
      checklistFetcher: async () => checklist
    });

    expect(memo).not.toBeNull();
    expect(memo?.markdown).toMatchSnapshot();
  });
});
