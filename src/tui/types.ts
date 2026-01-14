export type ToolClient = {
  callTool<TOutput = unknown>(name: string, input: unknown): Promise<TOutput>;
};

export type ListingsClient = {
  searchListings(options?: import("../services/listings.js").ListingsSearchOptions): Promise<
    import("../services/listings.js").ProcessedListing[]
  >;
};
