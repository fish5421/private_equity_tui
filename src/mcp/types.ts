import type { TasksRepository } from "../services/tasks/repository.js";

export type ToolContext = {
  tasksRepo: TasksRepository;
  now: () => Date;
};

export type ToolHandler<TInput = unknown, TOutput = unknown> = (
  input: TInput,
  context: ToolContext
) => Promise<TOutput>;

export type ToolHandlers = Record<string, ToolHandler>;
