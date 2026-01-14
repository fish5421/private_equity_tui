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

  useInput((input) => {
    if (input === "r") {
      void loadListings();
    }
  });

  const isEmpty = useMemo(
    () => status === "ready" && listings.length === 0,
    [listings.length, status]
  );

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
          <Text>{`Loaded ${listings.length} listings.`}</Text>
          <Text dimColor>Press r to refresh.</Text>
        </Box>
      )}
    </Box>
  );
};
