import { afterEach, describe, expect, it } from "vitest";
import { DynamoTasksRepository } from "../../src/services/tasks/dynamoTasksRepository.js";
import type { Task } from "../../src/services/tasks/types.js";
import { createTestDynamoClient } from "../helpers/dynamodb/client.js";
import { truncateTable } from "../helpers/dynamodb/truncateTable.js";
import { taskFactory } from "../factories/taskFactory.js";

const tasksTableName = process.env.TASKS_TABLE_NAME ?? "micro-pe-tasks-test";
const listingsTableName = process.env.DYNAMODB_TABLE_NAME ?? "microacquire-listings-test";

const client = createTestDynamoClient();
const repo = new DynamoTasksRepository({
  client,
  tableName: tasksTableName,
  now: () => new Date("2026-01-01T00:00:00Z")
});

afterEach(async () => {
  await truncateTable(client, tasksTableName);
  await truncateTable(client, listingsTableName);
});

describe("DynamoTasksRepository", () => {
  it("creates and lists tasks", async () => {
    const created = await repo.createTask({
      title: "Review pipeline",
      priority: "high",
      dueDate: "2026-02-01"
    });

    const tasks = await repo.listTasks();
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      id: created.id,
      title: "Review pipeline",
      priority: "high",
      status: "open",
      dueDate: "2026-02-01"
    });
  });

  it("updates status", async () => {
    const task = await repo.createTask({ title: "Archive docs" });
    const updated = await repo.updateTask({ id: task.id, status: "done" });

    expect(updated.status).toBe("done");
    const fetched = await repo.getTask(task.id);
    expect(fetched?.status).toBe("done");
  });

  it("accepts factories for deterministic seeds", async () => {
    const seed = taskFactory({ title: "Seeded", priority: "low" });
    await repo.createTask({ title: seed.title, priority: seed.priority });
    const tasks = await repo.listTasks();
    expect(tasks.map((item: Task) => item.title)).toContain("Seeded");
  });
});
