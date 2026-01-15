import React from "react";
import { existsSync, promises as fs } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { SourcingScreen } from "../../src/tui/screens/SourcingScreen.js";
import { AgentScreen } from "../../src/tui/screens/AgentScreen.js";
import type { ListingsClient } from "../../src/tui/types.js";
import type { ProcessedListing } from "../../src/services/listings.js";
import type { AgentRunResult } from "../../src/services/agent/types.js";
import { renderInk } from "../helpers/ink/render.js";
import { waitFor } from "../helpers/time.js";
import { diffPng, readPng, renderFrameToPng, writePng } from "../helpers/visual.js";

const BASELINE_DIR = resolve(process.cwd(), "tests", "visual", "baselines");
const DIFF_DIR = resolve(process.cwd(), "tests", "visual", "diffs");

type VisualMatchInput = {
  name: string;
  frame: string;
  width: number;
  height: number;
};

const assertVisualMatch = async ({ name, frame, width, height }: VisualMatchInput) => {
  const baselinePath = resolve(BASELINE_DIR, `${name}.png`);
  const diffPath = resolve(DIFF_DIR, `${name}.png`);
  const current = renderFrameToPng(frame, width, height);
  const shouldUpdate = process.env.UPDATE_VISUAL_BASELINES === "1";

  if (shouldUpdate || !existsSync(baselinePath)) {
    await writePng(baselinePath, current);
    if (!shouldUpdate) {
      throw new Error(`Missing visual baseline: ${baselinePath}`);
    }
    return;
  }

  const baseline = await readPng(baselinePath);
  const { diff, diffPixels } = diffPng(baseline, current);

  if (diffPixels > 0) {
    await writePng(diffPath, diff);
    throw new Error(`Visual diff found for ${name} (${diffPixels} pixels).`);
  }

  if (existsSync(diffPath)) {
    await fs.unlink(diffPath);
  }
};

const createListingsClient = (fixtures: ProcessedListing[]): ListingsClient => ({
  searchListings: vi.fn(async () => fixtures)
});

const createListing = (index: number, overrides: Partial<ProcessedListing> = {}): ProcessedListing => ({
  id: `listing-${index}`,
  title: `Listing ${index}`,
  type: index % 2 === 0 ? "SaaS" : "Content",
  description: `Description for listing ${index}.`,
  askingPrice: 100000 + index * 5000,
  annualRevenue: 80000 + index * 2000,
  annualProfit: 20000 + index * 1000,
  dateListed: "2025-12-01T00:00:00Z",
  dateFounded: "2019-01-01T00:00:00Z",
  location: index % 2 === 0 ? "New York, NY" : "Remote",
  isVerified: index % 2 === 0,
  isRecast: index % 3 === 0,
  isShortlisted: false,
  isDismissed: false,
  userNotes: null,
  userTags: [],
  cashOnCashReturn: 0.18 + index * 0.01,
  irr5yrUnlevered: 0.12 + index * 0.005,
  moic: 1.5 + index * 0.1,
  dscr: 1.2 + index * 0.05,
  daysOnMarket: 5 + index,
  ...overrides
});

describe("TUI visual baselines", () => {
  it("matches sourcing table baseline", async () => {
    const fixtures = Array.from({ length: 10 }, (_, index) => createListing(index + 1));
    const view = renderInk(
      <SourcingScreen listingsClient={createListingsClient(fixtures)} />,
      { width: 120, height: 30 }
    );

    await waitFor(() => view.getOutput().includes("Title"));

    const frame = view.stdout.lastFrame() ?? "";
    await assertVisualMatch({
      name: "sourcing-table",
      frame,
      width: view.stdout.columns,
      height: view.stdout.rows
    });

    expect(frame).toContain("Listing 1");
  });

  it("matches listing detail baseline", async () => {
    const fixtures = [createListing(1)];
    const view = renderInk(
      <SourcingScreen listingsClient={createListingsClient(fixtures)} />,
      { width: 120, height: 35 }
    );

    await waitFor(() => view.getOutput().includes("Listing 1"));
    view.stdin.write("\r");
    await waitFor(() => view.getOutput().includes("Detail: Listing 1"));

    const frame = view.stdout.lastFrame() ?? "";
    await assertVisualMatch({
      name: "listing-detail",
      frame,
      width: view.stdout.columns,
      height: view.stdout.rows
    });
  });

  it("matches agent panel baseline", async () => {
    const response: AgentRunResult = {
      prompt: "Find SaaS listings",
      plan: ["Search listings", "Return top matches"],
      commandResults: [
        {
          command: { tool: "listings.search", input: { types: ["SaaS"], limit: 2 } },
          tool: {
            name: "listings.search",
            description: "Search listings with filters.",
            isMutation: false
          },
          status: "ok",
          output: [{ id: "listing-1" }, { id: "listing-2" }]
        }
      ],
      answer: "Listings: listing-1, listing-2."
    };

    const view = renderInk(
      <AgentScreen agentClient={{ runAgent: vi.fn(async () => response) }} />,
      { width: 100, height: 30 }
    );

    view.stdin.write("Find SaaS listings");
    view.stdin.write("\r");

    await waitFor(() => view.getOutput().includes("Answer: Listings: listing-1, listing-2."), {
      timeout: 3000
    });
    await waitFor(() => view.getOutput().includes("Status: Ready"), { timeout: 3000 });

    const frame = view.stdout.lastFrame() ?? "";
    await assertVisualMatch({
      name: "agent-panel",
      frame,
      width: view.stdout.columns,
      height: view.stdout.rows
    });
  });
});
