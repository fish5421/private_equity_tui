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
  const isMountedRef = useRef(true);

  const loadListings = useCallback(async () => {
    setStatus("loading");
    setErrorMessage(null);

    try {
      const response = await listingsClient.searchListings({});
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
  }, [listingsClient]);

  useEffect(() => {
    void loadListings();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadListings]);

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

  useInput((input, key) => {
    if (input === "r") {
      void loadListings();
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

  const sortLabel = activeSort ? activeSort.label : "Title";
  const sortSuffix = sortDirection === "asc" ? "asc" : "desc";
  const pageLabel =
    pageCount === 0 ? "Page 0/0" : `Page ${clampedPageIndex + 1}/${pageCount}`;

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
          <Text dimColor>{EMPTY_HINT}</Text>
        </Box>
      ) : (
        <Box flexDirection="column" marginTop={1}>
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
              Press up/down to move, enter for detail, n/p to page, s/S to sort, r to refresh.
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
    </Box>
  );
};
