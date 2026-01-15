export type ToolClient = {
  callTool<TOutput = unknown>(name: string, input: unknown): Promise<TOutput>;
};

export type ListingsClient = {
  searchListings(options?: import("../services/listings.js").ListingsSearchOptions): Promise<
    import("../services/listings.js").ProcessedListing[]
  >;
};

export type PreferencesClient = {
  setShortlist(listingId: string, isShortlisted: boolean): Promise<void>;
  setDismissed(listingId: string, isDismissed: boolean): Promise<void>;
  setNotes(listingId: string, notes: string): Promise<string>;
  setTags(listingId: string, tags: string[]): Promise<string[]>;
};

export type { AgentClient } from "../services/agent/types.js";
