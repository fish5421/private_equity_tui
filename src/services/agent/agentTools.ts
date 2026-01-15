import { getListingById } from "../dynamodb/queries.js";
import { UserPreferencesService } from "../dynamodb/preferences.js";
import { listingsService, type ListingsSearchOptions } from "../listings.js";
import type { AgentToolContext, AgentToolRegistry } from "./types.js";

const DEFAULT_SEARCH_LIMIT = 10;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const asString = (value: unknown): string | undefined => {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
};

const asStringArray = (value: unknown): string[] | undefined => {
  if (Array.isArray(value)) {
    const trimmed = value.map((entry) => (typeof entry === "string" ? entry.trim() : "")).filter(Boolean);
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === "string") {
    const trimmed = value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
};

const asNumber = (value: unknown): number | undefined => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
};

const asBoolean = (value: unknown): boolean | undefined => {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true") {
      return true;
    }
    if (normalized === "false") {
      return false;
    }
  }
  return undefined;
};

const normalizeSearchOptions = (input: unknown): ListingsSearchOptions => {
  if (!isRecord(input)) {
    return { limit: DEFAULT_SEARCH_LIMIT };
  }

  return {
    types: asStringArray(input.types),
    minPrice: asNumber(input.minPrice),
    maxPrice: asNumber(input.maxPrice),
    minProfit: asNumber(input.minProfit),
    maxProfit: asNumber(input.maxProfit),
    minRevenue: asNumber(input.minRevenue),
    maxRevenue: asNumber(input.maxRevenue),
    minCoc: asNumber(input.minCoc),
    maxCoc: asNumber(input.maxCoc),
    minIrr: asNumber(input.minIrr),
    maxIrr: asNumber(input.maxIrr),
    minDscr: asNumber(input.minDscr),
    maxDscr: asNumber(input.maxDscr),
    minMoic: asNumber(input.minMoic),
    maxMoic: asNumber(input.maxMoic),
    minDaysOnMarket: asNumber(input.minDaysOnMarket),
    maxDaysOnMarket: asNumber(input.maxDaysOnMarket),
    verified: asBoolean(input.verified),
    recast: asBoolean(input.recast),
    locations: asStringArray(input.locations),
    includeDismissed: asBoolean(input.includeDismissed),
    limit: asNumber(input.limit) ?? DEFAULT_SEARCH_LIMIT
  };
};

const createDefaultPreferencesClient = () => {
  const preferences = new UserPreferencesService();
  return {
    setShortlist: async (listingId: string, isShortlisted: boolean) => {
      if (isShortlisted) {
        await preferences.addToShortlist(listingId);
      } else {
        await preferences.removeFromShortlist(listingId);
      }
    },
    setDismissed: async (listingId: string, isDismissed: boolean) => {
      if (isDismissed) {
        await preferences.dismissListing(listingId);
      } else {
        await preferences.undismissListing(listingId);
      }
    },
    setNotes: (listingId: string, notes: string) => preferences.setNotes(listingId, notes),
    setTags: (listingId: string, tags: string[]) => preferences.setTags(listingId, tags)
  };
};

export const createAgentToolRegistry = (context: AgentToolContext = {}): AgentToolRegistry => {
  const listingsClient = context.listingsClient ?? {
    searchListings: (options?: ListingsSearchOptions) => listingsService.searchListings(options)
  };
  const preferencesClient = context.preferencesClient ?? createDefaultPreferencesClient();

  return {
    "listings.search": {
      name: "listings.search",
      description: "Search listings with filters.",
      isMutation: false,
      execute: async (input: unknown) => listingsClient.searchListings(normalizeSearchOptions(input))
    },
    "listings.show": {
      name: "listings.show",
      description: "Fetch a listing by id.",
      isMutation: false,
      execute: async (input: unknown) => {
        if (!isRecord(input)) {
          throw new Error("Listing id is required");
        }
        const id = asString(input.id);
        if (!id) {
          throw new Error("Listing id is required");
        }
        return getListingById(id);
      }
    },
    "prefs.shortlist": {
      name: "prefs.shortlist",
      description: "Shortlist or unshortlist a listing.",
      isMutation: true,
      execute: async (input: unknown) => {
        if (!isRecord(input)) {
          throw new Error("Listing id is required");
        }
        const id = asString(input.id);
        if (!id) {
          throw new Error("Listing id is required");
        }
        const isShortlisted = asBoolean(input.value) ?? true;
        await preferencesClient.setShortlist(id, isShortlisted);
        return { id, isShortlisted };
      }
    },
    "prefs.dismiss": {
      name: "prefs.dismiss",
      description: "Dismiss or undismiss a listing.",
      isMutation: true,
      execute: async (input: unknown) => {
        if (!isRecord(input)) {
          throw new Error("Listing id is required");
        }
        const id = asString(input.id);
        if (!id) {
          throw new Error("Listing id is required");
        }
        const isDismissed = asBoolean(input.value) ?? true;
        await preferencesClient.setDismissed(id, isDismissed);
        return { id, isDismissed };
      }
    },
    "prefs.note": {
      name: "prefs.note",
      description: "Set notes for a listing.",
      isMutation: true,
      execute: async (input: unknown) => {
        if (!isRecord(input)) {
          throw new Error("Listing id is required");
        }
        const id = asString(input.id);
        const text = asString(input.text);
        if (!id || !text) {
          throw new Error("Listing id and note text are required");
        }
        const notes = await preferencesClient.setNotes(id, text);
        return { id, notes };
      }
    },
    "prefs.tag": {
      name: "prefs.tag",
      description: "Set tags for a listing.",
      isMutation: true,
      execute: async (input: unknown) => {
        if (!isRecord(input)) {
          throw new Error("Listing id is required");
        }
        const id = asString(input.id);
        const tags = asStringArray(input.tags);
        if (!id || !tags || tags.length === 0) {
          throw new Error("Listing id and tags are required");
        }
        const updatedTags = await preferencesClient.setTags(id, tags);
        return { id, tags: updatedTags };
      }
    }
  };
};
