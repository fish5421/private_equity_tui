import { afterEach, describe, expect, it, vi } from "vitest";
import { FROZEN_TIME, freezeTime } from "../utils/freezeTime.js";

describe("freezeTime", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("freezes Date.now to the default frozen time", () => {
    freezeTime();
    expect(Date.now()).toBe(FROZEN_TIME.getTime());
  });

  it("freezes to a provided date", () => {
    const target = new Date("2024-01-01T00:00:00Z");
    freezeTime(target);
    expect(new Date().toISOString()).toBe("2024-01-01T00:00:00.000Z");
  });
});
