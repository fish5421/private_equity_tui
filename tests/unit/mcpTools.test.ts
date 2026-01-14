import { describe, expect, it } from "vitest";
import type { CreateTaskInput, Task, UpdateTaskInput } from "../../src/services/tasks/types.js";
import type { TasksRepository } from "../../src/services/tasks/repository.js";
import { taskFactory, resetTaskFactory } from "../factories/taskFactory.js";
import { callTool } from "../helpers/mcp/callTool.js";

const createRepo = (): TasksRepository => {
  const tasks = new Map<string, Task>();
  return {
    createTask: async (input: CreateTaskInput) => {
      const task = taskFactory({ title: input.title, priority: input.priority ?? "medium" });
      tasks.set(task.id, task);
      return task;
    },
    updateTask: async (input: UpdateTaskInput) => {
      const existing = tasks.get(input.id);
      if (!existing) {
        throw new Error("Not found");
      }
      const updated: Task = {
        ...existing,
        title: input.title ?? existing.title,
        priority: input.priority ?? existing.priority,
        status: input.status ?? existing.status,
        dueDate: input.dueDate ?? existing.dueDate
      };
      tasks.set(updated.id, updated);
      return updated;
    },
    listTasks: async () => Array.from(tasks.values()),
    getTask: async (id: string) => tasks.get(id) ?? null
  };
};

describe("peTools", () => {
  it("creates and lists tasks via callTool", async () => {
    resetTaskFactory();
    const repo = createRepo();
    const context = { tasksRepo: repo, now: () => new Date("2026-01-01T00:00:00Z") };

    await callTool("tasks.create", { title: "Tool task", priority: "high" }, context);
    const response = await callTool<{ tasks: ReturnType<typeof taskFactory>[] }>("tasks.list", {}, context);

    expect(response.tasks).toHaveLength(1);
    expect(response.tasks[0].title).toBe("Tool task");
  });
});
