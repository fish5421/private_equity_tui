import type { ToolHandlers, ToolContext } from "./types.js";
import type { CreateTaskInput } from "../services/tasks/types.js";

const parseCreateInput = (input: unknown): CreateTaskInput => {
  if (!input || typeof input !== "object") {
    throw new Error("Input must be an object");
  }

  const record = input as Record<string, unknown>;
  return {
    title: String(record.title ?? ""),
    priority: record.priority as CreateTaskInput["priority"],
    dueDate: record.dueDate as CreateTaskInput["dueDate"]
  };
};

export const peTools: ToolHandlers = {
  "tasks.create": async (input: unknown, context: ToolContext) => {
    const payload = parseCreateInput(input);
    const task = await context.tasksRepo.createTask(payload);
    return { task };
  },
  "tasks.list": async (_input: unknown, context: ToolContext) => {
    const tasks = await context.tasksRepo.listTasks();
    return { tasks };
  },
  "tasks.complete": async (input: unknown, context: ToolContext) => {
    if (!input || typeof input !== "object") {
      throw new Error("Input must be an object");
    }
    const id = String((input as Record<string, unknown>).id ?? "");
    if (!id) {
      throw new Error("Task id is required");
    }
    const task = await context.tasksRepo.updateTask({ id, status: "done" });
    return { task };
  }
};

export const createToolContext = (tasksRepo: ToolContext["tasksRepo"], now?: () => Date): ToolContext => ({
  tasksRepo,
  now: now ?? (() => new Date())
});
