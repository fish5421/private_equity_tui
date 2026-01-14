import { isTaskPriority } from "./priority.js";
import type { TaskPriority } from "./priority.js";

export class TaskArgsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TaskArgsError";
  }
}

export type ParsedTaskArgs = {
  title: string;
  priority: TaskPriority;
  dueDate?: string | null;
};

export const parseTaskArgs = (argv: string[]): ParsedTaskArgs => {
  const parsed: ParsedTaskArgs = {
    title: "",
    priority: "medium"
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];

    if (token === "--title" || token === "-t") {
      parsed.title = argv[i + 1] ?? "";
      i += 1;
      continue;
    }

    if (token === "--priority" || token === "-p") {
      parsed.priority = (argv[i + 1] ?? "") as TaskPriority;
      i += 1;
      continue;
    }

    if (token === "--due") {
      parsed.dueDate = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
  }

  if (!parsed.title.trim()) {
    throw new TaskArgsError("Task title is required (use --title or -t)");
  }

  if (!isTaskPriority(parsed.priority)) {
    throw new TaskArgsError(`Invalid priority: ${parsed.priority}`);
  }

  return parsed;
};
