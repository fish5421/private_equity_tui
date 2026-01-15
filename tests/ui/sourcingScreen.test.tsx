import React from "react";
import { describe, expect, it, vi } from "vitest";
import { SourcingScreen } from "../../src/tui/screens/SourcingScreen.js";
import type { ListingsClient, PreferencesClient } from "../../src/tui/types.js";
import type { ProcessedListing } from "../../src/services/listings.js";
import { renderInk } from "../helpers/ink/render.js";
import { waitFor } from "../helpers/time.js";

const createListingsClient = (
  searchListings: ListingsClient["searchListings"]
): ListingsClient => ({
  searchListings
});

const createPreferencesClient = (
  overrides: Partial<PreferencesClient> = {}
): PreferencesClient => ({
  setShortlist: async () => undefined,
  setDismissed: async () => undefined,
  setNotes: async (_listingId: string, notes: string) => notes,
  setTags: async (_listingId: string, tags: string[]) => tags,
  ...overrides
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

describe("SourcingScreen", () => {
  it("shows loading state with spinner", async () => {
    const pending = new Promise<ProcessedListing[]>(() => {});
    const listingsClient = createListingsClient(async () => pending);
    const view = renderInk(<SourcingScreen listingsClient={listingsClient} />);

    await waitFor(() => view.getOutput().includes("Loading listings..."));
    expect(view.getOutput()).toMatchSnapshot();
  });

  it("shows error state with retry hint", async () => {
    const listingsClient = createListingsClient(async () => {
      throw new Error("connect ECONNREFUSED 127.0.0.1:8000");
    });
    const view = renderInk(<SourcingScreen listingsClient={listingsClient} />);

    await waitFor(() => view.getOutput().includes("Unable to reach DynamoDB."));
    expect(view.getOutput()).toMatchSnapshot();
  });

  it("shows empty state suggestions", async () => {
    const listingsClient = createListingsClient(async () => []);
    const view = renderInk(<SourcingScreen listingsClient={listingsClient} />);

    await waitFor(() => view.getOutput().includes("No results"));
    expect(view.getOutput()).toMatchSnapshot();
  });

  it("toggles filter drawer and applies type filters", async () => {
    const fixtures = [
      createListing(1, { type: "SaaS" }),
      createListing(2, { type: "Content" }),
      createListing(3, { type: "SaaS" })
    ];
    const searchListings = vi.fn(async (options?: Parameters<ListingsClient["searchListings"]>[0]) => {
      if (!options?.types || options.types.length === 0) {
        return fixtures;
      }
      return fixtures.filter((listing) => options.types?.includes(listing.type));
    });
    const listingsClient = createListingsClient(searchListings);
    const view = renderInk(<SourcingScreen listingsClient={listingsClient} />, {
      width: 120,
      height: 60
    });

    await waitFor(() => view.getOutput().includes("Results: 3"));

    view.stdin.write("f");
    await waitFor(() => view.getOutput().includes("Type: SaaS"));

    view.stdin.write(" ");
    await waitFor(() => view.getOutput().includes("Results: 2"));

    expect(view.getOutput()).toContain("[x] Type: SaaS");
    expect(searchListings).toHaveBeenLastCalledWith(
      expect.objectContaining({ types: ["SaaS"] })
    );
  });

  it("renders table view with selection, paging, and details", async () => {
    const fixtures = Array.from({ length: 10 }, (_, index) => createListing(index + 1));
    const listingsClient = createListingsClient(async () => fixtures);
    const view = renderInk(<SourcingScreen listingsClient={listingsClient} />, {
      width: 120,
      height: 30
    });

    await waitFor(() => view.getOutput().includes("Title"));
    expect(view.getOutput()).toContain(">Listing 1");

    view.stdin.write("\u001b[B");
    await waitFor(() => view.getOutput().includes(">Listing 2"));

    view.stdin.write("n");
    await waitFor(() => view.getOutput().includes("Page 2/2"));
    await waitFor(() => view.getOutput().includes(">Listing 9"));

    view.stdin.write("\r");
    await waitFor(() => view.getOutput().includes("Detail: Listing 9"));
  });

  it("updates preferences from detail pane with mocked client", async () => {
    const fixtures = [createListing(1, { userNotes: null, userTags: [] })];
    const listingsClient = createListingsClient(async () => fixtures);
    const preferencesClient = createPreferencesClient({
      setShortlist: vi.fn(async () => undefined),
      setDismissed: vi.fn(async () => undefined),
      setNotes: vi.fn(async (_id: string, notes: string) => notes),
      setTags: vi.fn(async (_id: string, tags: string[]) => tags)
    });
    const view = renderInk(
      <SourcingScreen listingsClient={listingsClient} preferencesClient={preferencesClient} />,
      {
        width: 120,
        height: 40
      }
    );

    await waitFor(() => view.getOutput().includes("Listing 1"));

    view.stdin.write("\r");
    await waitFor(() => view.getOutput().includes("Detail: Listing 1"));

    view.stdin.write("s");
    await waitFor(() => view.getOutput().includes("Shortlisted: Yes"));
    expect(preferencesClient.setShortlist).toHaveBeenCalledWith("listing-1", true);

    view.stdin.write("d");
    await waitFor(() => view.getOutput().includes("Dismissed: Yes"));
    expect(preferencesClient.setDismissed).toHaveBeenCalledWith("listing-1", true);

    view.stdin.write("e");
    await waitFor(() => view.getOutput().includes("Edit notes"));
    view.stdin.write("New notes");
    await waitFor(() => view.getOutput().includes("> New notes"));
    view.stdin.write("\r");
    await waitFor(() => view.getOutput().includes("Notes: New notes"));
    expect(preferencesClient.setNotes).toHaveBeenCalledWith("listing-1", "New notes");

    view.stdin.write("t");
    await waitFor(() => view.getOutput().includes("Edit tags"));
    view.stdin.write("alpha, beta");
    await waitFor(() => view.getOutput().includes("> alpha, beta"));
    view.stdin.write("\r");
    await waitFor(() => view.getOutput().includes("Tags: alpha, beta"));
    expect(preferencesClient.setTags).toHaveBeenCalledWith("listing-1", ["alpha", "beta"]);
  });
});
