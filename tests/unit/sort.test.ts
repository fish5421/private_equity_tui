import { describe, expect, it } from "vitest";
import { sortTasksByPriorityAndDueDate } from "../../src/tasks/sort.js";
import type { Task } from "../../src/services/tasks/types.js";

const task = (overrides: Partial<Task>): Task => ({
  id: overrides.id ?? "task",
  title: overrides.title ?? "Task",
  priority: overrides.priority ?? "medium",
  status: overrides.status ?? "open",
  dueDate: overrides.dueDate ?? null,
  createdAt: overrides.createdAt ?? "2026-01-01T00:00:00Z",
  updatedAt: overrides.updatedAt ?? "2026-01-01T00:00:00Z"
});

describe("sortTasksByPriorityAndDueDate", () => {
  it("sorts by priority then due date", () => {
    const tasks = [
      task({ id: "a", title: "Low later", priority: "low", dueDate: "2026-02-01" }),
      task({ id: "b", title: "Urgent first", priority: "urgent", dueDate: "2026-03-01" }),
      task({ id: "c", title: "Urgent earlier", priority: "urgent", dueDate: "2026-01-15" })
    ];

    const sorted = sortTasksByPriorityAndDueDate(tasks);
    expect(sorted.map((item: Task) => item.id)).toEqual(["c", "b", "a"]);
  });
});
