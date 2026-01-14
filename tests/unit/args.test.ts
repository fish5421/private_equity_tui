import { describe, expect, it } from "vitest";
import { parseTaskArgs, TaskArgsError } from "../../src/tasks/args.js";

describe("parseTaskArgs", () => {
  it("parses title, priority, due date", () => {
    const parsed = parseTaskArgs(["--title", "Ship report", "--priority", "high", "--due", "2026-02-01"]);
    expect(parsed).toEqual({
      title: "Ship report",
      priority: "high",
      dueDate: "2026-02-01"
    });
  });

  it("defaults priority and throws on missing title", () => {
    expect(() => parseTaskArgs(["--priority", "low"])).toThrow(TaskArgsError);
  });

  it("throws on invalid priority", () => {
    expect(() => parseTaskArgs(["--title", "Nope", "--priority", "invalid"])).toThrow(TaskArgsError);
  });
});
