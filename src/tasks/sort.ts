import type { Task } from "../services/tasks/types.js";
import { priorityRank } from "./priority.js";

const parseDueDate = (value?: string | null): number => {
  if (!value) {
    return Number.POSITIVE_INFINITY;
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed;
};

export const sortTasksByPriorityAndDueDate = (tasks: Task[]): Task[] => {
  return [...tasks].sort((a, b) => {
    const priorityDiff = priorityRank(a.priority) - priorityRank(b.priority);
    if (priorityDiff !== 0) {
      return priorityDiff;
    }

    const dueDiff = parseDueDate(a.dueDate) - parseDueDate(b.dueDate);
    if (dueDiff !== 0) {
      return dueDiff;
    }

    return a.title.localeCompare(b.title);
  });
};
