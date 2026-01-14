import type { Task } from "../../src/services/tasks/types.js";

let counter = 0;
const baseDate = new Date("2026-01-01T00:00:00Z");

export const taskFactory = (overrides: Partial<Task> = {}): Task => {
  counter += 1;
  const id = overrides.id ?? `task-${counter}`;
  const createdAt = overrides.createdAt ?? baseDate.toISOString();

  return {
    id,
    title: overrides.title ?? `Task ${counter}`,
    priority: overrides.priority ?? "medium",
    status: overrides.status ?? "open",
    dueDate: overrides.dueDate ?? null,
    createdAt,
    updatedAt: overrides.updatedAt ?? createdAt
  };
};

export const resetTaskFactory = () => {
  counter = 0;
};
