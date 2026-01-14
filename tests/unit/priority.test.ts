import { describe, expect, it } from "vitest";
import { isTaskPriority, priorityRank } from "../../src/tasks/priority.js";

describe("priority helpers", () => {
  it("validates task priorities", () => {
    expect(isTaskPriority("low")).toBe(true);
    expect(isTaskPriority("urgent")).toBe(true);
    expect(isTaskPriority("nope")).toBe(false);
  });

  it("ranks priorities with urgent first", () => {
    expect(priorityRank("urgent")).toBeLessThan(priorityRank("high"));
    expect(priorityRank("high")).toBeLessThan(priorityRank("medium"));
    expect(priorityRank("medium")).toBeLessThan(priorityRank("low"));
  });
});
