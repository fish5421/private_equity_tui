import React from "react";
import { describe, expect, it } from "vitest";
import { SourcingScreen } from "../../src/tui/screens/SourcingScreen.js";
import type { ListingsClient } from "../../src/tui/types.js";
import type { ProcessedListing } from "../../src/services/listings.js";
import { renderInk } from "../helpers/ink/render.js";
import { waitFor } from "../helpers/time.js";

const createListingsClient = (
  searchListings: ListingsClient["searchListings"]
): ListingsClient => ({
  searchListings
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
});
