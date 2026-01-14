import { vi } from "vitest";

export const FROZEN_TIME = new Date("2026-01-14T00:00:00Z");

export const freezeTime = (date: Date = FROZEN_TIME) => {
  vi.useFakeTimers();
  vi.setSystemTime(date);
  return () => vi.useRealTimers();
};
