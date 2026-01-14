import React from "react";
import { describe, expect, it } from "vitest";
import { TuiApp } from "../../src/tui/App.js";
import type { ListingsClient } from "../../src/tui/types.js";
import { renderInk } from "../helpers/ink/render.js";
import { waitFor } from "../helpers/time.js";

const createListingsClient = (): ListingsClient => ({
  searchListings: async () => []
});

describe("TuiApp", () => {
  it("renders navigation shell", async () => {
    const view = renderInk(<TuiApp listingsClient={createListingsClient()} />);

    await waitFor(() => view.getOutput().includes("No results"));
    expect(view.getOutput()).toMatchSnapshot();
  });

  it("switches tabs with shortcuts", async () => {
    const view = renderInk(<TuiApp listingsClient={createListingsClient()} />);

    await waitFor(() => view.getOutput().includes("No results"));
    view.stdin.write("2");

    await waitFor(() => view.getOutput().includes("Active: Pipeline"));
    expect(view.getOutput()).toMatchSnapshot();
  });

  it("quits on q", async () => {
    const view = renderInk(<TuiApp listingsClient={createListingsClient()} />);
    const exitPromise = view.waitUntilExit();

    view.stdin.write("q");

    await expect(exitPromise).resolves.toBeUndefined();
  });
});
