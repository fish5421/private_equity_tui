import { vi } from "vitest";

export const freezeTime = (date: Date) => {
  vi.useFakeTimers();
  vi.setSystemTime(date);
  return () => vi.useRealTimers();
};

export const waitFor = async (
  predicate: () => boolean,
  options: { timeout?: number; interval?: number } = {}
) => {
  const timeout = options.timeout ?? 500;
  const interval = options.interval ?? 10;
  const start = Date.now();

  while (Date.now() - start < timeout) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }

  throw new Error("Timed out waiting for condition");
};
