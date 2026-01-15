import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, Text, useInput } from "ink";
import { listingsService } from "../../services/listings.js";
import type { ListingsSearchOptions, ProcessedListing } from "../../services/listings.js";
import type { ListingsClient } from "../types.js";

export type SourcingScreenProps = {
  listingsClient?: ListingsClient;
};

type LoadState = "loading" | "ready" | "error";

const DEFAULT_HINT = "Press r to retry.";
const EMPTY_HINT = "Try widening filters like type, price, or profit.";
const DB_ERROR_PATTERNS = [/ECONNREFUSED/i, /UnknownEndpoint/i, /ENOTFOUND/i, /NetworkingError/i];
const PAGE_SIZE = 8;

type SortKey =
  | "title"
  | "askingPrice"
  | "annualProfit"
  | "cashOnCashReturn"
  | "irr5yrUnlevered"
  | "dscr"
  | "daysOnMarket"
  | "status";

type SortDirection = "asc" | "desc";

type SortOption = {
  key: SortKey;
  label: string;
  defaultDirection: SortDirection;
};

type ColumnDefinition = {
  key: string;
  header: string;
  width: number;
  align?: "left" | "right";
  format?: (listing: ProcessedListing) => string;
};

type FilterState = {
  types: string[];
  minPrice?: number;
  maxPrice?: number;
  minProfit?: number;
  maxProfit?: number;
  minRevenue?: number;
  maxRevenue?: number;
  minCoc?: number;
  maxCoc?: number;
  minIrr?: number;
  maxIrr?: number;
  minDscr?: number;
  maxDscr?: number;
  minMoic?: number;
  maxMoic?: number;
  minDaysOnMarket?: number;
  maxDaysOnMarket?: number;
};

type FilterEntry =
  | {
      id: string;
      kind: "type";
      label: string;
      value: string;
    }
  | {
      id: string;
      kind: "number";
      label: string;
      key: keyof FilterState;
      step: number;
      format: (value: number) => string;
      min?: number;
    };

const SORT_OPTIONS: SortOption[] = [
  { key: "daysOnMarket", label: "Days", defaultDirection: "asc" },
  { key: "cashOnCashReturn", label: "CoC", defaultDirection: "desc" },
  { key: "irr5yrUnlevered", label: "IRR", defaultDirection: "desc" },
  { key: "askingPrice", label: "Asking", defaultDirection: "desc" },
  { key: "annualProfit", label: "Profit", defaultDirection: "desc" },
  { key: "dscr", label: "DSCR", defaultDirection: "desc" },
  { key: "title", label: "Title", defaultDirection: "asc" },
  { key: "status", label: "Status", defaultDirection: "asc" }
];

const currencyFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

const formatCurrency = (value: number): string =>
  Number.isFinite(value) ? `$${currencyFormatter.format(value)}` : "";

const formatPercent = (value: number): string =>
  Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : "";

const formatMetric = (value: number): string =>
  Number.isFinite(value) ? value.toFixed(2) : "";

const formatDays = (value: number): string => (Number.isFinite(value) ? `${value}` : "");

const DEFAULT_FILTERS: FilterState = {
  types: []
};

const FILTER_ENTRIES: FilterEntry[] = [
  { id: "type-saas", kind: "type", label: "Type: SaaS", value: "SaaS" },
  { id: "type-ecommerce", kind: "type", label: "Type: eCommerce", value: "eCommerce" },
  { id: "type-content", kind: "type", label: "Type: Content", value: "Content" },
  {
    id: "min-price",
    kind: "number",
    label: "Min price",
    key: "minPrice",
    step: 25000,
    format: formatCurrency,
    min: 0
  },
  {
    id: "max-price",
    kind: "number",
    label: "Max price",
    key: "maxPrice",
    step: 25000,
    format: formatCurrency,
    min: 0
  },
  {
    id: "min-profit",
    kind: "number",
    label: "Min profit",
    key: "minProfit",
    step: 5000,
    format: formatCurrency,
    min: 0
  },
  {
    id: "max-profit",
    kind: "number",
    label: "Max profit",
    key: "maxProfit",
    step: 5000,
    format: formatCurrency,
    min: 0
  },
  {
    id: "min-revenue",
    kind: "number",
    label: "Min revenue",
    key: "minRevenue",
    step: 10000,
    format: formatCurrency,
    min: 0
  },
  {
    id: "max-revenue",
    kind: "number",
    label: "Max revenue",
    key: "maxRevenue",
    step: 10000,
    format: formatCurrency,
    min: 0
  },
  {
    id: "min-coc",
    kind: "number",
    label: "Min CoC",
    key: "minCoc",
    step: 0.05,
    format: formatPercent,
    min: 0
  },
  {
    id: "max-coc",
    kind: "number",
    label: "Max CoC",
    key: "maxCoc",
    step: 0.05,
    format: formatPercent,
    min: 0
  },
  {
    id: "min-irr",
    kind: "number",
    label: "Min IRR",
    key: "minIrr",
    step: 0.05,
    format: formatPercent,
    min: 0
  },
  {
    id: "max-irr",
    kind: "number",
    label: "Max IRR",
    key: "maxIrr",
    step: 0.05,
    format: formatPercent,
    min: 0
  },
  {
    id: "min-dscr",
    kind: "number",
    label: "Min DSCR",
    key: "minDscr",
    step: 0.1,
    format: formatMetric,
    min: 0
  },
  {
    id: "max-dscr",
    kind: "number",
    label: "Max DSCR",
    key: "maxDscr",
    step: 0.1,
    format: formatMetric,
    min: 0
  },
  {
    id: "min-moic",
    kind: "number",
    label: "Min MOIC",
    key: "minMoic",
    step: 0.25,
    format: formatMetric,
    min: 0
  },
  {
    id: "max-moic",
    kind: "number",
    label: "Max MOIC",
    key: "maxMoic",
    step: 0.25,
    format: formatMetric,
    min: 0
  },
  {
    id: "min-days",
    kind: "number",
    label: "Min days",
    key: "minDaysOnMarket",
    step: 5,
    format: formatDays,
    min: 0
  },
  {
    id: "max-days",
    kind: "number",
    label: "Max days",
    key: "maxDaysOnMarket",
    step: 5,
    format: formatDays,
    min: 0
  }
];

const formatRangeValue = (
  min: number | undefined,
  max: number | undefined,
  formatter: (value: number) => string
): string => {
  if (typeof min === "number" && typeof max === "number") {
    return `${formatter(min)}-${formatter(max)}`;
  }
  if (typeof min === "number") {
    return `>=${formatter(min)}`;
  }
  if (typeof max === "number") {
    return `<=${formatter(max)}`;
  }
  return "";
};

const formatFilterValue = (
  value: number | undefined,
  formatter: (value: number) => string
): string => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "any";
  }
  return formatter(value);
};

const buildFiltersSummary = (filters: FilterState): string => {
  const parts: string[] = [];

  if (filters.types.length > 0) {
    parts.push(`Types: ${filters.types.join(", ")}`);
  }

  const priceRange = formatRangeValue(filters.minPrice, filters.maxPrice, formatCurrency);
  if (priceRange) {
    parts.push(`Price ${priceRange}`);
  }

  const profitRange = formatRangeValue(filters.minProfit, filters.maxProfit, formatCurrency);
  if (profitRange) {
    parts.push(`Profit ${profitRange}`);
  }

  const revenueRange = formatRangeValue(filters.minRevenue, filters.maxRevenue, formatCurrency);
  if (revenueRange) {
    parts.push(`Revenue ${revenueRange}`);
  }

  const cocRange = formatRangeValue(filters.minCoc, filters.maxCoc, formatPercent);
  if (cocRange) {
    parts.push(`CoC ${cocRange}`);
  }

  const irrRange = formatRangeValue(filters.minIrr, filters.maxIrr, formatPercent);
  if (irrRange) {
    parts.push(`IRR ${irrRange}`);
  }

  const dscrRange = formatRangeValue(filters.minDscr, filters.maxDscr, formatMetric);
  if (dscrRange) {
    parts.push(`DSCR ${dscrRange}`);
  }

  const moicRange = formatRangeValue(filters.minMoic, filters.maxMoic, formatMetric);
  if (moicRange) {
    parts.push(`MOIC ${moicRange}`);
  }

  const daysRange = formatRangeValue(filters.minDaysOnMarket, filters.maxDaysOnMarket, formatDays);
  if (daysRange) {
    parts.push(`Days ${daysRange}`);
  }

  if (parts.length === 0) {
    return "Filters: none";
  }

  return `Filters: ${parts.join(" | ")}`;
};

const buildSearchOptions = (filters: FilterState): ListingsSearchOptions => ({
  types: filters.types.length > 0 ? filters.types : undefined,
  minPrice: filters.minPrice,
  maxPrice: filters.maxPrice,
  minProfit: filters.minProfit,
  maxProfit: filters.maxProfit,
  minRevenue: filters.minRevenue,
  maxRevenue: filters.maxRevenue,
  minCoc: filters.minCoc,
  maxCoc: filters.maxCoc,
  minIrr: filters.minIrr,
  maxIrr: filters.maxIrr,
  minDscr: filters.minDscr,
  maxDscr: filters.maxDscr,
  minMoic: filters.minMoic,
  maxMoic: filters.maxMoic,
  minDaysOnMarket: filters.minDaysOnMarket,
  maxDaysOnMarket: filters.maxDaysOnMarket
});

const adjustNumericValue = (
  current: number | undefined,
  delta: number,
  min = 0
): number | undefined => {
  if (typeof current !== "number" || !Number.isFinite(current)) {
    if (delta < 0) {
      return undefined;
    }
    const initial = Math.max(min, delta);
    return Number(initial.toFixed(3));
  }

  const next = Number((current + delta).toFixed(3));
  if (next < min) {
    return undefined;
  }
  return next;
};

const resolveStatus = (listing: ProcessedListing): string => {
  if (listing.isDismissed) {
    return "Dismissed";
  }
  if (listing.isShortlisted) {
    return "Shortlisted";
  }
  if (listing.isVerified) {
    return "Verified";
  }
  if (listing.isRecast) {
    return "Recast";
  }
  return "Active";
};

const truncateCell = (value: string, width: number): string => {
  if (value.length <= width) {
    return value;
  }
  if (width <= 3) {
    return value.slice(0, width);
  }
  return `${value.slice(0, width - 3)}...`;
};

const padCell = (value: string, width: number, align: "left" | "right" = "left"): string => {
  const truncated = truncateCell(value, width);
  const padding = width - truncated.length;
  if (padding <= 0) {
    return truncated;
  }
  if (align === "right") {
    return `${" ".repeat(padding)}${truncated}`;
  }
  return `${truncated}${" ".repeat(padding)}`;
};

const TABLE_COLUMNS: ColumnDefinition[] = [
  {
    key: "title",
    header: "Title",
    width: 24,
    format: (listing) => listing.title
  },
  {
    key: "type",
    header: "Type",
    width: 8,
    format: (listing) => listing.type
  },
  {
    key: "askingPrice",
    header: "Asking",
    width: 10,
    align: "right",
    format: (listing) => formatCurrency(listing.askingPrice)
  },
  {
    key: "annualProfit",
    header: "Profit",
    width: 10,
    align: "right",
    format: (listing) => formatCurrency(listing.annualProfit)
  },
  {
    key: "cashOnCashReturn",
    header: "CoC",
    width: 6,
    align: "right",
    format: (listing) => formatPercent(listing.cashOnCashReturn)
  },
  {
    key: "irr5yrUnlevered",
    header: "IRR",
    width: 6,
    align: "right",
    format: (listing) => formatPercent(listing.irr5yrUnlevered)
  },
  {
    key: "dscr",
    header: "DSCR",
    width: 6,
    align: "right",
    format: (listing) => formatMetric(listing.dscr)
  },
  {
    key: "daysOnMarket",
    header: "Days",
    width: 5,
    align: "right",
    format: (listing) => formatDays(listing.daysOnMarket)
  },
  {
    key: "status",
    header: "Status",
    width: 12,
    format: (listing) => resolveStatus(listing)
  }
];

const defaultListingsClient: ListingsClient = {
  searchListings: (options?: ListingsSearchOptions) => listingsService.searchListings(options)
};

const resolveErrorMessage = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error);
  if (DB_ERROR_PATTERNS.some((pattern) => pattern.test(message))) {
    return "Unable to reach DynamoDB.";
  }
  return "Failed to load listings.";
};

export const SourcingScreen: React.FC<SourcingScreenProps> = ({
  listingsClient = defaultListingsClient
}) => {
  const [status, setStatus] = useState<LoadState>("loading");
  const [listings, setListings] = useState<ProcessedListing[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [sortIndex, setSortIndex] = useState(0);
  const [sortDirection, setSortDirection] = useState<SortDirection>(
    SORT_OPTIONS[0]?.defaultDirection ?? "asc"
  );
  const [showDetail, setShowDetail] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [activeFilterIndex, setActiveFilterIndex] = useState(0);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const isMountedRef = useRef(true);

  const searchOptions = useMemo(() => buildSearchOptions(filters), [filters]);
  const filterSummary = useMemo(() => buildFiltersSummary(filters), [filters]);

  const loadListings = useCallback(
    async (options: ListingsSearchOptions) => {
    setStatus("loading");
    setErrorMessage(null);

    try {
      const response = await listingsClient.searchListings(options);
      if (!isMountedRef.current) {
        return;
      }
      setListings(response ?? []);
      setStatus("ready");
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }
      setErrorMessage(resolveErrorMessage(error));
      setStatus("error");
    }
    },
    [listingsClient]
  );

  useEffect(() => {
    void loadListings(searchOptions);
  }, [loadListings, searchOptions]);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const isEmpty = useMemo(
    () => status === "ready" && listings.length === 0,
    [listings.length, status]
  );

  const activeSort = SORT_OPTIONS[sortIndex] ?? SORT_OPTIONS[0];

  const sortedListings = useMemo(() => {
    if (!activeSort) {
      return listings.slice();
    }
    const direction = sortDirection === "asc" ? 1 : -1;
    const sorted = listings.slice().sort((a, b) => {
      let valueA: string | number;
      let valueB: string | number;

      switch (activeSort.key) {
        case "title":
          valueA = a.title;
          valueB = b.title;
          break;
        case "askingPrice":
          valueA = a.askingPrice;
          valueB = b.askingPrice;
          break;
        case "annualProfit":
          valueA = a.annualProfit;
          valueB = b.annualProfit;
          break;
        case "cashOnCashReturn":
          valueA = a.cashOnCashReturn;
          valueB = b.cashOnCashReturn;
          break;
        case "irr5yrUnlevered":
          valueA = a.irr5yrUnlevered;
          valueB = b.irr5yrUnlevered;
          break;
        case "dscr":
          valueA = a.dscr;
          valueB = b.dscr;
          break;
        case "daysOnMarket":
          valueA = a.daysOnMarket;
          valueB = b.daysOnMarket;
          break;
        case "status":
          valueA = resolveStatus(a);
          valueB = resolveStatus(b);
          break;
        default:
          valueA = a.title;
          valueB = b.title;
      }

      if (typeof valueA === "string" || typeof valueB === "string") {
        return direction * String(valueA).localeCompare(String(valueB));
      }

      const diff = valueA - valueB;
      if (diff !== 0) {
        return direction * diff;
      }

      return a.title.localeCompare(b.title);
    });
    return sorted;
  }, [activeSort, listings, sortDirection]);

  const totalCount = sortedListings.length;
  const pageCount = totalCount > 0 ? Math.ceil(totalCount / PAGE_SIZE) : 0;
  const clampedPageIndex =
    pageCount === 0 ? 0 : Math.min(pageIndex, Math.max(0, pageCount - 1));
  const pageStart = clampedPageIndex * PAGE_SIZE;
  const pageListings = sortedListings.slice(pageStart, pageStart + PAGE_SIZE);
  const clampedSelectedIndex = Math.max(0, Math.min(selectedIndex, totalCount - 1));
  const selectedListing = sortedListings[clampedSelectedIndex];

  useEffect(() => {
    if (status !== "ready" || listings.length === 0) {
      setSelectedIndex(0);
      setPageIndex(0);
      setShowDetail(false);
      return;
    }

    if (pageCount > 0 && pageIndex >= pageCount) {
      setPageIndex(pageCount - 1);
    }

    if (selectedIndex >= totalCount) {
      setSelectedIndex(0);
    }
  }, [listings.length, pageCount, pageIndex, selectedIndex, status, totalCount]);

  useEffect(() => {
    if (showFilters) {
      setActiveFilterIndex(0);
    }
  }, [showFilters]);

  useEffect(() => {
    setSelectedIndex(0);
    setPageIndex(0);
    setShowDetail(false);
  }, [searchOptions]);

  const toggleTypeFilter = useCallback((value: string) => {
    setFilters((prev) => {
      const nextTypes = prev.types.includes(value)
        ? prev.types.filter((type) => type !== value)
        : [...prev.types, value];
      return {
        ...prev,
        types: nextTypes
      };
    });
  }, []);

  useInput((input, key) => {
    if (input === "f") {
      setShowFilters((prev) => !prev);
      return;
    }

    if (input === "r") {
      void loadListings(searchOptions);
      return;
    }

    if (showFilters) {
      const filterCount = FILTER_ENTRIES.length;
      const activeFilter = FILTER_ENTRIES[activeFilterIndex];

      if (key?.upArrow) {
        setActiveFilterIndex((prev) => Math.max(0, prev - 1));
        return;
      }

      if (key?.downArrow) {
        setActiveFilterIndex((prev) => Math.min(filterCount - 1, prev + 1));
        return;
      }

      if (input === "c") {
        setFilters({ ...DEFAULT_FILTERS, types: [] });
        return;
      }

      if ((input === " " || key?.return) && activeFilter?.kind === "type") {
        toggleTypeFilter(activeFilter.value);
        return;
      }

      if ((key?.leftArrow || key?.rightArrow) && activeFilter?.kind === "number") {
        const delta = key?.leftArrow ? -activeFilter.step : activeFilter.step;
        setFilters((prev) => ({
          ...prev,
          [activeFilter.key]: adjustNumericValue(
            prev[activeFilter.key] as number | undefined,
            delta,
            activeFilter.min ?? 0
          )
        }));
        return;
      }

      return;
    }

    if (status !== "ready" || totalCount === 0) {
      return;
    }

    if (input === "n") {
      const nextPage = Math.min(clampedPageIndex + 1, Math.max(0, pageCount - 1));
      if (nextPage !== clampedPageIndex) {
        setPageIndex(nextPage);
        setSelectedIndex(nextPage * PAGE_SIZE);
      }
      return;
    }

    if (input === "p") {
      const nextPage = Math.max(clampedPageIndex - 1, 0);
      if (nextPage !== clampedPageIndex) {
        setPageIndex(nextPage);
        setSelectedIndex(nextPage * PAGE_SIZE);
      }
      return;
    }

    if (input === "s") {
      const nextIndex = (sortIndex + 1) % SORT_OPTIONS.length;
      setSortIndex(nextIndex);
      setSortDirection(SORT_OPTIONS[nextIndex]?.defaultDirection ?? "asc");
      setSelectedIndex(0);
      setPageIndex(0);
      return;
    }

    if (input === "S") {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
      setSelectedIndex(0);
      setPageIndex(0);
      return;
    }

    if (key?.upArrow) {
      setSelectedIndex((prev) => {
        const next = Math.max(0, prev - 1);
        const nextPage = Math.floor(next / PAGE_SIZE);
        if (nextPage !== clampedPageIndex) {
          setPageIndex(nextPage);
        }
        return next;
      });
      return;
    }

    if (key?.downArrow) {
      setSelectedIndex((prev) => {
        const next = Math.min(totalCount - 1, prev + 1);
        const nextPage = Math.floor(next / PAGE_SIZE);
        if (nextPage !== clampedPageIndex) {
          setPageIndex(nextPage);
        }
        return next;
      });
      return;
    }

    if (key?.return) {
      setShowDetail((prev) => !prev);
    }
  });

  const headerLine = useMemo(() => {
    const headers = TABLE_COLUMNS.map((column) =>
      padCell(column.header, column.width, column.align ?? "left")
    );
    return ` ${headers.join(" ")}`;
  }, []);

  const rows = useMemo(() => {
    return pageListings.map((listing, index) => {
      const columns = TABLE_COLUMNS.map((column) => {
        const rawValue = column.format
          ? column.format(listing)
          : String((listing as Record<string, unknown>)[column.key] ?? "");
        return padCell(rawValue, column.width, column.align ?? "left");
      });
      const globalIndex = pageStart + index;
      const prefix = globalIndex === clampedSelectedIndex ? ">" : " ";
      return {
        key: listing.id,
        line: `${prefix}${columns.join(" ")}`,
        isSelected: globalIndex === clampedSelectedIndex
      };
    });
  }, [clampedSelectedIndex, pageListings, pageStart]);

  const filterRows = useMemo(() => {
    return FILTER_ENTRIES.map((entry, index) => {
      let label: string;

      if (entry.kind === "type") {
        const isSelected = filters.types.includes(entry.value);
        label = `${isSelected ? "[x]" : "[ ]"} ${entry.label}`;
      } else {
        const value = formatFilterValue(
          filters[entry.key] as number | undefined,
          entry.format
        );
        label = `${entry.label}: ${value}`;
      }

      const isActive = index === activeFilterIndex;
      return {
        key: entry.id,
        line: `${isActive ? ">" : " "} ${label}`,
        isActive
      };
    });
  }, [activeFilterIndex, filters]);

  const sortLabel = activeSort ? activeSort.label : "Title";
  const sortSuffix = sortDirection === "asc" ? "asc" : "desc";
  const pageLabel =
    pageCount === 0 ? "Page 0/0" : `Page ${clampedPageIndex + 1}/${pageCount}`;
  const summaryLine = `Results: ${totalCount} | ${filterSummary}`;

  return (
    <Box flexDirection="column" marginTop={1}>
      <Text bold>Listings</Text>
      {status === "loading" ? (
        <Text color="yellow">| Loading listings...</Text>
      ) : status === "error" ? (
        <Box flexDirection="column" marginTop={1}>
          <Text color="red">{errorMessage ?? "Unable to reach DynamoDB."}</Text>
          <Text dimColor>{DEFAULT_HINT}</Text>
        </Box>
      ) : isEmpty ? (
        <Box flexDirection="column" marginTop={1}>
          <Text>No results</Text>
          <Text dimColor>{summaryLine}</Text>
          <Text dimColor>{EMPTY_HINT}</Text>
        </Box>
      ) : (
        <Box flexDirection="column" marginTop={1}>
          <Text dimColor>{summaryLine}</Text>
          <Text dimColor={true}>{headerLine}</Text>
          {rows.map((row) => (
            <Text key={row.key} color={row.isSelected ? "cyan" : undefined} bold={row.isSelected}>
              {row.line}
            </Text>
          ))}
          <Box flexDirection="column" marginTop={1}>
            <Text dimColor>
              {`${pageLabel} | Sort: ${sortLabel} (${sortSuffix})`}
            </Text>
            <Text dimColor>
              Press up/down to move, enter for detail, n/p to page, s/S to sort, f to filter, r to
              refresh.
            </Text>
          </Box>
          {showDetail && selectedListing ? (
            <Box flexDirection="column" marginTop={1}>
              <Text bold>{`Detail: ${selectedListing.title}`}</Text>
              <Text dimColor>
                {`${selectedListing.id} | ${selectedListing.type} | ${selectedListing.location ?? "Location unknown"}`}
              </Text>
              <Text>
                {`Asking ${formatCurrency(selectedListing.askingPrice)} | Profit ${formatCurrency(selectedListing.annualProfit)} | Revenue ${formatCurrency(selectedListing.annualRevenue)}`}
              </Text>
              <Text>
                {`CoC ${formatPercent(selectedListing.cashOnCashReturn)} | IRR ${formatPercent(selectedListing.irr5yrUnlevered)} | MOIC ${formatMetric(selectedListing.moic)} | DSCR ${formatMetric(selectedListing.dscr)} | Days ${formatDays(selectedListing.daysOnMarket)}`}
              </Text>
              <Text dimColor>{`Status: ${resolveStatus(selectedListing)}`}</Text>
            </Box>
          ) : null}
        </Box>
      )}
      {status === "ready" && showFilters ? (
        <Box flexDirection="column" marginTop={1}>
          <Text bold>Filters</Text>
          <Text dimColor>
            Press f to close, up/down to select, space to toggle types, left/right to adjust, c to
            clear.
          </Text>
          {filterRows.map((row) => (
            <Text key={row.key} color={row.isActive ? "cyan" : undefined} bold={row.isActive}>
              {row.line}
            </Text>
          ))}
        </Box>
      ) : null}
    </Box>
  );
};
